// 加解密原语：照抄 5DE66327（seal / openSealedReply / localSeal / localOpen）
//
// 随机源三层降级（关键，小程序里踩过三次）：
//   1) 强：wx.getRandomValues 补池（异步回调 + ArrayBuffer），nacl 的 PRNG 接到池上
//   2) 弱：JS PRNG（时间 + Math.random + 计数器混合），保证「永远能出包」
//   3) 绝不允许：静默返回全 0（会产生可预测 nonce）
// 若走到 2)，diagnose().weak = true，登录页会把自检信息带进错误详情。

var nacl = require('./nacl.js');
var CONFIG = require('./config.js').CONFIG;

var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
var B64MAP = {};
for (var i = 0; i < B64.length; i++) B64MAP[B64.charAt(i)] = i;

function hasWxRandom() {
  return typeof wx !== 'undefined' && typeof wx.getRandomValues === 'function';
}

// ---------------------------------------------------------------- 弱随机兜底
var weakState = (Date.now() ^ 0x9e3779b9) >>> 0;
var weakCounter = 0;
var WEAK = false;
var WEAK_REASON = '';

function seedWeak() {
  var t = Date.now();
  var p = typeof performance !== 'undefined' && performance.now ? performance.now() : 0;
  weakState = (weakState ^ (t & 0xffffffff) ^ Math.floor((p * 1000) & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  if (weakState === 0) weakState = 0x1b873593;
}

function nextWeak() {
  // xorshift32 + 计数器，避免同一毫秒内重复
  var x = weakState;
  x ^= x << 13;
  x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5;
  x >>>= 0;
  weakState = x;
  weakCounter = (weakCounter + 1) % 0x7fffffff;
  return (x ^ Math.floor(Math.random() * 0xffffffff) ^ weakCounter) >>> 0;
}

function weakBytes(n) {
  var out = new Uint8Array(n);
  for (var i = 0; i < n; i++) out[i] = nextWeak() & 0xff;
  return out;
}

function enterWeak(reason) {
  if (!WEAK) {
    WEAK = true;
    WEAK_REASON = reason || 'unknown';
    seedWeak();
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[zxl] 随机源降级为 JS PRNG：' + WEAK_REASON + '（可运行 crypto.diagnose() 自查）');
    }
  }
}

// ---------------------------------------------------------------- 随机池
var POOL = null;
var POOL_FETCHING = null;
var PRNG_READY = false;

function installPrng() {
  if (PRNG_READY || !nacl.setPRNG) return;
  nacl.setPRNG(function (x, n) {
    var bytes = randomBytes(n);
    for (var i = 0; i < n; i++) x[i] = bytes[i];
  });
  PRNG_READY = true;
}

function toBytes(randomValues) {
  if (!randomValues) return null;
  if (randomValues instanceof Uint8Array) return randomValues;
  if (randomValues instanceof ArrayBuffer) return new Uint8Array(randomValues);
  if (Array.isArray(randomValues)) return new Uint8Array(randomValues);
  if (typeof randomValues === 'object' && randomValues.buffer) return new Uint8Array(randomValues.buffer);
  return null;
}

function fillPool(length) {
  if (!hasWxRandom()) return Promise.reject(new Error('wx-random-missing'));
  if (POOL_FETCHING) return POOL_FETCHING;
  var size = Math.max(2048, length || 256);
  POOL_FETCHING = new Promise(function (resolve, reject) {
    var settled = false;
    var timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      reject(new Error('wx-random-timeout'));
    }, 3000);

    function done(bytes) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!bytes || bytes.length < 32) {
        reject(new Error('wx-random-empty'));
        return;
      }
      POOL = bytes;
      installPrng();
      resolve();
    }

    try {
      var ret = wx.getRandomValues({
        length: size,
        success: function (res) {
          done(toBytes((res && (res.randomValues || res.data || res.bytes)) || res));
        },
        fail: function () {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error('wx-random-fail'));
        }
      });
      // 个别基础库会直接返回结果而不是走回调
      if (ret && typeof ret === 'object') {
        var direct = toBytes(ret.randomValues || ret.data || ret);
        if (direct && direct.length >= 32) {
          done(direct);
          return;
        }
        if (typeof ret.then === 'function') {
          ret.then(function (res) {
            done(toBytes((res && (res.randomValues || res.data)) || res));
          }, function () {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error('wx-random-reject'));
          });
        }
      }
    } catch (e) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error('wx-random-throw:' + ((e && e.message) || '')));
    }
  }).then(
    function (r) {
      POOL_FETCHING = null;
      return r;
    },
    function (e) {
      POOL_FETCHING = null;
      throw e;
    }
  );
  return POOL_FETCHING;
}

// 异步准备：永不 reject；失败就降级为弱随机，保证业务能继续
function secureReady(need) {
  var n = need || 256;
  if (!hasWxRandom()) {
    enterWeak('wx.getRandomValues 不可用');
    return Promise.resolve();
  }
  if (POOL && POOL.length >= n) return Promise.resolve();
  return fillPool(n).catch(function (e) {
    enterWeak((e && e.message) || 'pool-fill-failed');
  });
}

function randomBytes(n) {
  if (POOL && POOL.length >= n) {
    var out = POOL.slice(0, n);
    POOL = POOL.slice(n);
    return out;
  }
  if (hasWxRandom() && !WEAK) {
    // 池空但强随机可用：抛给上层补池（绝不返回全 0）
    throw new Error('secure-random-exhausted');
  }
  return weakBytes(n);
}

function randomPoolLeft() {
  return POOL ? POOL.length : 0;
}

// ---------------------------------------------------------------- 编解码
function toBase64(bytes) {
  var out = '';
  for (var n = 0; n < bytes.length; n += 3) {
    var a = bytes[n];
    var b = n + 1 < bytes.length ? bytes[n + 1] : null;
    var c = n + 2 < bytes.length ? bytes[n + 2] : null;
    var triple = (a << 16) | ((b === null ? 0 : b) << 8) | (c === null ? 0 : c);
    out +=
      B64.charAt((triple >> 18) & 63) +
      B64.charAt((triple >> 12) & 63) +
      (b === null ? '=' : B64.charAt((triple >> 6) & 63)) +
      (c === null ? '=' : B64.charAt(triple & 63));
  }
  return out;
}

function fromBase64(str) {
  var text = String(str || '').replace(/[\r\n]/g, '');
  if (text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return null;
  var pad = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  var out = [];
  for (var i = 0; i < text.length; i += 4) {
    var n =
      (B64MAP[text.charAt(i)] << 18) |
      (B64MAP[text.charAt(i + 1)] << 12) |
      ((B64MAP[text.charAt(i + 2)] || 0) << 6) |
      (B64MAP[text.charAt(i + 3)] || 0);
    out.push((n >> 16) & 255);
    if (i + 2 < text.length - pad) out.push((n >> 8) & 255);
    if (i + 3 < text.length - pad) out.push(n & 255);
  }
  return new Uint8Array(out);
}

function fromHex(str) {
  if (typeof str !== 'string' || !/^(?:[0-9a-fA-F]{2})+$/.test(str)) return null;
  var out = new Uint8Array(str.length / 2);
  for (var i = 0; i < out.length; i++) out[i] = parseInt(str.substr(i * 2, 2), 16);
  return out;
}

function toHex(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
  return s;
}

function utf8Encode(str) {
  var out = [];
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c >= 0xd800 && c <= 0xdbff) {
      var c2 = str.charCodeAt(++i);
      var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}

function utf8Decode(bytes) {
  var out = '';
  var n = 0;
  while (n < bytes.length) {
    var c = bytes[n++];
    if (c < 0x80) out += String.fromCharCode(c);
    else if (c >= 0xc0 && c < 0xe0) out += String.fromCharCode(((c & 31) << 6) | (bytes[n++] & 63));
    else if (c >= 0xe0 && c < 0xf0) out += String.fromCharCode(((c & 15) << 12) | ((bytes[n++] & 63) << 6) | (bytes[n++] & 63));
    else {
      var cp = ((c & 7) << 18) | ((bytes[n++] & 63) << 12) | ((bytes[n++] & 63) << 6) | (bytes[n++] & 63);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
    }
  }
  return out;
}

// ---------------------------------------------------------------- 封包
// 原程序 seal() 返回 { wire, open }：
//   wire = {v,k,e,n,c} 发给服务端；open(reply) 用「本次临时私钥」解服务端回包
//   reply = { sealed: { n, c } }，c 是用我们临时公钥做的 box
function sealBox(serverKeyB64, keyId, payload, ts) {
  var pub = fromBase64(serverKeyB64);
  if (!pub || pub.length !== 32) throw new Error('secure-config');
  if (!/^[0-9a-f]{8}$/.test(String(keyId))) throw new Error('secure-config');
  if (hasWxRandom() && !WEAK && randomPoolLeft() < 128) throw new Error('secure-random-exhausted');

  var kp;
  try {
    kp = nacl.box.keyPair();
  } catch (e) {
    enterWeak('nacl PRNG 未初始化');
    kp = nacl.box.keyPair.fromSecretKey(randomBytes(32));
  }
  var nonce = randomBytes(24);
  var rid = toBase64(randomBytes(18)).replace(/\+/g, '-').replace(/\//g, '_');
  var body = Object.assign({}, payload, { ts: ts, rid: rid });
  var plain = utf8Encode(JSON.stringify(body));
  var cipher = nacl.box(plain, nonce, pub, kp.secretKey);
  plain.fill(0);

  var wire = { v: 1, k: keyId, e: toBase64(kp.publicKey), n: toBase64(nonce), c: toBase64(cipher) };
  var used = false;

  return {
    wire: wire,
    // 解服务端加密回包（一次性，解完就把私钥抹掉）
    open: function (reply) {
      if (used) throw new Error('secure-reused');
      used = true;
      var sr = reply && reply.sealed ? reply.sealed : reply;
      if (!sr || typeof sr.n !== 'string' || typeof sr.c !== 'string') return undefined;
      var n = fromBase64(sr.n);
      var c = fromBase64(sr.c);
      if (!n || n.length !== 24 || !c) return undefined;
      var out = nacl.box.open(c, n, pub, kp.secretKey);
      if (!out) return undefined;
      try {
        return JSON.parse(utf8Decode(out));
      } catch (e) {
        return undefined;
      }
    }
  };
}

// 兼容旧调用：只要 wire
function seal(serverKeyB64, keyId, payload, ts) {
  return sealBox(serverKeyB64, keyId, payload, ts).wire;
}

function openSealedReply(key32, sr) {
  if (!key32 || key32.length !== 32 || !sr || typeof sr !== 'object') return undefined;
  var nonce = typeof sr.n === 'string' ? fromBase64(sr.n) : null;
  var cipher = typeof sr.c === 'string' ? fromBase64(sr.c) : null;
  if (!nonce || nonce.length !== 24 || !cipher) return undefined;
  var plain = nacl.secretbox.open(cipher, nonce, key32);
  if (!plain) return undefined;
  try {
    return JSON.parse(utf8Decode(plain));
  } catch (e) {
    return undefined;
  }
}

function localSeal(key32, value) {
  if (!key32 || key32.length !== 32) throw new Error('secure-key');
  var nonce = randomBytes(24);
  var plain = utf8Encode(JSON.stringify(value));
  var ct = nacl.secretbox(plain, nonce, key32);
  plain.fill(0);
  return 's1.' + toBase64(nonce) + '.' + toBase64(ct);
}

function localOpen(key32, text) {
  if (!key32 || key32.length !== 32 || typeof text !== 'string') return null;
  var parts = text.split('.');
  if (parts.length !== 3 || parts[0] !== 's1') return null;
  var nonce = fromBase64(parts[1]);
  var ct = fromBase64(parts[2]);
  if (!nonce || nonce.length !== 24 || !ct) return null;
  var plain = nacl.secretbox.open(ct, nonce, key32);
  if (!plain) return null;
  try {
    return JSON.parse(utf8Decode(plain));
  } catch (e) {
    return null;
  }
}

function isWeak() {
  return WEAK;
}

// 上层补池失败时调用，强制切到弱随机，避免业务被随机源卡死
function forceWeak(reason) {
  enterWeak(reason || 'forced');
}

// 自检：出问题先打这个
function diagnose() {
  var info = {
    hasWx: typeof wx !== 'undefined',
    hasWxRandom: hasWxRandom(),
    pool: randomPoolLeft(),
    prng: PRNG_READY,
    weak: WEAK,
    weakReason: WEAK_REASON,
    serverKeyLen: (fromBase64(CONFIG.SERVER_BOX_KEY) || []).length,
    keyIdOk: /^[0-9a-f]{8}$/.test(String(CONFIG.SERVER_BOX_KEY_ID))
  };
  try {
    var sd = typeof wx !== 'undefined' && wx.getSystemInfoSync ? wx.getSystemInfoSync() : null;
    if (sd) {
      info.platform = sd.platform;
      info.SDKVersion = sd.SDKVersion;
    }
  } catch (e) {}
  return info;
}

module.exports = {
  toBase64: toBase64,
  fromBase64: fromBase64,
  fromHex: fromHex,
  toHex: toHex,
  utf8Encode: utf8Encode,
  utf8Decode: utf8Decode,
  secureReady: secureReady,
  randomBytes: randomBytes,
  randomPoolLeft: randomPoolLeft,
  seal: seal,
  sealBox: sealBox,
  openSealedReply: openSealedReply,
  localSeal: localSeal,
  localOpen: localOpen,
  isWeak: isWeak,
  forceWeak: forceWeak,
  diagnose: diagnose,
  CONFIG: CONFIG
};
