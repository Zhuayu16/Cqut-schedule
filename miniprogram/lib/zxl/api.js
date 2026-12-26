// 网络层：照抄 DC3AC734 + E4705463
// 契约：path 只能是 /a/b 形式（禁止查询串）；响应必须是 {ok,data} 或 {sr:{n,c}}

var CONFIG = require('./config.js').CONFIG;
var crypto = require('./crypto.js');
var store = require('./store.js');
var CE = require('./contract.js');
var errorMod = require('./error.js');
var ApiError = errorMod.ApiError;

var TOKEN = null;
var EPOCH = 0;          // 账号代数：换号即 +1，在飞请求回来自动作废
var RESPONSE_KEY = null; // Uint8Array(32)
var LISTENERS = [];
var UNAUTH_LISTENERS = [];
var LOAD_LEVEL = 0;
var LOAD_AT = 0;

var transport = null; // 测试可注入：fn({url, method, data, header, timeout}) -> Promise<{statusCode, data, header}>

function setTransport(fn) {
  transport = fn;
}

function defaultTransport(opts) {
  return new Promise(function (resolve, reject) {
    if (typeof wx === 'undefined' || !wx.request) {
      reject(new Error('no-transport'));
      return;
    }
    wx.request({
      url: opts.url,
      method: opts.method,
      data: opts.data,
      header: opts.header,
      timeout: opts.timeout,
      success: function (res) {
        resolve({ statusCode: res.statusCode, data: res.data, header: res.header || {} });
      },
      fail: function (err) {
        reject(new Error((err && err.errMsg) || 'request:fail'));
      }
    });
  });
}

function apiIdentity() {
  return EPOCH;
}

function onApiIdentityChange(fn) {
  LISTENERS.push(fn);
  return function () {
    LISTENERS = LISTENERS.filter(function (f) {
      return f !== fn;
    });
  };
}

// 401 自救：由 auth 注册「静默重登」，请求层在抛错前先试一次
var reloginHook = null;
var reloginCan = null;
var reloginPending = null;

function setReloginHook(fn, can) {
  reloginHook = typeof fn === 'function' ? fn : null;
  reloginCan = typeof can === 'function' ? can : null;
}

function tryRelogin() {
  if (!reloginHook) return Promise.resolve(false);
  if (reloginCan && !reloginCan()) return Promise.resolve(false);
  if (reloginPending) return reloginPending;
  reloginPending = reloginHook()
    .then(function (ok) {
      reloginPending = null;
      return ok === true;
    })
    .catch(function () {
      reloginPending = null;
      return false;
    });
  return reloginPending;
}

function onApiUnauthorized(fn) {
  UNAUTH_LISTENERS.push(fn);
  return function () {
    UNAUTH_LISTENERS = UNAUTH_LISTENERS.filter(function (f) {
      return f !== fn;
    });
  };
}

function emitUnauthorized() {
  UNAUTH_LISTENERS.slice().forEach(function (fn) {
    try {
      fn();
    } catch (e) {}
  });
}

function currentToken() {
  return TOKEN;
}

function setApiToken(token) {
  var next = token || null;
  if (next === TOKEN) return;
  TOKEN = next;
  EPOCH += 1;
  if (RESPONSE_KEY) {
    RESPONSE_KEY.fill(0);
    RESPONSE_KEY = null;
  }
  LISTENERS.slice().forEach(function (fn) {
    try {
      fn(EPOCH);
    } catch (e) {}
  });
}

function hasResponseKey() {
  return !!RESPONSE_KEY;
}

function setResponseKey(token, key32) {
  if (!key32 || key32.length !== 32) return false;
  if (token !== TOKEN) return false;
  RESPONSE_KEY = key32;
  store.sealedSave('api-response-key', { t: String(token).slice(-16), k: crypto.toHex(key32) }, Date.now());
  return true;
}

// 登录响应里带 responseKey（hex），这里落地 + 复活
function adoptResponseKey(token, hex) {
  var bytes = crypto.fromHex(String(hex || ''));
  if (!bytes || bytes.length !== 32) return false;
  return setResponseKey(token, bytes);
}

function restoreResponseKey(token) {
  var rec = store.sealedLoad('api-response-key', function (raw) {
    if (!raw || typeof raw.t !== 'string' || typeof raw.k !== 'string') return CE.err('bad key');
    return CE.ok(raw);
  });
  if (rec && rec.data.t === String(token).slice(-16)) {
    var bytes = crypto.fromHex(rec.data.k);
    if (bytes && bytes.length === 32) {
      if (token === TOKEN) RESPONSE_KEY = bytes;
      return true;
    }
  }
  return false;
}

function serverLoad() {
  return Date.now() - LOAD_AT < 120000 ? LOAD_LEVEL : 0;
}

function noteLoad(level) {
  var n = Number(level);
  if (n === 0 || n === 1 || n === 2) {
    LOAD_LEVEL = n;
    LOAD_AT = Date.now();
  }
}

// wx 失败原因归类，便于给出可操作提示
function failCode(errMsg) {
  var m = String(errMsg || '');
  if (/domain list|合法域名|url not in/i.test(m)) return 'domain';
  if (/ssl|tls|certificate|cert|handshake|证书/i.test(m)) return 'ssl';
  if (/NAME_NOT_RESOLVED|resolve|dns|host/i.test(m)) return 'dns';
  if (/timeout|timed out|超时/i.test(m)) return 'timeout';
  if (/INTERNET_DISCONNECTED|network is unreachable|offline|没有网络/i.test(m)) return 'offline';
  if (/CONNECTION_REFUSED|ECONNREFUSED/i.test(m)) return 'refused';
  if (/RESET|ABORTED|CLOSED/i.test(m)) return 'reset';
  if (/abort/i.test(m)) return 'abort';
  return 'other';
}

var CODE_WHITELIST = {
  network: 1,
  rejected: 1,
  unauthorized: 1,
  unsupported: 1,
  'invalid-response': 1,
  verification: 1,
  'rate-limited': 1,
  upstream: 1,
  internal: 1
};

function normalizeError(path, raw, status) {
  var e = raw && typeof raw === 'object' ? raw : {};
  var code = typeof e.code === 'string' ? e.code : 'upstream';
  if (code === 'maintenance') {
    noteLoad(2);
    return ApiError('rate-limited', e.message || '服务器正在恢复，先为你显示本地数据', true);
  }
  if (!CODE_WHITELIST[code]) code = 'upstream';
  var message = typeof e.message === 'string' ? e.message : '';
  var out = ApiError(code, message, e.retryable === true);
  out.requestId = typeof e.requestId === 'string' ? e.requestId : null;
  out.stage = typeof e.stage === 'string' ? e.stage : null;
  out.path = path;
  out.status = status;
  return out;
}

/**
 * 主请求方法。成功 resolve 的是 body.data（已解包），失败 reject ApiError。
 * @param {string} path 形如 /schedule
 * @param {string} method GET|POST
 * @param {object} data body
 * @param {boolean} authOptional 登录类接口允许无 token
 * @param {number} timeout
 */
function request(path, method, data, authOptional, timeout, retried) {
  var m = method || 'GET';
  var body = data === undefined ? null : data;
  var allowAnon = authOptional === true;
  var ms = timeout || CONFIG.API_TIMEOUT_MS;

  if (!/^\/[a-zA-Z0-9/_-]+$/.test(path)) {
    return Promise.reject(ApiError('rejected', '接口地址不正确'));
  }
  if (!allowAnon && !TOKEN) {
    return Promise.reject(ApiError('unauthorized', '请先登录'));
  }
  var base = String(CONFIG.API_BASE_URL).replace(/\/+$/, '');
  if (!/^https:\/\/[^/?#]+(?:\/[^?#]*)?$/.test(base) && !/^http:\/\/127\.0\.0\.1:\d+(?:\/[^?#]*)?$/.test(base)) {
    return Promise.reject(ApiError('rejected', '请先配置后端 HTTPS 服务地址'));
  }

  var epoch = EPOCH;
  var token = TOKEN;
  var header = { 'Content-Type': 'application/json' };
  if (token && !allowAnon) header.Authorization = 'Bearer ' + token;
  if (RESPONSE_KEY && token && !allowAnon) header['X-Seal'] = '1';

  var send = transport || defaultTransport;
  var timer = null;
  var aborted = false;

  var netPromise = send({
    url: base + path,
    method: m,
    data: body === null ? {} : body,
    header: header,
    timeout: ms
  });

  var timeoutPromise = new Promise(function (_, reject) {
    timer = setTimeout(function () {
      aborted = true;
      reject(new Error('timeout'));
    }, ms);
  });

  return Promise.race([netPromise, timeoutPromise])
    .then(function (res) {
      clearTimeout(timer);
      if (aborted) return;
      var h = (res && res.header) || {};
      noteLoad(h['X-Cqut-Load'] || h['x-cqut-load']);
      if (!allowAnon && epoch !== EPOCH) {
        throw ApiError('unauthorized', '账号已切换，请重新加载');
      }
      var status = res.statusCode;
      if (status === 401 && !allowAnon) {
        if (!retried) {
          return tryRelogin().then(function (ok) {
            if (!ok) {
              emitUnauthorized();
              throw ApiError('unauthorized', '登录已过期，请重新登录');
            }
            return request(path, method, data, authOptional, timeout, true);
          });
        }
        emitUnauthorized();
        throw ApiError('unauthorized', '登录已过期，请重新登录');
      }
      var payload = res.data;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload);
        } catch (e) {
          throw ApiError('invalid-response', '服务返回格式异常，请稍后重试');
        }
      }
      if (CE.isRecord(payload) && CE.isRecord(payload.sr)) {
        var opened = RESPONSE_KEY ? crypto.openSealedReply(RESPONSE_KEY, payload.sr) : undefined;
        if (opened === undefined) {
          throw ApiError('invalid-response', errorMod.withRef('服务返回的数据校验失败，请重新登录后再试', errorMod.newRef()));
        }
        payload = opened;
      }
      if (!CE.isRecord(payload) || typeof payload.ok !== 'boolean') {
        throw ApiError('invalid-response', errorMod.withRef('服务返回格式异常，请稍后重试', errorMod.newRef()));
      }
      if (payload.ok === true && status >= 200 && status < 300 && Object.prototype.hasOwnProperty.call(payload, 'data')) {
        return payload.data;
      }
      throw normalizeError(path, payload.error, status);
    })
    .catch(function (err) {
      clearTimeout(timer);
      if (err && err.code) throw err;
      if (err && err.message === 'timeout') {
        throw ApiError('network', allowAnon ? '登录验证超时，请稍后重试' : '连接较慢，请稍后手动重试', false);
      }
      var code = failCode(err && err.message);
      var netMsg = {
        domain: '服务域名未加入小程序合法域名列表（请在后台配置或开启真机调试）',
        ssl: '服务安全证书校验失败，请稍后再试',
        dns: '无法解析服务域名，请检查网络连接',
        offline: '当前无网络连接，请检查网络设置',
        refused: '校园服务暂时无响应，请稍后再试'
      }[code] || '网络不太稳定，请稍后再试';
      var netErr = ApiError('network', netMsg, false);
      netErr.failCode = code;
      throw netErr;
    });
}

/**
 * 长任务：先发一次，若返回 {status:"pending", operationId} 则轮询 /operations/{id}
 * 退避：retryAfterMs ?? 500，倍数 1 / 1.6(≥5) / 2.5(≥12)，夹在 300..3000ms（/checkin 压到 600）
 */
function requestOperation(path, method, opts) {
  var options = opts || {};
  var budget = options.budgetMs || CONFIG.API_TIMEOUT_MS;
  var deadline = Date.now() + budget;
  var epoch = EPOCH;
  var isActive = typeof options.isActive === 'function' ? options.isActive : function () {
    return true;
  };
  var isCheckin = path.indexOf('/checkin/') === 0;

  function first() {
    return request(path, method, options.data, false, Math.min(10000, budget));
  }

  function poll(operationId) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(operationId)) {
      return Promise.reject(ApiError('invalid-response', '任务编号异常'));
    }
    var attempt = 0;
    var started = Date.now();

    function tick() {
      if (epoch !== EPOCH || !isActive()) return Promise.reject(ApiError('rejected', '已停止本次同步', false));
      var left = deadline - Date.now();
      if (left <= 0) return Promise.reject(ApiError('network', '同步较慢，请稍后手动刷新', false));
      return request('/operations/' + operationId, 'GET', null, false, Math.min(10000, Math.max(1000, left))).then(
        function (res) {
          if (res && res.status === 'pending') {
            attempt += 1;
            var base = typeof res.retryAfterMs === 'number' ? res.retryAfterMs : 500;
            var mult = isCheckin ? 1 : attempt >= 12 ? 2.5 : attempt >= 5 ? 1.6 : 1;
            var cap = isCheckin ? 600 : 3000;
            var delay = Math.min(cap, Math.max(300, base * mult));
            return new Promise(function (r) {
              setTimeout(r, delay);
            }).then(tick);
          }
          // 原程序：requestOperation resolve { data, transportMs }，data 是接口业务数据
          return { data: res, transportMs: Date.now() - started };
        }
      );
    }
    return tick();
  }

  return first().then(function (res) {
    if (res && res.status === 'pending' && res.operationId) return poll(res.operationId);
    return { data: res, transportMs: 0 };
  });
}

// 封包：加密需要随机池，池空先补池再重试；补池失败就降级弱随机，绝不中断登录
function sealOnce(body) {
  return crypto.sealBox(CONFIG.SERVER_BOX_KEY, CONFIG.SERVER_BOX_KEY_ID, body, Date.now());
}

function buildWire(body) {
  try {
    return Promise.resolve(sealOnce(body));
  } catch (e) {
    var msg = (e && e.message) || '';
    if (msg === 'secure-random-exhausted') {
      return crypto
        .secureReady(2048)
        .then(function () {
          return sealOnce(body);
        })
        .catch(function () {
          crypto.forceWeak('pool-refill-failed');
          return sealOnce(body);
        });
    }
    if (msg === 'secure-config') {
      throw ApiError('unsupported', '加密配置异常：服务端公钥无效');
    }
    // 其它异常带上真实原因，别再一律说版本过低
    throw ApiError('unsupported', '加密失败：' + (msg || 'unknown'), false);
  }
}

// 服务端把回包封进 sealed:{n,c} 时，用本次临时私钥解开
function unwrapSealed(path, opened) {
  if (opened === undefined) {
    throw ApiError('invalid-response', '服务返回的加密数据校验失败（回包无法解密）');
  }
  if (CE.isRecord(opened) && opened.ok === true && Object.prototype.hasOwnProperty.call(opened, 'data')) {
    return opened.data;
  }
  if (CE.isRecord(opened) && opened.ok === false) {
    throw normalizeError(path, opened.error, 200);
  }
  return opened;
}

// 密封请求：核心敏感接口（登录、卡凭证、自动化授权）专用
function sealedRequest(path, payload, authOptional, timeout) {
  var body = Object.assign({}, payload || {});
  return crypto
    .secureReady(256)
    .catch(function () {
      crypto.forceWeak('secure-ready-failed');
    })
    .then(function () {
      return buildWire(body);
    })
    .then(function (boxed) {
      var wire = boxed.wire;
      Object.keys(body).forEach(function (k) {
        delete body[k];
      });
      return request(path, 'POST', { sealed: wire }, authOptional === true, timeout).then(function (data) {
        // 服务端加密回包：{ sealed: { n, c } }
        if (CE.isRecord(data) && CE.isRecord(data.sealed)) {
          return unwrapSealed(path, boxed.open(data));
        }
        return data;
      });
    });
}

module.exports = {
  ApiError: ApiError,
  request: request,
  requestOperation: requestOperation,
  sealedRequest: sealedRequest,
  apiIdentity: apiIdentity,
  setApiToken: setApiToken,
  currentToken: currentToken,
  onApiIdentityChange: onApiIdentityChange,
  onApiUnauthorized: onApiUnauthorized,
  setReloginHook: setReloginHook,
  tryRelogin: tryRelogin,
  hasResponseKey: hasResponseKey,
  setResponseKey: setResponseKey,
  adoptResponseKey: adoptResponseKey,
  restoreResponseKey: restoreResponseKey,
  serverLoad: serverLoad,
  failCode: failCode,
  setTransport: setTransport
};
