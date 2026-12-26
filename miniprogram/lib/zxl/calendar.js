// 校历：GET /calendar → [{day,type:'off'|'swap',follows,note}]；按周次应用调休
var CE = require('./contract.js');
var schedule = require('./schedule.js');
var time = require('./time.js');
var api = require('./api.js');

var KEY = 'zxl-calendar:v1';
var memo = null;
var listeners = [];

function dayOf(str) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str || '');
  if (!m) return null;
  var r = time.epochDayFromYMD(Number(m[1]), Number(m[2]), Number(m[3]));
  return r && r.ok ? r.value : null;
}

function decodeCalendar(raw) {
  var arr = CE.isRecord(raw) && Array.isArray(raw.days) ? raw.days : Array.isArray(raw) ? raw : [];
  var seen = {};
  var out = [];
  arr.slice(0, 200).forEach(function (s) {
    if (!CE.isRecord(s)) return;
    var d = dayOf(s.date);
    var type = s.type === 'off' || s.type === 'swap' ? s.type : null;
    if (d === null || !type || seen[d]) return;
    var follows = type === 'swap' ? dayOf(s.follows) : null;
    if (type === 'swap' && follows === null) return;
    seen[d] = 1;
    out.push({ day: d, type: type, follows: follows, note: typeof s.note === 'string' ? s.note.trim().slice(0, 40) : '', date: s.date });
  });
  return out;
}

function loadCache() {
  if (memo) return memo;
  try {
    var c = wx.getStorageSync(KEY);
    if (c && typeof c.at === 'number') memo = { at: c.at, days: decodeCalendar(c.raw) };
  } catch (e) {}
  return memo;
}

function calendar() {
  var c = loadCache();
  return c ? c.days : [];
}

function refreshCalendar(force) {
  var c = loadCache();
  if (!force && c && Date.now() - c.at < 30 * 60 * 1000) return Promise.resolve(c.days);
  return api.request('/calendar', 'GET', undefined, true, 8000).then(function (raw) {
    var days = decodeCalendar(raw);
    var changed = JSON.stringify(days) !== JSON.stringify(c ? c.days : []);
    memo = { at: Date.now(), days: days };
    try { wx.setStorageSync(KEY, { at: memo.at, raw: raw }); } catch (e) {}
    if (changed) listeners.forEach(function (fn) { try { fn(days); } catch (e) {} });
    return days;
  }).catch(function () { return c ? c.days : []; });
}

function onCalendarChange(fn) {
  if (typeof fn === 'function') listeners.push(fn);
  return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
}

// 应用调休：停课日移除当天课程；调休日把 follows 那天的课搬到当天
function applyCalendar(sessions, firstMonday, days) {
  var sem = { firstMonday: firstMonday, totalWeeks: 60 };
  var list = sessions || [];
  (days || []).forEach(function (t) {
    var u = schedule.weekOf(sem, t.day);
    if (u.kind !== 'in') return;
    list = list.map(function (s) {
      if (s.weekday === u.weekday && schedule.occursIn(s, u.week)) {
        return Object.assign({}, s, { weeks: s.weeks.filter(function (w) { return w !== u.week; }) });
      }
      return s;
    }).filter(function (s) { return s.weeks.length > 0; });
    if (t.type !== 'swap' || t.follows === null) return;
    var i = schedule.weekOf(sem, t.follows);
    if (i.kind !== 'in') return;
    sessions.forEach(function (p) {
      if (p.weekday === i.weekday && schedule.occursIn(p, i.week)) {
        list.push(Object.assign({}, p, {
          id: p.id + '@' + t.day,
          weekday: u.weekday,
          weeks: [u.week],
          weeksText: '第' + u.week + '周（调休）',
        }));
      }
    });
  });
  return list;
}

function calendarNote(days, day) {
  var hit = (days || []).find(function (d) { return d.day === day; });
  if (!hit) return '';
  return hit.note || (hit.type === 'off' ? '今天停课' : '今天调休补课');
}

module.exports = {
  decodeCalendar: decodeCalendar,
  calendar: calendar,
  refreshCalendar: refreshCalendar,
  onCalendarChange: onCalendarChange,
  applyCalendar: applyCalendar,
  calendarNote: calendarNote,
};
