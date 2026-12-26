// 任务事件流：照抄 66BB4E25（常量与 decodeEvents / statsOf）
// 事件是「本服务替用户做了什么」的审计流，kind 15 种、source 3 种

var CE = require('./contract.js');
var time = require('./time.js');

var KIND_META = {
  'task-start': { label: '任务开始', tone: 'info', icon: 'zap' },
  watch: { label: '活动监测', tone: 'info', icon: 'eye' },
  remind: { label: '活动提醒', tone: 'accent', icon: 'bell' },
  'await-captcha': { label: '等待验证码', tone: 'pending', icon: 'shield' },
  'signup-ok': { label: '报名成功', tone: 'ok', icon: 'check-circle' },
  'signup-fail': { label: '报名失败', tone: 'fail', icon: 'x' },
  'signup-pending': { label: '报名待确认', tone: 'pending', icon: 'clock' },
  'signup-manual': { label: '手动报名', tone: 'accent', icon: 'edit' },
  'signup-handoff': { label: '转官方页面', tone: 'pending', icon: 'share' },
  'checkin-ok': { label: '签到成功', tone: 'ok', icon: 'pin' },
  'checkin-fail': { label: '签到失败', tone: 'fail', icon: 'alert' },
  'summary-ok': { label: '总结已提交', tone: 'ok', icon: 'file-text' },
  'summary-fail': { label: '总结提交失败', tone: 'fail', icon: 'alert' },
  'task-paused': { label: '任务暂停', tone: 'pending', icon: 'clock' },
  'task-stopped': { label: '任务停止', tone: 'info', icon: 'ban' }
};

var SOURCE_LABEL = { school: '学校返回', user: '本人操作', system: '本服务' };

var TASK_STATES = ['waiting', 'watching', 'preparing', 'submitting', 'uncertain', 'success', 'pending-review', 'pending-draw', 'full', 'closed', 'verification', 'error', 'stopped', 'special'];
var ACTIVE_STATES = ['waiting', 'watching', 'preparing', 'submitting', 'uncertain', 'verification'];
var SCHOOL_CONFIRMED = ['signup-ok', 'checkin-ok', 'summary-ok'];

var EMPTY_STATS = { tasksRun: 0, watched: 0, signupOk: 0, summaryOk: 0, checkinOk: 0, running: 0, waiting: 0, lastAtMs: 0, todayCount: 0, totalCount: 0 };

function cut(v, n) {
  return typeof v === 'string' ? v.trim().slice(0, n) : '';
}

// 单条事件：kind/status/source 必须在白名单内，否则丢弃
function decodeEvents(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  raw.slice(0, 300).forEach(function (e) {
    if (!CE.isRecord(e)) return;
    var kind = cut(e.kind, 24);
    var status = cut(e.status, 12);
    var source = cut(e.source, 12);
    var eid = cut(e.eid, 80);
    var atMs = CE.isFiniteNumber(Number(e.atMs)) && Number(e.atMs) >= 0 ? Math.floor(Number(e.atMs)) : 0;
    if (!eid || !atMs) return;
    if (!KIND_META[kind]) return;
    if (['ok', 'fail', 'pending', 'info'].indexOf(status) < 0) return;
    if (!SOURCE_LABEL[source]) return;
    out.push({
      id: cut(e.id, 32) || eid,
      eid: eid,
      taskId: cut(e.taskId, 64),
      activityId: cut(e.activityId, 32),
      title: cut(e.title, 80),
      kind: kind,
      status: status,
      source: source,
      detail: cut(e.detail, 300),
      atMs: atMs
    });
  });
  return sortEvents(out);
}

// 倒序：时间 → eid
function sortEvents(list) {
  return list.slice().sort(function (a, b) {
    return b.atMs - a.atMs || CE.compareCodePoint(b.eid, a.eid) > 0 ? 1 : a.eid < b.eid ? 1 : -1;
  });
}

var dayStartMs = function (nowMs) {
  return Math.floor((nowMs + time.TZ_OFFSET_MS) / time.DAY_MS) * time.DAY_MS - time.TZ_OFFSET_MS;
};

/**
 * 统计口径（照抄）：
 *  - signupOk/summaryOk/checkinOk 只算「今天 + source=school + status=ok」
 *  - running/waiting 来自任务态
 *  - lastAtMs 取全量，todayCount/totalCount 是事件条数
 */
function statsOf(events, tasks, nowMs) {
  var list = Array.isArray(events) ? events : [];
  var jobs = Array.isArray(tasks) ? tasks : [];
  var start = dayStartMs(CE.isFiniteNumber(nowMs) ? nowMs : Date.now());
  var today = list.filter(function (e) {
    return e.atMs >= start;
  });
  var countOk = function (kind) {
    return today.filter(function (e) {
      return e.kind === kind && e.status === 'ok' && e.source === 'school';
    }).length;
  };
  var distinct = function (rows, key) {
    var seen = {};
    var n = 0;
    rows.forEach(function (r) {
      var v = r[key];
      if (v && !seen[v]) {
        seen[v] = 1;
        n += 1;
      }
    });
    return n;
  };
  var lastAtMs = list.reduce(function (m, e) {
    return e.atMs > m ? e.atMs : m;
  }, 0);
  return {
    tasksRun: distinct(today, 'taskId'),
    watched: distinct(
      today.filter(function (e) {
        return e.kind === 'watch' || e.kind === 'remind' || e.kind === 'task-start';
      }),
      'activityId'
    ),
    signupOk: countOk('signup-ok'),
    summaryOk: countOk('summary-ok'),
    checkinOk: countOk('checkin-ok'),
    running: jobs.filter(function (t) {
      return ACTIVE_STATES.indexOf(t.state) >= 0;
    }).length,
    waiting: jobs.filter(function (t) {
      return t.state === 'verification';
    }).length,
    lastAtMs: lastAtMs,
    todayCount: today.length,
    totalCount: list.length
  };
}

var FILTER_CHIPS = [
  { key: 'all', label: '全部' },
  { key: 'signup', label: '报名' },
  { key: 'checkin', label: '签到' },
  { key: 'summary', label: '总结' },
  { key: 'task', label: '任务' },
  { key: 'fail', label: '失败' }
];

var FILTER_KINDS = {
  signup: ['signup-ok', 'signup-fail', 'signup-pending', 'signup-manual', 'signup-handoff', 'await-captcha'],
  checkin: ['checkin-ok', 'checkin-fail'],
  summary: ['summary-ok', 'summary-fail'],
  task: ['task-start', 'watch', 'remind', 'task-paused', 'task-stopped']
};

function matchFilter(event, key) {
  if (key === 'all') return true;
  if (key === 'ok' || key === 'fail' || key === 'pending') return event.status === key;
  return (FILTER_KINDS[key] || []).indexOf(event.kind) >= 0;
}

function filterEvents(list, key) {
  return (list || []).filter(function (e) {
    return matchFilter(e, key);
  });
}


function fmtSince(ms, nowMs) {
  var at = Number(ms) || 0;
  if (!at) return '暂无记录';
  var now = Number(nowMs) || Date.now();
  var diff = now - at;
  if (diff < 0) return '刚刚';
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
  // 超过 1 小时：只有同一天才继续用「小时」，跨天直接给日期
  if (time.wallClock(at).day !== time.wallClock(now).day) return time.fmtMonthDay(time.wallClock(at).day);
  return Math.floor(diff / 3600000) + ' 小时前';
}

// HH:mm:ss（照抄 fmtClock）
function fmtClock(ms) {
  var at = Number(ms) || 0;
  var local = at + time.TZ_OFFSET_MS;
  var day = Math.floor(local / time.DAY_MS);
  var rest = local - day * time.DAY_MS;
  var h = Math.floor(rest / 3600000);
  var m = Math.floor((rest % 3600000) / 60000);
  var sec = Math.floor((rest % 60000) / 1000);
  var pad = function (n) { return n < 10 ? '0' + n : String(n); };
  return pad(h) + ':' + pad(m) + ':' + pad(sec);
}
module.exports = {
  KIND_META: KIND_META,
  SOURCE_LABEL: SOURCE_LABEL,
  TASK_STATES: TASK_STATES,
  ACTIVE_STATES: ACTIVE_STATES,
  SCHOOL_CONFIRMED: SCHOOL_CONFIRMED,
  EMPTY_STATS: EMPTY_STATS,
  FILTER_CHIPS: FILTER_CHIPS,
  FILTER_KINDS: FILTER_KINDS,
  decodeEvents: decodeEvents,
  fmtSince: fmtSince,
  fmtClock: fmtClock,
  sortEvents: sortEvents,
  statsOf: statsOf,
  matchFilter: matchFilter,
  filterEvents: filterEvents,
  dayStartMs: dayStartMs
};
