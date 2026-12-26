// 课表算法：照抄 E7774CF1 + DCF48F40
// weeks 是「显式整数数组」不是位图；occursIn 用二分，依赖升序

var CE = require('./contract.js');
var time = require('./time.js');
var TT = require('./timetable.js');

var NEXT_DAY_SEARCH_LIMIT = 14;
var PALETTE_SIZE = 6;

// "弘远楼D0332" → { building:"弘远楼", zone:"D", room:"D0332" }
function splitLocation(location) {
  var text = String(location || '').trim();
  var m = /^(.*?)([A-Za-z])(\d{3,4})$/.exec(text);
  if (m && m[1] !== undefined) {
    var zone = m[2].toUpperCase();
    return { building: m[1].trim() || text, zone: zone, room: zone + m[3] };
  }
  return { building: text, zone: null, room: text };
}

// "1-16(单)" / "1-16单" / "3-5,7" / "1-16" → 升序去重整数数组
function parseWeeks(text, totalWeeks) {
  CE.pre(CE.isInt(totalWeeks) && totalWeeks > 0, 'parseWeeks: totalWeeks');
  var cleaned = String(text || '')
    .replace(/\s+/g, '')
    .replace(/周/g, '')
    .replace(/[–—]/g, '-')
    .replace(/，/g, ',');
  var parts = cleaned.split(',');
  var set = {};
  for (var i = 0; i < parts.length; i++) {
    var seg = parts[i];
    if (!seg) continue;
    var m = /^(\d{1,2})(?:-(\d{1,2}))?(?:\((单|双)\)|(单|双))?$/.exec(seg);
    if (!m) return CE.err('无法识别的周次片段 "' + seg + '"');
    var start = Number(m[1]);
    var end = m[2] !== undefined ? Number(m[2]) : start;
    var parity = m[3] || m[4] || null;
    if (start < 1 || end > totalWeeks || start > end) {
      return CE.err('周次越界 "' + seg + '"（学期共 ' + totalWeeks + ' 周）');
    }
    for (var w = start; w <= end; w++) {
      if (parity === '单' && w % 2 === 0) continue;
      if (parity === '双' && w % 2 === 1) continue;
      set[w] = true;
    }
  }
  var weeks = Object.keys(set)
    .map(Number)
    .sort(function (a, b) {
      return a - b;
    });
  if (!weeks.length) return CE.err('周次为空 "' + text + '"');
  return CE.ok(weeks);
}

// 升序周次 → "1–8, 10–16 周"（隔周段按段首奇偶标注单/双）
function compactWeeks(weeks) {
  if (!weeks || !weeks.length) return '—';
  var out = [];
  var start = weeks[0];
  var end = weeks[0];
  var step = 0;

  function flush() {
    if (start === end) out.push(String(start));
    else if (step === 2) out.push(start + '–' + end + (start % 2 === 1 ? '单' : '双'));
    else out.push(start + '–' + end);
  }

  for (var i = 1; i < weeks.length; i++) {
    var v = weeks[i];
    var gap = v - end;
    if (step === 0 && (gap === 1 || gap === 2)) {
      step = gap;
      end = v;
    } else if (gap === step) {
      end = v;
    } else {
      flush();
      start = v;
      end = v;
      step = 0;
    }
  }
  flush();
  return out.join(', ') + ' 周';
}

// 服务端 sessions → 领域模型；全有或全无（任一非法整批报错）
function decodeSchedule(sessions, semester) {
  var errors = [];
  if (!Array.isArray(sessions)) return CE.err([{ path: 'sessions', message: '应为数组' }]);
  var out = [];
  var seen = {};

  sessions.forEach(function (raw, index) {
    var path = 'sessions[' + index + ']';
    if (!CE.isRecord(raw)) {
      errors.push({ path: path, message: '应为对象' });
      return;
    }
    var bad = function (field, message) {
      errors.push({ path: path + '.' + field, message: message });
    };
    if (!CE.isNonEmptyString(raw.id)) bad('id', '缺少 id');
    else if (seen[raw.id]) bad('id', 'id 重复：' + raw.id);
    else seen[raw.id] = true;

    if (!CE.isNonEmptyString(raw.course)) bad('course', '缺少课程名');
    if (!CE.isNonEmptyString(raw.location)) bad('location', '缺少上课地点');
    if (!time.isWeekday(raw.weekday)) bad('weekday', '星期应为 1–7，实际 ' + String(raw.weekday));
    if (!TT.isPeriod(raw.from)) bad('from', '起始节次应为 1–' + TT.MAX_PERIOD);
    if (!TT.isPeriod(raw.to)) bad('to', '结束节次应为 1–' + TT.MAX_PERIOD);
    if (TT.isPeriod(raw.from) && TT.isPeriod(raw.to) && raw.from > raw.to) bad('to', '结束节次早于起始节次');
    if (raw.teacher !== null && raw.teacher !== undefined && typeof raw.teacher !== 'string') bad('teacher', '应为字符串');

    var weeks = [];
    if (typeof raw.weeks === 'string') {
      var parsed = parseWeeks(raw.weeks, (semester && semester.totalWeeks) || 30);
      if (parsed.ok) weeks = parsed.value;
      else bad('weeks', parsed.error);
    } else {
      bad('weeks', '应为周次字符串，如 "1-16"');
    }

    if (errors.length && errors[errors.length - 1].path.indexOf(path + '.') === 0) return;

    var loc = splitLocation(raw.location);
    out.push({
      id: raw.id,
      course: String(raw.course).trim(),
      building: loc.building,
      zone: loc.zone,
      room: loc.room,
      weekday: raw.weekday,
      from: raw.from,
      to: raw.to,
      weeks: weeks,
      weeksText: compactWeeks(weeks),
      teacher: typeof raw.teacher === 'string' && raw.teacher.trim() ? raw.teacher.trim() : null
    });
  });

  return errors.length ? CE.err(errors) : CE.ok(out);
}

// 当前天数落在学期哪一周
function weekOf(semester, day) {
  var diff = day - semester.firstMonday;
  if (diff < 0) return { kind: 'before', daysUntilStart: -diff };
  var week = Math.floor(diff / 7) + 1;
  if (week > semester.totalWeeks) return { kind: 'after' };
  return { kind: 'in', week: week, weekday: time.weekdayOf(day) };
}

function dayOf(semester, week, weekday) {
  CE.pre(CE.isInt(week) && week >= 1 && week <= semester.totalWeeks, 'dayOf: week ' + week);
  return semester.firstMonday + (week - 1) * 7 + (weekday - 1);
}

function clampWeek(semester, day) {
  var w = weekOf(semester, day);
  if (w.kind === 'before') return 1;
  if (w.kind === 'after') return semester.totalWeeks;
  return w.week;
}

function occursIn(session, week) {
  var lo = 0;
  var hi = session.weeks.length - 1;
  while (lo <= hi) {
    var mid = (lo + hi) >> 1;
    var v = session.weeks[mid];
    if (v === week) return true;
    if (v < week) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

// 给课程追加 start/end/verified（分钟）
function timed(session, tt) {
  var span = TT.spanOf(tt, session.from, session.to);
  return Object.assign({}, session, { start: span.start, end: span.end, verified: span.verified });
}

function byStart(a, b) {
  return a.start - b.start || a.end - b.end || CE.compareCodePoint(a.id, b.id);
}

function classesOn(sessions, tt, week, weekday) {
  return sessions
    .filter(function (s) {
      return s.weekday === weekday && occursIn(s, week);
    })
    .map(function (s) {
      return timed(s, tt);
    })
    .sort(byStart);
}

function classesOnDay(sessions, tt, semester, day) {
  var w = weekOf(semester, day);
  return w.kind === 'in' ? classesOn(sessions, tt, w.week, w.weekday) : [];
}

// 冲突：同一天 + 节次区间相交（端点相接也算）+ 周次有交集
function findConflicts(sessions) {
  var out = [];
  for (var i = 0; i < sessions.length; i++) {
    for (var j = i + 1; j < sessions.length; j++) {
      var a = sessions[i];
      var b = sessions[j];
      if (a.weekday !== b.weekday) continue;
      if (a.to < b.from || b.to < a.from) continue;
      var shared = a.weeks.filter(function (w) {
        return occursIn(b, w);
      });
      if (shared.length) out.push({ a: a.id, b: b.id, weekday: a.weekday, weeks: shared });
    }
  }
  return out;
}

function findNextDay(sessions, tt, semester, fromDay) {
  for (var offset = 1; offset <= NEXT_DAY_SEARCH_LIMIT; offset++) {
    var day = fromDay + offset;
    var w = weekOf(semester, day);
    if (w.kind === 'after') break;
    if (w.kind !== 'in') continue;
    var list = classesOn(sessions, tt, w.week, w.weekday);
    if (list.length) return { day: day, dayOffset: offset, first: list[0], count: list.length };
  }
  return null;
}

// 课间 / 午休 / 晚饭 / 冲突 判定
function gapKind(endMinute, startMinute) {
  var d = startMinute - endMinute;
  if (d < 0) return 'overlap';
  if (d <= 30) return 'break';
  if (endMinute <= 750 && startMinute > 750) return 'lunch';
  if (endMinute <= 1100 && startMinute > 1100) return 'dinner';
  return 'free';
}

// 相邻两节课的移动类型
function moveKind(a, b) {
  if (a.building !== b.building) return 'cross-building';
  if (a.room === b.room) return 'stay';
  if (a.zone !== null && a.zone === b.zone) return 'same-zone';
  return 'cross-zone';
}

// 当天状态：in-class / upcoming / done / off
function nowState(sessions, tt, semester, day, minute) {
  CE.pre(CE.isInt(minute) && minute >= 0 && minute < 1440, 'nowState minute ' + minute);
  var w = weekOf(semester, day);
  if (w.kind === 'before') {
    var next = findNextDay(sessions, tt, semester, day);
    return next
      ? { kind: 'done', hadClasses: false, nextDay: next }
      : { kind: 'off', reason: 'before', daysUntilStart: w.daysUntilStart };
  }
  if (w.kind === 'after') return { kind: 'off', reason: 'after', daysUntilStart: 0 };

  var list = classesOn(sessions, tt, w.week, w.weekday);
  var idx = -1;
  for (var i = 0; i < list.length; i++) {
    if (list[i].start <= minute && minute < list[i].end) {
      idx = i;
      break;
    }
  }
  if (idx >= 0) {
    var cur = list[idx];
    var nxt = null;
    for (var k = idx + 1; k < list.length; k++) {
      if (list[k].start >= cur.end) {
        nxt = list[k];
        break;
      }
    }
    var remaining = list.filter(function (s) {
      return s.start >= cur.end;
    }).length;
    return {
      kind: 'in-class',
      cur: cur,
      next: nxt,
      elapsed: minute - cur.start,
      remain: cur.end - minute,
      progress: (minute - cur.start) / (cur.end - cur.start),
      remainingToday: remaining
    };
  }

  var upcomingIdx = -1;
  for (var u = 0; u < list.length; u++) {
    if (list[u].start > minute) {
      upcomingIdx = u;
      break;
    }
  }
  if (upcomingIdx >= 0) {
    var upcoming = list[upcomingIdx];
    var prev = null;
    for (var p = upcomingIdx - 1; p >= 0; p--) {
      if (list[p].end <= minute) {
        prev = list[p];
        break;
      }
    }
    return {
      kind: 'upcoming',
      next: upcoming,
      minutesUntil: upcoming.start - minute,
      prev: prev,
      firstOfDay: upcomingIdx === 0,
      remainingToday: list.length - upcomingIdx
    };
  }

  return {
    kind: 'done',
    hadClasses: list.length > 0,
    nextDay: findNextDay(sessions, tt, semester, day)
  };
}

// 某门课本学期还剩几次
function remainingOccurrences(sessions, semester, course, nowDay, nowMinute, tt) {
  return sessions
    .filter(function (s) {
      return s.course === course;
    })
    .reduce(function (sum, s) {
      return (
        sum +
        s.weeks.filter(function (week) {
          var day = dayOf(semester, week, s.weekday);
          if (day > nowDay) return true;
          if (day < nowDay) return false;
          return TT.spanOf(tt, s.from, s.to).end > nowMinute;
        }).length
      );
    }, 0);
}

// 稳定配色：课程名去重排序后取模，返回 Map（与原程序一致）
function assignColors(sessions) {
  var names = [];
  sessions.forEach(function (s) {
    if (names.indexOf(s.course) < 0) names.push(s.course);
  });
  names.sort(CE.compareCodePoint);
  var map = new Map();
  names.forEach(function (name, i) {
    map.set(name, i % PALETTE_SIZE);
  });
  return map;
}

// 周进度环几何
// 周视图环：07:00–22:00 映射到 0–316 度
var RING_START_MIN = 480;
var RING_END_MIN = 1320;
var RING_SWEEP = 270;
var RING_CAP_DEG = 360;

var RING_MIN = 260;
var RING_MAX = 440;
function ringDeg(minute) {
  var m = CE.clamp(minute, RING_START_MIN, RING_END_MIN) - RING_START_MIN;
  return (m / (RING_END_MIN - RING_START_MIN)) * RING_SWEEP;
}

function ringSizeFor(px) {
  if (!CE.isFiniteNumber(px) || px < RING_MIN) return { size: 0, stroke: 0 };
  var size = Math.min(RING_MAX, Math.floor(px));
  return { size: size, stroke: Math.round(0.03 * size) };
}

module.exports = {
  RING_CAP_DEG: RING_CAP_DEG,
  RING_SWEEP: RING_SWEEP,
  RING_END_MIN: RING_END_MIN,
  RING_START_MIN: RING_START_MIN,
  NEXT_DAY_SEARCH_LIMIT: NEXT_DAY_SEARCH_LIMIT,
  PALETTE_SIZE: PALETTE_SIZE,
  splitLocation: splitLocation,
  parseWeeks: parseWeeks,
  compactWeeks: compactWeeks,
  decodeSchedule: decodeSchedule,
  weekOf: weekOf,
  dayOf: dayOf,
  clampWeek: clampWeek,
  occursIn: occursIn,
  timed: timed,
  classesOn: classesOn,
  classesOnDay: classesOnDay,
  findConflicts: findConflicts,
  findNextDay: findNextDay,
  gapKind: gapKind,
  moveKind: moveKind,
  nowState: nowState,
  remainingOccurrences: remainingOccurrences,
  assignColors: assignColors,
  ringDeg: ringDeg,
  ringSizeFor: ringSizeFor
};
