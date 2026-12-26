// 契约工具：照抄逆向出的 CE2A9AD6 语义（ok/err/pre/post/invariant）
// 全部模块共用，任何断言失败都应抛 ContractViolation，便于定位「哪里不符合契约」

function ContractViolation(kind, message) {
  var e = new Error('[' + kind + '] ' + message);
  e.name = 'ContractViolation';
  e.kind = kind;
  return e;
}

function ok(value) {
  return { ok: true, value: value };
}

function err(error) {
  return { ok: false, error: error };
}

function pre(cond, message) {
  if (!cond) throw ContractViolation('precondition', message);
  return true;
}

function post(cond, message) {
  if (!cond) throw ContractViolation('postcondition', message);
  return true;
}

function invariant(cond, message) {
  if (!cond) throw ContractViolation('invariant', message);
  return true;
}

function unreachable(value, where) {
  throw ContractViolation('unreachable', where + ': ' + String(value));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v) {
  return typeof v === 'number' && isFinite(v);
}

function isInt(v) {
  return isFiniteNumber(v) && Math.floor(v) === v;
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.length > 0;
}

// 32 位 FNV-1a，全项目统一用它做「稳定分桶 / 指纹 / 账号命名空间」
function fnv1a(str) {
  var h = 0x811c9dc5;
  for (var i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// 按码点比较，避免 localeCompare 的平台差异
function compareCodePoint(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

// 深冻结：常量表用它锁死，防止运行期被改
function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    Object.keys(obj).forEach(function (k) {
      deepFreeze(obj[k]);
    });
  }
  return obj;
}

// 长度截断（服务端字段长度上限校验里大量使用）
function cut(v, max) {
  if (typeof v !== 'string') return '';
  return v.length > max ? v.slice(0, max) : v;
}

module.exports = {
  ContractViolation: ContractViolation,
  ok: ok,
  err: err,
  pre: pre,
  post: post,
  invariant: invariant,
  unreachable: unreachable,
  clamp: clamp,
  isRecord: isRecord,
  isFiniteNumber: isFiniteNumber,
  isInt: isInt,
  isNonEmptyString: isNonEmptyString,
  fnv1a: fnv1a,
  compareCodePoint: compareCodePoint,
  deepFreeze: deepFreeze,
  cut: cut
};
