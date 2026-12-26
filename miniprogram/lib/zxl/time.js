// 时间工具：照抄 B9379D41 + 384E3BB4（语义以原程序为准：hm 是解析，fmtHM 是格式化）
// 全局固定 UTC+8；日期用 epoch day，时刻用 minute of day

var CE = require('./contract.js');

var DAY_MS = 86400000;
var MINUTE_MS = 60000;
var TZ_OFFSET_MS = 28800000; // UTC+8

var WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
var WEEKDAY_CN = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
var WEEKDAY_SHORT = ['', '一', '二', '三', '四', '五', '六', '日'];

var simulatedOffset = 0;
var simulated = false;

function now() {
  return Date.now() + (simulated ? simulatedOffset : 0);
}

function setSimulatedTime(ms) {
  if (ms === null || ms === undefined) {
    simulated = false;
    simulatedOffset = 0;
    return;
  }
  simulated = true;
  simulatedOffset = ms - Date.now();
}

function isSimulated() {
  return simulated;
}

function wait(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

function isWeekday(d) {
  return CE.isInt(d) && d >= 1 && d <= 7;
}

function weekdayOf(day) {
  CE.pre(CE.isInt(day), 'weekdayOf: ' + day);
  return (((day + 3) % 7) + 7) % 7 + 1;
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

// "HH:mm" → Result(minutes)
function parseHM(text) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!m) return CE.err('时间格式错误："' + text + '"');
  var h = Number(m[1]);
  var mi = Number(m[2]);
  if (h > 23 || mi > 59) return CE.err('时间越界："' + text + '"');
  return CE.ok(h * 60 + mi);
}

// 解析版：失败抛契约错误
function hm(text) {
  var r = parseHM(text);
  if (!r.ok) throw CE.ContractViolation('pre', r.error);
  return r.value;
}

// 分钟 → "HH:mm"
function fmtHM(minute) {
  CE.pre(CE.isInt(minute) && minute >= 0 && minute < 1440, 'fmtHM: ' + minute);
  return pad2(Math.floor(minute / 60)) + ':' + pad2(minute % 60);
}

function fmtDuration(minutes) {
  CE.pre(CE.isInt(minutes) && minutes >= 0, 'fmtDuration: ' + minutes);
  if (minutes < 60) return minutes + ' 分钟';
  var h = Math.floor(minutes / 60);
  var m = minutes % 60;
  return m === 0 ? h + ' 小时' : h + ' 小时 ' + m + ' 分';
}

// 毫秒 → {day, minute, second, weekday}
function wallClock(ms) {
  var shifted = ms + TZ_OFFSET_MS;
  var day = Math.floor(shifted / DAY_MS);
  var rest = shifted - day * DAY_MS;
  var minute = Math.floor(rest / MINUTE_MS);
  var second = Math.floor((rest - minute * MINUTE_MS) / 1000);
  return { day: day, minute: minute, second: second, weekday: weekdayOf(day) };
}

function msOf(day, minute) {
  return day * DAY_MS + (minute || 0) * MINUTE_MS - TZ_OFFSET_MS;
}

function ymdOf(day) {
  var d = new Date(day * DAY_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

function ymd(day) {
  var o = ymdOf(day);
  return o.y + '-' + pad2(o.m) + '-' + pad2(o.d);
}

// Result(epochDay)，带回读校验防止 2026-02-31 被规范化
function epochDayFromYMD(y, m, d) {
  if (!(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) {
    return CE.err('无效日期 ' + y + '-' + m + '-' + d);
  }
  var day = Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
  var back = ymdOf(day);
  if (back.y !== y || back.m !== m || back.d !== d) {
    return CE.err('无效日期 ' + y + '-' + m + '-' + d);
  }
  return CE.ok(day);
}

function fmtMonthDay(day) {
  var o = ymdOf(day);
  return o.m + '月' + o.d + '日';
}

function fmtDot(day) {
  var o = ymdOf(day);
  return o.m + '.' + o.d;
}

function relativeDayLabel(day, today) {
  var diff = day - today;
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === -1) return '昨天';
  if (diff > 2 && diff < 7) return WEEKDAY_CN[weekdayOf(day)];
  return fmtMonthDay(day);
}

module.exports = {
  DAY_MS: DAY_MS,
  MINUTE_MS: MINUTE_MS,
  TZ_OFFSET_MS: TZ_OFFSET_MS,
  WEEKDAYS: WEEKDAYS,
  WEEKDAY_CN: WEEKDAY_CN,
  WEEKDAY_SHORT: WEEKDAY_SHORT,
  now: now,
  setSimulatedTime: setSimulatedTime,
  isSimulated: isSimulated,
  wait: wait,
  isWeekday: isWeekday,
  weekdayOf: weekdayOf,
  pad2: pad2,
  parseHM: parseHM,
  hm: hm,
  fmtHM: fmtHM,
  fmtDuration: fmtDuration,
  wallClock: wallClock,
  msOf: msOf,
  ymd: ymd,
  ymdOf: ymdOf,
  epochDayFromYMD: epochDayFromYMD,
  fmtMonthDay: fmtMonthDay,
  fmtDot: fmtDot,
  relativeDayLabel: relativeDayLabel
};
