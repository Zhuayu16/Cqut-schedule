// 一卡通：付款码状态机（0DE91DF3）+ 预热（C916B777）+ 校园码解码（FA9170A3）
// 状态机是纯函数：页面只 dispatch 事件、渲染 view


var CE = require('./contract.js');
var CONFIG = require('./config.js').CONFIG;
var remote = require('./remote.js');
var time = require('./time.js');
var store = require('./store.js');
var sm4Decrypt = require('./sm4.js');
var qrcodegen = require('./qrcodegen.js');
var crypto = require('./crypto.js');

var PAY_MAX_TTL_MS = 600000;
var PAY_REFRESH_LEAD_MS = 5000;
var PAY_RETRY_SOON_MS = 2000;
var PAY_MAX_BACKOFF_MS = 30000;
var PAY_INITIAL = { seq: 0, failures: 0, view: { tag: 'hidden' } };

var PRIME_MIN_LEFT_MS = 15000;
var PRIME_MIN_GAP_MS = 45000;

function payBackoffMs(n) {
  return n <= 0 ? 0 : Math.min(PAY_MAX_BACKOFF_MS, 1000 * Math.pow(2, n));
}

function isValidCode(code) {
  return (
    !!code &&
    CE.isNonEmptyString(code.payload) &&
    typeof code.display === 'string' &&
    CE.isFiniteNumber(code.ttlMs) &&
    code.ttlMs > 0 &&
    code.ttlMs <= PAY_MAX_TTL_MS
  );
}

function still(state) {
  return { state: state, effect: null };
}

function fetchNext(state, view) {
  var seq = state.seq + 1;
  return { state: { seq: seq, failures: state.failures, view: view }, effect: { kind: 'fetch', seq: seq } };
}

function fail(state, reason, now, retryable) {
  var failures = state.failures + 1;
  return still({
    seq: state.seq,
    failures: failures,
    view: {
      tag: 'error',
      reason: reason,
      failures: failures,
      retryable: retryable !== false,
      retryAt: now + payBackoffMs(failures)
    }
  });
}

// 付款码状态机：hidden / loading / ready / error
function payStep(state, event) {
  var view = state.view;
  var e = event || {};
  switch (e.type) {
    case 'SHOW':
      return view.tag === 'hidden' ? fetchNext(state, { tag: 'loading' }) : still(state);

    case 'HIDE':
      return { state: { seq: state.seq + 1, failures: 0, view: { tag: 'hidden' } }, effect: null };

    case 'TICK':
      if (!CE.isFiniteNumber(e.now)) return still(state);
      if (view.tag === 'ready') {
        if (e.now >= view.expiresAt) return view.inflight ? still(Object.assign({}, state, { view: { tag: 'loading' } })) : fetchNext(state, { tag: 'loading' });
        if (!view.inflight && e.now >= view.nextRefreshAt) return fetchNext(state, Object.assign({}, view, { inflight: true }));
        return still(state);
      }
      if (view.tag === 'error' && view.retryable !== false && e.now >= view.retryAt) return fetchNext(state, { tag: 'loading' });
      return still(state);

    case 'REFRESH':
      if (!CE.isFiniteNumber(e.now)) return still(state);
      if (view.tag === 'hidden' || view.tag === 'loading') return still(state);
      if (view.tag === 'ready') {
        if (view.inflight) return still(state);
        return fetchNext(state, e.now < view.expiresAt ? Object.assign({}, view, { inflight: true }) : { tag: 'loading' });
      }
      return fetchNext(state, { tag: 'loading' });

    case 'LOADED':
      if (e.seq !== state.seq) return still(state);
      if (!(view.tag === 'loading' || (view.tag === 'ready' && view.inflight))) return still(state);
      if (!CE.isFiniteNumber(e.now)) return still(state);
      if (!isValidCode(e.code)) {
        return payStep(state, { type: 'FAILED', seq: e.seq, reason: '付款码数据异常', now: e.now, retryable: false });
      }
      var expiresAt = e.now + e.code.ttlMs;
      return still({
        seq: state.seq,
        failures: 0,
        view: {
          tag: 'ready',
          code: e.code,
          expiresAt: expiresAt,
          inflight: false,
          nextRefreshAt: Math.max(e.now, expiresAt - PAY_REFRESH_LEAD_MS)
        }
      });

    case 'FAILED':
      if (e.seq !== state.seq || !CE.isFiniteNumber(e.now)) return still(state);
      if (e.retryable === false && (view.tag === 'loading' || (view.tag === 'ready' && view.inflight))) {
        return fail(state, e.reason, e.now, false);
      }
      if (view.tag === 'ready' && view.inflight) {
        if (e.now < view.expiresAt) {
          // 还有剩余寿命就先继续展示，稍后重试
          return still(Object.assign({}, state, {
            failures: state.failures + 1,
            view: Object.assign({}, view, { inflight: false, nextRefreshAt: Math.min(view.expiresAt, e.now + PAY_RETRY_SOON_MS) })
          }));
        }
        return fail(state, e.reason, e.now, e.retryable);
      }
      if (view.tag === 'loading') return fail(state, e.reason, e.now, e.retryable);
      return still(state);

    default:
      return still(state);
  }
}

function visibleCode(state, nowMs) {
  return state.view.tag === 'ready' && nowMs < state.view.expiresAt ? state.view.code : null;
}

function secondsLeft(state, nowMs) {
  return state.view.tag !== 'ready' ? 0 : Math.max(0, Math.ceil((state.view.expiresAt - nowMs) / 1000));
}

// DEMO/降级用的矩阵：hash 种随机 + 三个定位图案 + 定时图案
function demoMatrix(seed, size) {
  var n = size || 29;
  var h = 0;
  var text = String(seed || 'demo');
  for (var i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) >>> 0;
  var grid = [];
  for (var y = 0; y < n; y++) {
    var row = [];
    for (var x = 0; x < n; x++) {
      h ^= h << 13;
      h >>>= 0;
      h ^= h >>> 17;
      h ^= h << 5;
      h >>>= 0;
      row.push(h / 0xffffffff > 0.52);
    }
    grid.push(row);
  }
  function stamp(ox, oy) {
    for (var dy = -1; dy <= 7; dy++) {
      for (var dx = -1; dx <= 7; dx++) {
        var gy = oy + dy;
        var gx = ox + dx;
        if (gy < 0 || gx < 0 || gy >= n || gx >= n) continue;
        var border = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 && (dx === 0 || dx === 6 || dy === 0 || dy === 6);
        var center = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
        grid[gy][gx] = border || center;
      }
    }
  }
  stamp(0, 0);
  stamp(n - 7, 0);
  stamp(0, n - 7);
  for (var k = 8; k < n - 8; k++) {
    grid[6][k] = k % 2 === 0;
    grid[k][6] = k % 2 === 0;
  }
  return grid;
}

// 金额：字符串/数字 → 分；非法返回 null
function amountInCents(value) {
  if (typeof value === 'boolean') return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  var text = String(value).trim();
  var m = /^(-?)(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text);
  if (!m) return null;
  var cents = Number(m[2]) * 100 + Number(((m[3] || '') + '00').slice(0, 2));
  return m[1] === '-' ? -cents : cents;
}

// 校园码：照抄 FA9170A3.decodeEcardCode —— 只把 hex 摊成字节 + 取余额，
// 解密发生在 ecardContent（学校接口的密文回包）那一步，不在这个函数里。
function decodeEcardCode(config, payload, ownStaffCode) {
  if (!config || config.enableOffline !== true) return CE.err('学校未启用已核实的校园码模式');
  if (!payload || String(payload.idSerial || '') !== ownStaffCode || !ownStaffCode) return CE.err('二维码与本人身份不一致');
  var hex = payload.qrcode;
  if (typeof hex !== 'string' || !/^(?:[0-9a-fA-F]{2}){16,2048}$/.test(hex)) return CE.err('二维码内容格式异常');
  var bytes = new Uint8Array(hex.length / 2);
  for (var i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  return CE.ok({
    bytes: bytes,
    balanceCents: config.displayBalance === false ? null : amountInCents(payload.balance)
  });
}

// ---- 卡凭证（照抄 B6744676）：/card/credential 换取 accessToken，有效期内复用 ----
var CRED_KEY = 'ecard';
var CRED_MARGIN_MS = 60000;

function validateCredential(raw) {
  if (!CE.isRecord(raw)) return null;
  var accessToken = raw.accessToken;
  var devCode = raw.devCode;
  var staffCode = raw.staffCode;
  var expiresAt = raw.expiresAt;
  if (typeof accessToken !== 'string' || !/^[\x21-\x7e]{16,4096}$/.test(accessToken)) return null;
  if (typeof devCode !== 'string' || !/^[0-9a-f]{16,64}$/.test(devCode)) return null;
  if (typeof staffCode !== 'string' || !/^\d{8,13}$/.test(staffCode)) return null;
  if (!CE.isFiniteNumber(expiresAt)) return null;
  return { accessToken: accessToken, expiresAt: expiresAt, devCode: devCode, staffCode: staffCode };
}

function readCredential() {
  var rec = store.sealedLoad(CRED_KEY, function (raw) {
    var c = validateCredential(raw);
    return c ? CE.ok(c) : CE.err('bad credential');
  });
  return rec ? rec.data : null;
}

function forgetCardCredential() {
  store.sealedRemove(CRED_KEY);
}

// stale=true 表示强制换新（原程序在过期/换号时会这样请求）
function warmCardCredential(stale) {
  var api = require('./api.js');
  if (!api.currentToken()) return Promise.resolve(null);
  if (!stale) {
    var cached = readCredential();
    if (cached && cached.expiresAt - time.now() > CRED_MARGIN_MS) return Promise.resolve(cached);
  }
  return api
    .sealedRequest('/card/credential', { stale: stale === true }, false, 15000)
    .then(function (data) {
      var cred = validateCredential(data);
      if (!cred) throw api.ApiError('invalid-response', '校园卡凭证格式异常');
      store.sealedSave(CRED_KEY, cred, time.now());
      return cred;
    })
    .catch(function (err) {
      forgetCardCredential();
      throw err;
    });
}

// 取付款码前先确保凭证可用；失败自动换新一次
function withTimeout(promise, ms, message) {
  return new Promise(function (resolve, reject) {
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      reject(require('./api.js').ApiError('timeout', message));
    }, ms);
    promise.then(function (v) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    }, function (e) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reject(e);
    });
  });
}

// 取凭证：15 秒内必须落地，否则按超时失败（绝不允许把取码卡死）
function ensureCredential() {
  var cached = readCredential();
  if (cached && cached.expiresAt - time.now() > CRED_MARGIN_MS) return Promise.resolve(cached);
  var attempt = warmCardCredential(false).catch(function () {
    return warmCardCredential(true);
  });
  return withTimeout(attempt, 18000, '校园卡凭证获取超时，请重试');
}


// ---------------------------------------------------------------- 学校 e 卡直连（照抄 B6744676 / FA9170A3）
var ECARD_BASE = CONFIG.ECARD_BASE;
var PAY_DIRECT = CONFIG.PAY_DIRECT !== false;
var payRateLimitedUntil = 0;
var configCache = null; // { staffCode, value, at }

function ecardErr(reason, message) {
  return { ok: false, reason: reason, message: message };
}

// 学校返回内容解析（合法 UUID / 错误码映射完全照抄）
function ecardContent(status, body, label) {
  if (status === 401) return ecardErr('expired', label + '：授权已过期');
  if ([202, 412, 418, 429].indexOf(status) >= 0) return ecardErr('rate-limited', label + '：学校要求验证或限制了频率');
  if (status !== 200) return ecardErr('rejected', label + '：HTTP ' + status);
  var obj = body;
  if (typeof obj === 'string') {
    try {
      obj = JSON.parse(obj);
    } catch (e) {
      return ecardErr('invalid', label + '：不是可识别的 JSON');
    }
  }
  if (!CE.isRecord(obj)) return ecardErr('invalid', label + '：响应结构异常');
  if (typeof obj.data === 'string' && !('success' in obj)) {
    var bytes = crypto.fromBase64(obj.data);
    if (!bytes || !bytes.length || bytes.length % 16 !== 0) return ecardErr('invalid', label + '：密文格式异常');
    var text = null;
    try {
      text = crypto.utf8Decode(sm4Decrypt(Array.from(bytes), CONFIG.ECARD_SM4_KEY, { mode: 'ecb', padding: 'pkcs#7', output: 'array' }));
    } catch (e) {
      text = null;
    }
    if (text === null) return ecardErr('invalid', label + '：解密失败');
    try {
      obj = JSON.parse(text);
    } catch (e) {
      return ecardErr('invalid', label + '：内容不是 JSON');
    }
  }
  if (obj.success === false) return ecardErr('rejected', label + '：学校未确认成功');
  var verifyFlags = ['captchaRequired', 'needCaptcha', 'mfaRequired', 'needMfa', 'needSmsVerify'];
  for (var i = 0; i < verifyFlags.length; i++) {
    if (obj[verifyFlags[i]] === true) return ecardErr('verification', label + '：需要额外验证');
  }
  return { ok: true, value: obj.resultData };
}

function reasonToError(reason, message) {
  var api = require('./api.js');
  if (reason === 'expired') return api.ApiError('unauthorized', message);
  if (reason === 'invalid') return api.ApiError('invalid-response', message);
  if (reason === 'verification') return api.ApiError('verification', message);
  if (reason === 'rate-limited') return api.ApiError('rate-limited', message);
  return api.ApiError('upstream', message);
}

// 直连学校接口：POST ECARD_BASE + path，Authorization 用 accessToken
function ecardRequest(pathName, cred, timeoutMs) {
  return new Promise(function (resolve, reject) {
    if (typeof wx === 'undefined' || !wx.request) {
      reject(require('./api.js').ApiError('unsupported', '当前环境不支持校园码请求'));
      return;
    }
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      reject(require('./api.js').ApiError('network', '学校校园卡响应超时'));
    }, Math.max(1000, timeoutMs));
    wx.request({
      url: ECARD_BASE + pathName,
      method: 'POST',
      timeout: Math.max(1000, timeoutMs),
      header: { 'Content-Type': 'application/json', Authorization: cred.accessToken },
      data: { devCode: cred.devCode },
      success: function (res) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ status: res.statusCode, data: res.data });
      },
      fail: function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(require('./api.js').ApiError('network', '学校校园卡连接失败'));
      }
    });
  });
}

function ecardFetch(pathName, label, cred, deadline) {
  return ecardRequest(pathName, cred, Math.max(1000, deadline - Date.now())).then(function (res) {
    var out = ecardContent(res.status, res.data, label);
    if (!out.ok) throw reasonToError(out.reason, out.message);
    return out.value;
  });
}

// 二维码矩阵（照抄 qrMatrix：margin 4，Ecc.MEDIUM，版本 1–40，mask -1）
function qrMatrix(bytes, margin, mask) {
  var m = margin === undefined ? 4 : margin;
  var mk = mask === undefined ? -1 : mask;
  var seg = qrcodegen.QrSegment.makeBytes(Array.from(bytes));
  var qr = qrcodegen.QrCode.encodeSegments([seg], qrcodegen.QrCode.Ecc.MEDIUM, 1, 40, mk, false);
  var size = qr.size + 2 * m;
  var out = [];
  for (var y = 0; y < size; y++) {
    var row = [];
    for (var x = 0; x < size; x++) row.push(qr.getModule(x - m, y - m) === true);
    out.push(row);
  }
  return out;
}

// 取一次码（照抄 I()）：config 缓存 6 小时（按 staffCode）
function fetchPayCodeWithCredential(cred, deadline) {
  var startedAt = Date.now();
  var cachedConfig =
    configCache && configCache.staffCode === cred.staffCode && startedAt - configCache.at < 21600000 ? configCache.value : null;
  return Promise.all([
    cachedConfig
      ? Promise.resolve(cachedConfig)
      : ecardFetch('/server/virtualCard/config', '读取校园码配置', cred, deadline),
    ecardFetch('/server/virtualCard/qrcodeOffline', '获取当前校园码', cred, deadline)
  ]).then(function (pair) {
    var config = pair[0];
    var payload = pair[1];
    if (cachedConfig === null) configCache = { staffCode: cred.staffCode, value: config, at: Date.now() };
    var decoded = decodeEcardCode(config, payload, cred.staffCode);
    if (!decoded.ok) throw require('./api.js').ApiError('invalid-response', decoded.error);
    var matrix = qrMatrix(decoded.value.bytes);
    return {
      payload: 'local-' + startedAt.toString(36),
      display: '仅限本人当面使用',
      ttlMs: 60000 - (Date.now() - startedAt),
      matrix: matrix,
      balanceCents: decoded.value.balanceCents
    };
  });
}

// 取码（照抄 directPayCode）：凭证失效时换新重试一次；verification/rate-limited/unauthorized 直接抛
function directPayCode() {
  if (!PAY_DIRECT || Date.now() < payRateLimitedUntil) return Promise.resolve(null);
  var deadline = Date.now() + 30000;
  return ensureCredential()
    .then(function (cred) {
      return fetchPayCodeWithCredential(cred, deadline).catch(function (err) {
        var code = err && err.code;
        if (code !== 'upstream' && code !== 'invalid-response' && code !== 'network') throw err;
        return warmCardCredential(true).then(function (cred2) {
          return fetchPayCodeWithCredential(cred2, deadline);
        });
      });
    })
    .catch(function (err) {
      var code = err && err.code;
      if (code === 'verification' || code === 'rate-limited' || code === 'unauthorized') throw err;
      if (code === 'rate-limited') payRateLimitedUntil = Date.now() + 120000;
      return null;
    });
}

// ---- 付款码预热：页面切入前先取好，避免白屏 ----
var primed = null; // { code, obtainedAt, epoch }
var priming = null;
var lastPrimeAt = 0;

function resetPrime() {
  primed = null;
  priming = null;
  remote.cancelPayCode();
}

function dropPrimed() {
  resetPrime();
}

function primeAge(nowMs) {
  if (!primed) return Infinity;
  return nowMs - primed.obtainedAt;
}

function primeLeft(nowMs) {
  if (!primed) return 0;
  return primed.code.ttlMs - (nowMs - primed.obtainedAt);
}

function primePayCode() {
  var nowMs = Date.now();
  if (priming) return priming;
  if (primeLeft(nowMs) > 20000) return Promise.resolve(primed.code);
  if (nowMs - lastPrimeAt < PRIME_MIN_GAP_MS) return Promise.resolve(null);
  var generation = primed ? primed.epoch : 0;
  lastPrimeAt = nowMs;
  var epoch = require('./api.js').apiIdentity();
  priming = directPayCode()
    .then(function (code) {
      if (epoch !== require('./api.js').apiIdentity()) return null;
      primed = { code: code, obtainedAt: Date.now(), epoch: generation + 1 };
      return code;
    })
    .catch(function () {
      return null;
    })
    .then(function (r) {
      priming = null;
      return r;
    });
  return priming;
}

// 取码：够新就直接用，否则现取
function takePayCode() {
  var nowMs = Date.now();
  if (primed && primeLeft(nowMs) >= PRIME_MIN_LEFT_MS) {
    var code = primed.code;
    primed = null;
    return Promise.resolve(code);
  }
  // 按原程序直连学校 e 卡接口取码（不再走 /card/pay-code）
  return directPayCode().then(function (code) {
    if (!code) throw require('./api.js').ApiError('invalid-response', '当前无法获取校园码');
    return code;
  });
}


// ---------------------------------------------------------------- 交易流水（照抄 0C160122）
function yuan(cents) {
  return (cents / 100).toFixed(2);
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function monthRange(y, m) {
  var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: y + '-' + pad2(m) + '-01', to: y + '-' + pad2(m) + '-' + pad2(last) };
}

// 行归一：id=date|journo 去重，金额取绝对值，摘要命中关键词即视为收入
function decodeTrades(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  var seen = {};
  raw.slice(0, 1200).forEach(function (t) {
    if (!CE.isRecord(t)) return;
    var at = typeof t.date === 'string' ? t.date.trim().slice(0, 10) : '';
    var journo = t.journo === undefined || t.journo === null ? '' : String(t.journo);
    var id = at + '|' + journo;
    if (seen[id]) return;
    seen[id] = 1;
    var summary = typeof t.summary === 'string' ? t.summary : '';
    out.push({
      id: id,
      at: at,
      merchant: summary,
      summary: summary,
      cents: Math.round(100 * Math.abs(Number(t.amt) || 0)),
      income: t.isRefund === true || /充值|退款|补助|补贴|返还|转入|圈存/.test(summary)
    });
  });
  out.sort(function (a, b) {
    return a.at < b.at ? 1 : a.at > b.at ? -1 : 0;
  });
  return out;
}

// 月度视图：spent/income/count/daily/top/days
function monthVM(trades, year, month, mode) {
  // 原程序不按月过滤：入参应已是目标月份的流水，这里只做聚合
  var rows = (trades || []).slice();
  var spentCents = 0;
  var incomeCents = 0;
  rows.forEach(function (t) {
    if (t.income) incomeCents += t.cents;
    else spentCents += t.cents;
  });
  var spendDays = [];
  var byMerchant = {};
  rows.forEach(function (t) {
    if (t.income) return;
    if (spendDays.indexOf(t.at) < 0) spendDays.push(t.at);
    byMerchant[t.merchant] = (byMerchant[t.merchant] || 0) + t.cents;
  });
  var top = Object.keys(byMerchant)
    .map(function (name) {
      return { name: name, cents: byMerchant[name] };
    })
    .sort(function (a, b) {
      return b.cents - a.cents;
    })
    .slice(0, 3)
    .map(function (m) {
      return {
        name: m.name,
        amount: yuan(m.cents),
        pct: spentCents > 0 ? Math.round((m.cents / spentCents) * 100) : 0
      };
    });

  var dayKeys = [];
  rows.forEach(function (t) {
    if (dayKeys.indexOf(t.at) < 0) dayKeys.push(t.at);
  });
  dayKeys.sort(function (a, b) {
    return a < b ? 1 : a > b ? -1 : 0;
  });
  var days = dayKeys.map(function (key) {
    var parts = key.split('-').map(Number);
    var epoch = time.epochDayFromYMD(parts[0], parts[1], parts[2]);
    var weekday = epoch.ok ? time.WEEKDAY_CN[time.weekdayOf(epoch.value)] : '';
    var dayRows = rows.filter(function (t) {
      return t.at === key;
    });
    var daySpent = 0;
    dayRows.forEach(function (t) {
      if (!t.income) daySpent += t.cents;
    });
    return {
      key: key,
      title: parts[1] + '月' + parts[2] + '日 ' + weekday,
      spent: yuan(daySpent),
      rows: dayRows.map(function (t) {
        return {
          id: t.id,
          merchant: t.merchant,
          meta: '',
          amount: (t.income ? '+' : '-') + yuan(t.cents),
          income: t.income
        };
      })
    };
  });

  return {
    spent: yuan(spentCents),
    income: yuan(incomeCents),
    count: rows.length,
    daily: spendDays.length ? yuan(Math.round(spentCents / spendDays.length)) : '0.00',
    top: top,
    days: days
  };
}

// 取码链路诊断：一步一步问服务端，返回每步的状态，不抛错
function diagnoseCard() {
  var api = require('./api.js');
  var steps = [];
  var record = function (name, ok, detail) {
    steps.push({ step: name, ok: ok, detail: detail });
  };
  return api
    .request('/auth/session', 'GET')
    .then(function (data) {
      var sess = CE.isRecord(data) ? data : {};
      record('会话 /auth/session', true, {
        signedIn: /已登录|登录/.test(JSON.stringify(sess).slice(0, 0)) ? true : undefined,
        keys: Object.keys(sess).join(','),
        hasSchool: sess.school !== undefined || sess.campus !== undefined || sess.card !== undefined
      });
      return null;
    })
    .catch(function (err) {
      record('会话 /auth/session', false, { code: err && err.code, msg: err && err.message });
    })
    .then(function () {
      forgetCardCredential();
      return api.sealedRequest('/card/credential', { stale: true }, false, 15000);
    })
    .then(function (data) {
      var cred = validateCredential(data);
      record('凭证 /card/credential', !!cred, cred ? { expiresInMin: Math.round((cred.expiresAt - Date.now()) / 60000) } : { raw: JSON.stringify(data).slice(0, 120) });
    })
    .catch(function (err) {
      record('凭证 /card/credential', false, { code: err && err.code, msg: err && err.message });
    })
    .then(function () {
      return remote.payCode();
    })
    .then(function (code) {
      record('取码 /card/pay-code', true, { hasCode: !!(code && code.code), ttlMs: code && code.ttlMs });
    })
    .catch(function (err) {
      record('取码 /card/pay-code', false, { code: err && err.code, msg: err && err.message });
    })
    .then(function () {
      return { at: Date.now(), steps: steps };
    });
}
module.exports = {
  ecardRequest: ecardRequest,
  fetchPayCodeWithCredential: fetchPayCodeWithCredential,
  directPayCode: directPayCode,
  qrMatrix: qrMatrix,
  ecardContent: ecardContent,
  PAY_MAX_TTL_MS: PAY_MAX_TTL_MS,
  PAY_REFRESH_LEAD_MS: PAY_REFRESH_LEAD_MS,
  PAY_RETRY_SOON_MS: PAY_RETRY_SOON_MS,
  PAY_MAX_BACKOFF_MS: PAY_MAX_BACKOFF_MS,
  PAY_INITIAL: PAY_INITIAL,
  PRIME_MIN_LEFT_MS: PRIME_MIN_LEFT_MS,
  PRIME_MIN_GAP_MS: PRIME_MIN_GAP_MS,
  payStep: payStep,
  payBackoffMs: payBackoffMs,
  isValidCode: isValidCode,
  visibleCode: visibleCode,
  secondsLeft: secondsLeft,
  demoMatrix: demoMatrix,
  amountInCents: amountInCents,
  diagnoseCard: diagnoseCard,
  decodeEcardCode: decodeEcardCode,
  warmCardCredential: warmCardCredential,
  forgetCardCredential: forgetCardCredential,
  readCredential: readCredential,
  ensureCredential: ensureCredential,
  decodeTrades: decodeTrades,
  monthRange: monthRange,
  monthVM: monthVM,
  yuan: yuan,
  primePayCode: primePayCode,
  takePayCode: takePayCode,
  dropPrimed: dropPrimed,
  primeLeft: primeLeft
};
