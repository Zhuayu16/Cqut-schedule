// 错误类型与文案：照抄 F3735BD5 / 77567CF2 / 92FB7973
// 原则：能展示服务端原文就用原文，否则走本地兜底表，其余附「错误编号」

var REF_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function ApiError(code, message, retryable) {
  var e = new Error(message || code);
  e.name = 'ApiError';
  e.code = code || 'internal';
  e.message = message || '';
  e.retryable = retryable === true;
  e.requestId = null;
  return e;
}

var USER_MESSAGE = {
  network: '网络不太稳定，请稍后再试',
  rejected: '操作没有成功，请稍后再试',
  unauthorized: '登录已过期，请重新登录',
  unsupported: '该功能暂未开放',
  'invalid-response': '服务暂时异常，请稍后再试',
  verification: '学校要求进一步验证，请先到学校官方平台处理',
  'rate-limited': '操作太频繁了，请稍后再试',
  upstream: '学校服务暂时不可用，请稍后再试',
  internal: '服务暂时异常，请稍后再试',
  'need-vip': '该功能当前不可用'
};

var AUTH_MESSAGE = {
  rejected: '账号或密码错误',
  verification: '学校要求进一步验证，请先在学校官方平台登录一次',
  'rate-limited': '登录尝试过于频繁，请稍后再试',
  network: '暂时连不上学校服务，请稍后再试'
};

// 这些码一律用本地文案：服务端原话容易误导（例如把「学校要求验证」写成「请重新登录」）
var FORCE_LOCAL = { verification: 1, 'rate-limited': 1, 'need-vip': 1, upstream: 1, internal: 1 };

// 会员相关文案一律不展示（本工程不做订阅）
var MEMBERSHIP_WORDS = /会员|开通|订阅|付费|充值|VIP/i;

// 技术噪声：命中这些就不把服务端原文抛给用户
var NOISE = [
  /https?:\/\//i,
  /\b(undefined|null|NaN)\b/,
  /[A-Z_]{4,}/,
  /\{\s*"|\}\s*$/,
  /stack|error:|exception/i,
  /[\x00-\x08\x0b-\x1f]/,
  /[A-Za-z]{3,}\d{3,}/
];

function presentable(text) {
  if (typeof text !== 'string') return false;
  var t = text.trim();
  if (t.length < 2 || t.length > 80) return false;
  if (!/[\u4e00-\u9fa5]/.test(t)) return false;
  for (var i = 0; i < NOISE.length; i++) {
    if (NOISE[i].test(t)) return false;
  }
  return true;
}

function newRef() {
  var s = '';
  for (var i = 0; i < 6; i++) {
    s += REF_ALPHABET[Math.floor(Math.random() * REF_ALPHABET.length)];
  }
  return s;
}

function withRef(text, ref) {
  if (!ref) return text;
  return text + '（错误编号 ' + ref + '）';
}

// 不追编号的 code（这些错误用户自己就能处理）
var QUIET = { rejected: 1, unauthorized: 1, 'rate-limited': 1, verification: 1, 'need-vip': 1, empty: 1, cancel: 1 };

function userMessage(err) {
  var e = err || {};
  var code = e.code || 'internal';
  return USER_MESSAGE[code] || USER_MESSAGE.internal;
}

function authMessage(err) {
  var e = err || {};
  var raw = authMessageRaw(err);
  return MEMBERSHIP_WORDS.test(raw) ? '该功能当前不可用' : raw;
}

function authMessageRaw(err) {
  var e = err || {};
  var code = e.code || 'internal';
  return AUTH_MESSAGE[code] || USER_MESSAGE[code] || USER_MESSAGE.internal;
}

// 统一出口：优先服务端可展示原文，其次本地表，最后附编号
function errorText(err, fallback) {
  var text = errorTextRaw(err, fallback);
  // 服务端可能回「请先开通会员」这类文案，一律不展示
  if (typeof text === 'string' && MEMBERSHIP_WORDS.test(text)) return '该功能当前不可用';
  return text;
}

function errorTextRaw(err, fallback) {
  if (err && FORCE_LOCAL[err.code]) return USER_MESSAGE[err.code] || fallback || '操作没有成功，请稍后再试';
  var e = err || {};
  var code = e.code || 'internal';
  var base;
  if (presentable(e.message)) {
    base = e.message.trim();
  } else if (e.path && e.path.indexOf('/auth/') === 0 && AUTH_MESSAGE[code]) {
    base = AUTH_MESSAGE[code];
  } else {
    base = USER_MESSAGE[code] || fallback || USER_MESSAGE.internal;
  }
  if (QUIET[code]) return base;
  return base;
}

module.exports = {
  ApiError: ApiError,
  USER_MESSAGE: USER_MESSAGE,
  AUTH_MESSAGE: AUTH_MESSAGE,
  presentable: presentable,
  newRef: newRef,
  withRef: withRef,
  userMessage: userMessage,
  authMessage: authMessage,
  errorText: errorText
};
