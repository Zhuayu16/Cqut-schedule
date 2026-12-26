// VIP：套餐表与门禁（语义照抄 E6FA0A90 / 58A8D0D0）
// 本工程暂不做付费：GATE_OFF = true 时全部能力放行，套餐仅展示。

var CE = require('./contract.js');
var remote = require('./remote.js');
var store = require('./store.js');
var account = require('./account.js');
var time = require('./time.js');

var VIP_PRICE_CENTS = 990;
var VIP_PERIOD_DAYS = 30;
var NO_VIP = { active: false, until: 0, planId: '', daysLeft: 0 };
var FEATURE_NAME = {};

var GATE_OFF = true; // true = 不拦付费功能
var VIP_PLANS = [
  { id: 'month', name: '月卡', days: 30, cents: 990, tag: '', hint: '先用一个月试试' },
  { id: 'quarter', name: '季卡', days: 90, cents: 2690, tag: '', hint: '' },
  { id: 'term', name: '学期卡', days: 180, cents: 3990, tag: '最受欢迎', hint: '开学用到期末' },
  { id: 'year', name: '年卡', days: 365, cents: 6990, tag: '最优惠', hint: '' }
];

var VIP_PERKS = [
  { feature: 'auto-grab', title: '自动抢二课', text: '报名一开放就提交' },
  { feature: 'auto-signin', title: '自动签到', text: '到场即签，不用盯' },
  { feature: 'auto-summary', title: '自动写总结', text: '签退后自动提交' },
  { feature: 'one-tap-eval', title: '一键评教', text: '发现待评，一键提交' },
  { feature: 'library', title: '图书馆座位秒抢', text: '开放瞬间自动预约' },
  { feature: 'rooms', title: '空教室随时查', text: '空闲教室查询不限次' },
  { feature: 'campus-intel', title: '校园情报', text: '每日动态全部可见' },
  { feature: 'notify', title: '消息提醒不限次', text: '课前考试成绩都提醒' },
  { feature: 'directory', title: '信息查询不限次', text: '教师、校领导随时查' },
  { feature: 'no-ads', title: '纯净无广告', text: '全程无广告打扰' }
];
VIP_PERKS.forEach(function (p) {
  FEATURE_NAME[p.feature] = p.title;
});
var cache = null;

function nowOf(nowMs) {
  return CE.isFiniteNumber(nowMs) ? nowMs : time.now();
}

// 基准价文案（原程序 priceText 不带参数，恒返回 990 的文案）
// 分 → 元（整数不带小数点）
function money(cents) {
  var v = Number(cents) || 0;
  // 990 -> 9.9；897 -> 8.97；500 -> 5（去掉多余的 0）
  return (v / 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

// 折算每月价格（更低的那档）
function lowestPerMonth(plans) {
  var list = Array.isArray(plans) ? plans : [];
  if (!list.length) return "";
  var best = list[0];
  list.forEach(function (p) {
    if (p.cents / p.days < best.cents / best.days) best = p;
  });
  return money(Math.round((best.cents / best.days) * 30));
}

function isPlanId(id) {
  return VIP_PLANS.some(function (p) {
    return p.id === id;
  });
}

// 解析 VIP 状态（原程序 decodeVip 口径）
function decodeVip(raw) {
  if (!CE.isRecord(raw)) return NO_VIP;
  var until = CE.isFiniteNumber(raw.until) ? raw.until : 0;
  return {
    active: raw.active === true && until > Date.now(),
    until: until,
    planId: typeof raw.planId === "string" ? raw.planId : "",
    daysLeft: until > Date.now() ? Math.ceil((until - Date.now()) / 86400000) : 0
  };
}

function priceText() {
  return money(VIP_PRICE_CENTS);
}

function isVip(state, nowMs) {
  return !!state && state.until > nowOf(nowMs);
}

function daysLeft(state, nowMs) {
  if (!isVip(state, nowMs)) return 0;
  return Math.ceil((state.until - nowOf(nowMs)) / 86400000);
}

function extend(state, nowMs, days) {
  var base = Math.max((state && state.until) || 0, nowOf(nowMs));
  return { until: base + (days || VIP_PERIOD_DAYS) * 86400000 };
}

// 套餐展示换算：每月单价 / 省多少 / 折扣（off = round(100×ratio)/10）
function planVM(plan) {
  var faceValue = (VIP_PRICE_CENTS * plan.days) / 30;
  var ratio = plan.cents / faceValue;
  var saveYuan = Math.floor((faceValue - plan.cents) / 100);
  var off = Math.round(100 * ratio) / 10;
  var perDay = plan.cents / plan.days;
  var showSave = plan.id !== 'month' && saveYuan >= 1;
  return {
    id: plan.id,
    name: plan.name,
    tag: plan.tag,
    price: money(plan.cents),
    days: plan.days,
    perMonth: money(Math.round((plan.cents / plan.days) * 30)),
    save: showSave ? '省 ¥' + saveYuan + ' · ' + off + ' 折' : '',
    off: showSave ? off + '折' : '',
    hint: plan.id === 'year' ? '每天约 ¥' + (perDay / 100).toFixed(2) : plan.hint
  };
}

function storageKey() {
  return 'vip:' + (account.accountKey() || 'anon');
}

function get() {
  if (cache) return cache;
  var rec = store.sealedLoad(storageKey(), function (raw) {
    var d = decodeVip(raw);
    return d.ok ? CE.ok(d.value) : CE.err('bad vip');
  });
  cache = rec ? rec.data : NO_VIP;
  return cache;
}


function can() {
  return GATE_OFF ? true : active();
}

function refresh() {
  if (!require('./api.js').currentToken()) return Promise.resolve(get());
  return remote
    .call('/vip', 'GET')
    .then(function (data) {
      var d = decodeVip(data);
      if (d.ok) {
        cache = d.value;
        store.sealedSave(storageKey(), cache, time.now());
      }
      return get();
    })
    .catch(function () {
      return get();
    });
}

function ensureTicket() {
  return Promise.resolve(true);
}

// 本工程不做订阅：任何调用都直接放行，逻辑上不再存在「需要会员」的分支
function requireVip() {
  return Promise.resolve(true);
}

function active() {
  return true;
}

module.exports = {
  decodeVip: decodeVip,
  isPlanId: isPlanId,
  lowestPerMonth: lowestPerMonth,
  money: money,
  NO_VIP: NO_VIP,
  FEATURE_NAME: FEATURE_NAME,
  VIP_PERKS: VIP_PERKS,
  VIP_PERIOD_DAYS: VIP_PERIOD_DAYS,
  VIP_PRICE_CENTS: VIP_PRICE_CENTS,
  GATE_OFF: GATE_OFF,
  VIP_PLANS: VIP_PLANS,
  priceText: priceText,
  planVM: planVM,
  isVip: isVip,
  daysLeft: daysLeft,
  extend: extend,
  get: get,
  active: active,
  can: can,
  refresh: refresh,
  ensureTicket: ensureTicket,
  requireVip: requireVip
};
