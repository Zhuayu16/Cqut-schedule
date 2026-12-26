// 自动化：开关状态 / 目标 / 授权密码
// 照抄 D075B356：status 落 sealed 缓存，switch 需要 needPassword 时再补 grant

var CE = require('./contract.js');
var api = require('./api.js');
var store = require('./store.js');
var account = require('./account.js');
var vip = require('./vip.js');
var time = require('./time.js');

var TASK_STATES = ['waiting', 'watching', 'preparing', 'submitting', 'uncertain', 'success', 'pending-review', 'pending-draw', 'full', 'closed', 'verification', 'error', 'stopped', 'special'];

var ACTIVE_STATES = ['running', 'waiting', 'pending', 'queued', 'watching', 'verification'];

var OUTCOME_GROUPS = [{'key':'got','label':'已抢到'},{'key':'running','label':'进行中'},{'key':'missed','label':'没抢到'},{'key':'cancelled','label':'已取消'},{'key':'sensitive','label':'特殊活动'}];

var listened = [];
var status = null;
var pending = null;
var held = '';
var heldUntil = 0;
var granting = null;

function statusKey() {
  return account.cacheKey('auto-status');
}

var NO_JOB = { enabled: false, state: 'stopped', label: '未开启', problem: false };
var ALL_TARGET = { mode: 'all', activityId: '', title: '' };

function jobOf(raw) {
  var r = CE.isRecord(raw) ? raw : {};
  var label = typeof r.label === 'string' ? r.label : '';
  return {
    enabled: r.enabled === true,
    state: typeof r.state === 'string' ? r.state : 'stopped',
    label: label || (r.enabled === true ? '' : '未开启'),
    problem: r.problem === true
  };
}

/**
 * 自动化状态：照抄 462EB7A7 的归一化结果
 * { grabTarget, specialAllow, grab|sign|summary:{enabled,state,label,problem},
 *   authorized, booked7d, attended7d, running, bookings[], summaries[], attendance[] }
 * 顶层非法返回 null
 */
function decodeAutoStatus(raw) {
  if (!CE.isRecord(raw)) return null;
  if (!CE.isRecord(raw.grab) || !CE.isRecord(raw.sign) || !CE.isRecord(raw.summary)) return null;
  var list = function (v, map) {
    return Array.isArray(v) ? v.filter(CE.isRecord).map(map) : [];
  };
  return {
    grabTarget: ALL_TARGET,
    specialAllow: [],
    grab: jobOf(raw.grab),
    sign: jobOf(raw.sign),
    summary: jobOf(raw.summary),
    authorized: raw.authorized === true,
    booked7d: CE.isFiniteNumber(Number(raw.booked7d)) ? Number(raw.booked7d) : 0,
    attended7d: CE.isFiniteNumber(Number(raw.attended7d)) ? Number(raw.attended7d) : 0,
    running: CE.isFiniteNumber(Number(raw.running)) ? Number(raw.running) : 0,
    bookings: list(raw.bookings, function (b) {
      return {
        activityId: typeof b.activityId === 'string' ? b.activityId : '',
        title: typeof b.title === 'string' ? b.title : '',
        state: typeof b.state === 'string' ? b.state : '',
        label: typeof b.label === 'string' ? b.label : '',
        atMs: CE.isFiniteNumber(Number(b.atMs)) ? Number(b.atMs) : 0
      };
    }),
    summaries: list(raw.summaries, function (s) {
      return {
        activityId: typeof s.activityId === 'string' ? s.activityId : '',
        title: typeof s.title === 'string' ? s.title : '',
        state: typeof s.state === 'string' ? s.state : '',
        atMs: CE.isFiniteNumber(Number(s.atMs)) ? Number(s.atMs) : 0
      };
    }),
    attendance: list(raw.attendance, function (a) {
      return {
        activityId: typeof a.activityId === 'string' ? a.activityId : '',
        title: typeof a.title === 'string' ? a.title : '',
        action: typeof a.action === 'string' ? a.action : '',
        label: typeof a.label === 'string' ? a.label : '',
        time: typeof a.time === 'string' ? a.time : ''
      };
    })
  };
}

// 三开关视图：{ grab, sign, summary, on(开启个数) }
function autoSwitches(state) {
  var s = state || {};
  var grab = !!(s.grab && s.grab.enabled);
  var sign = !!(s.sign && s.sign.enabled);
  var summary = !!(s.summary && s.summary.enabled);
  return { grab: grab, sign: sign, summary: summary, on: (grab ? 1 : 0) + (sign ? 1 : 0) + (summary ? 1 : 0) };
}
// 任务列表（照抄 autoTasks）：taskId = 'b' + activityId；未知状态回落 waiting
var TASK_ALIAS = { cancelled: 'stopped', blocked: 'stopped' };

function autoTasks(state) {
  var s = state || {};
  var rows = [];
  (s.bookings || []).forEach(function (b) {
    if (!CE.isRecord(b)) return;
    var activityId = typeof b.activityId === 'string' ? b.activityId : '';
    var raw = typeof b.state === 'string' ? b.state : '';
    var alias = TASK_ALIAS[raw] || raw;
    var state2 = TASK_STATES.indexOf(alias) >= 0 ? alias : 'waiting';
    rows.push({
      taskId: 'b' + activityId,
      activityId: activityId,
      title: typeof b.title === 'string' ? b.title : '',
      mode: 'auto',
      state: state2,
      message: '',
      signupStartMs: 0,
      signupEndMs: 0,
      lastCheckedMs: 0,
      stoppedMs: 0,
      updatedMs: 0
    });
  });
  return rows;
}

// 异常提示（照抄 autoProblem）：只报第一条 problem，按 报名 → 签到 顺序
function autoProblem(state) {
  var s = state || {};
  if (s.grab && s.grab.problem) return '自动报名：' + (s.grab.label || '');
  if (s.sign && s.sign.problem) return '自动签到：' + (s.sign.label || '');
  return '';
}

// 标题归一：去掉所有空白
function normTitle(text) {
  return typeof text === 'string' ? text.replace(/\s+/g, '') : '';
}

function mineTitleSet(list) {
  var set = new Set();
  (Array.isArray(list) ? list : []).forEach(function (v) {
    var t = normTitle(v);
    if (t) set.add(t);
  });
  return set;
}

var OUTCOME_SUCCESS_STATES = ['success', 'pending-review', 'pending-draw'];

// 报名结果分组（照抄 bookingOutcomes）：去掉 watching/error/stopped 等无意义状态
function bookingOutcomes(bookings, mineTitles) {
  var out = [];
  var seen = new Set();
  (Array.isArray(bookings) ? bookings : []).forEach(function (b) {
    if (!CE.isRecord(b) || !b.activityId || seen.has(b.activityId)) return;
    seen.add(b.activityId);
    var st = typeof b.state === 'string' ? b.state : '';
    var title = typeof b.title === 'string' ? b.title : '';
    var group = '';
    var label = '';
    if (st === 'sensitive' || st === 'special') {
      group = 'sensitive';
      label = '特殊活动，默认不自动报名';
    } else if (st === 'cancelled') {
      group = 'cancelled';
      label = '报名已取消';
    } else if (OUTCOME_SUCCESS_STATES.indexOf(st) >= 0) {
      if (mineTitles && title && !mineTitles.has(normTitle(title))) {
        group = 'cancelled';
        label = '报名已被取消';
      } else {
        group = 'got';
        label = st === 'success' ? '已抢到' : st === 'pending-review' ? '已抢到 · 等待审核' : '已抢到 · 等待抽签';
      }
    } else if (st === 'waiting' || st === 'preparing') {
      group = 'running';
      label = '等待开报';
    } else if (st === 'submitting') {
      group = 'running';
      label = '正在提交';
    } else if (st === 'uncertain') {
      group = 'running';
      label = '已提交，正在核对';
    } else if (st === 'full') {
      group = 'running';
      label = '名额已满，候补中';
    } else if (st === 'closed') {
      group = 'missed';
      label = '没抢到 · 报名已结束';
    } else if (st === 'verification') {
      group = 'missed';
      label = '没抢到 · 学校要求验证';
    }
    if (group) out.push({ activityId: b.activityId, title: title, group: group, label: label });
  });
  return out;
}

function subscribe(fn) {
  listened.push(fn);
  return function () {
    listened = listened.filter(function (f) {
      return f !== fn;
    });
  };
}

function emit() {
  listened.slice().forEach(function (fn) {
    try {
      fn(status);
    } catch (e) {}
  });
}

function snapshot() {
  var key = statusKey();
  if (status && status.__key === key) return status;
  var rec = store.sealedLoad(key, function (raw) {
    var d = decodeAutoStatus(raw);
    return d ? CE.ok(d) : CE.err('bad status');
  });
  status = rec ? Object.assign({}, rec.data, { __key: key }) : null;
  return status;
}

function accept(data) {
  var d = decodeAutoStatus(data);
  if (!d) throw api.ApiError('invalid-response', '自动化状态格式异常');
  d.__key = statusKey();
  status = d;
  store.sealedSave(statusKey(), d, time.now());
  emit();
  return d;
}

function refresh() {
  if (pending) return pending;
  if (!api.currentToken()) return Promise.resolve(null);
  var epoch = api.apiIdentity();
  var key = statusKey();
  pending = vip
    .ensureTicket()
    .then(function () {
      return api.request('/automation/status');
    })
    .then(function (data) {
      if (epoch !== api.apiIdentity() || key !== statusKey()) return null;
      return accept(data);
    })
    .catch(function () {
      return snapshot();
    })
    .then(function (r) {
      pending = null;
      return r;
    });
  return pending;
}

// 开关：on 需要票据；服务端要密码时先 grant 再重发一次
function switchFeature(feature, on) {
  var send = function () {
    return api.sealedRequest('/automation/switch', { feature: feature, on: on === true, consent: true }, false, 30000);
  };
  return (on ? vip.ensureTicket() : Promise.resolve(true))
    .then(send)
    .then(function (data) {
      if (CE.isRecord(data) && data.needPassword === true) {
        return tryGrant().then(function (ok) {
          if (!ok) return 'need-password';
          return send().then(function () {
            accept(data);
            return 'ok';
          });
        });
      }
      accept(data);
      return 'ok';
    });
}

// 目标：all（全部可报名）/ single（指定活动）
function setTarget(mode, activityId, title) {
  var body = { mode: mode === 'single' ? 'single' : 'all' };
  if (body.mode === 'single') {
    body.activityId = activityId || '';
    body.title = title || '';
  }
  return vip
    .ensureTicket()
    .then(function () {
      return api.request('/automation/target', 'POST', body);
    })
    .then(function (data) {
      accept(data);
      return autoSwitches(status);
    });
}

function setSpecial(activityId, title, on) {
  return vip
    .ensureTicket()
    .then(function () {
      return api.request('/automation/special', 'POST', { activityId: activityId, title: title, on: on === true });
    })
    .then(function (data) {
      accept(data);
      return autoSwitches(status);
    });
}

// 高危开关需要二次提供密码；这里只在内存留 30 分钟
function hold(password) {
  if (!password || password.length < 6) return;
  held = password;
  heldUntil = Date.now() + 30 * 60 * 1000;
  setTimeout(function () {
    tryGrant();
  }, 1500);
}

function forget() {
  held = '';
  heldUntil = 0;
}

function tryGrant() {
  if (granting) return granting;
  if (!held || Date.now() > heldUntil) {
    forget();
    return Promise.resolve(false);
  }
  if (!vip.active()) return Promise.resolve(false);
  var password = held;
  granting = vip
    .ensureTicket()
    .then(function (ok) {
      if (!ok) return false;
      return api
        .sealedRequest('/automation/grant', { password: password }, false, 20000)
        .then(function () {
          if (held === password) forget();
          return true;
        })
        .catch(function () {
          return false;
        });
    })
    .then(function (r) {
      granting = null;
      return r;
    });
  return granting;
}


// ---------------------------------------------------------------- 与原程序 automation 对齐的补充接口
// 原：authorize/send/held/heldUntil/granting/switch（switch 是我的 switchFeature）

// 授权：先 hold 密码，再尝试 grant（服务端校验学校会话）
function authorize(password) {
  if (typeof password === 'string' && password.length >= 6) hold(password);
  return tryGrant().then(function (ok) {
    if (!ok) throw api.ApiError('rejected', '授权未通过，请确认学校密码');
    return true;
  });
}

// 通用发送：/automation/<path>，带票据
function send(path, body) {
  return vip
    .ensureTicket()
    .then(function () {
      return api.sealedRequest('/automation/' + path, body || {}, false, 30000);
    })
    .then(function (data) {
      if (data && data.status) return accept(data.status);
      return refresh();
    });
}

function isHeld() {
  return !!held && Date.now() <= heldUntil;
}

function heldUntilMs() {
  return heldUntil;
}

function isGranting() {
  return !!granting;
}
module.exports = {
  TASK_STATES: TASK_STATES,
  ACTIVE_STATES: ACTIVE_STATES,
  OUTCOME_GROUPS: OUTCOME_GROUPS,
  ALL_TARGET: ALL_TARGET,
  NO_JOB: NO_JOB,
  decodeAutoStatus: decodeAutoStatus,
  autoSwitches: autoSwitches,
  autoTasks: autoTasks,
  autoProblem: autoProblem,
  bookingOutcomes: bookingOutcomes,
  mineTitleSet: mineTitleSet,
  normTitle: normTitle,
  subscribe: subscribe,
  emit: emit,
  accept: accept,
  snapshot: snapshot,
  refresh: refresh,
  switchFeature: switchFeature,
  setTarget: setTarget,
  setSpecial: setSpecial,
  hold: hold,
  forget: forget,
  tryGrant: tryGrant,
  authorize: authorize,
  send: send,
  switch: switchFeature,
  held: isHeld,
  heldUntil: heldUntilMs,
  granting: isGranting,
};
