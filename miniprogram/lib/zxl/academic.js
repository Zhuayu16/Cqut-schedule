// 教务域：成绩/绩点、学业、考试
// 全部按原程序语义：5A3E7A15（加权/等级）、B392BB72（/academic 解码）、C7E8DC65（考试）

var CE = require('./contract.js');
var time = require('./time.js');

var EXAM_LEAD_DAYS = 15;
var EXAM_NUDGE_DAYS = [15, 7, 3, 1, 0];
var DEFAULT_EXAM_MS = 7200000; // 无结束时间按 2 小时

// 加权平均：Σ(学分×成绩)/Σ学分，两位小数；非法输入抛契约错误
function weightedAverage(rows) {
  var sum = 0;
  var credits = 0;
  rows.forEach(function (row) {
    CE.pre(CE.isFiniteNumber(row.credit) && row.credit > 0, 'credit > 0: ' + row.course);
    CE.pre(CE.isFiniteNumber(row.score) && row.score >= 0 && row.score <= 100, 'score 0..100: ' + row.course);
    sum += row.credit * row.score;
    credits += row.credit;
  });
  return credits === 0 ? null : Math.round((sum / credits) * 100) / 100;
}

function scoreLevel(score) {
  if (score >= 90) return 'excellent';
  if (score >= 75) return 'good';
  if (score >= 60) return 'pass';
  return 'fail';
}

function cut(v, max) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

// /grades（二课「课程成绩」）与兜底：课程/学分/成绩
function decodeGrades(data) {
  var list = Array.isArray(data) ? data : data && Array.isArray(data.rows) ? data.rows : [];
  var rows = [];
  list.forEach(function (raw) {
    if (!CE.isRecord(raw)) return;
    var course = raw.course || raw.name;
    if (!CE.isNonEmptyString(String(course || ''))) return;
    var score = Number(raw.score);
    rows.push({
      course: cut(String(course), 60),
      credit: CE.isFiniteNumber(Number(raw.credit)) ? Number(raw.credit) : 0,
      score: CE.isFiniteNumber(score) ? score : null,
      level: CE.isFiniteNumber(score) ? scoreLevel(score) : 'unknown',
      status: cut(String(raw.status || ''), 20),
      term: cut(String(raw.term || raw.semester || ''), 30)
    });
  });
  var scored = rows.filter(function (r) {
    return CE.isFiniteNumber(r.score) && r.credit > 0;
  });
  var gpa = null;
  try {
    gpa = weightedAverage(scored);
  } catch (e) {
    gpa = null;
  }
  return { rows: rows, gpa: gpa, total: rows.length };
}

// /academic 的真实契约（照抄 decodeAcademic）：
// { gpa, plannedCourses, passedCourses, failedCourses, untakenCourses, studyingCourses,
//   categories:[{ name, required, earned, passed, courses:[{name,status,credit,score(str),gpa,term,nature}] }] }
function decodeAcademic(raw) {
  if (!CE.isRecord(raw) || !Array.isArray(raw.categories)) return null;
  var num = function (v) {
    return CE.isFiniteNumber(Number(v)) ? Number(v) : null;
  };
  var categories = raw.categories
    .slice(0, 40)
    .filter(CE.isRecord)
    .filter(function (c) {
      return !!cut(c.name, 40);
    })
    .map(function (c) {
      return {
        name: cut(c.name, 40),
        required: num(c.required),
        earned: num(c.earned),
        passed: typeof c.passed === 'boolean' ? c.passed : null,
        courses: Array.isArray(c.courses)
          ? c.courses
              .slice(0, 300)
              .filter(CE.isRecord)
              .map(function (e) {
                return {
                  name: cut(e.name, 60),
                  status: cut(e.status, 6),
                  credit: num(e.credit),
                  score: cut(e.score, 12),
                  gpa: num(e.gpa),
                  term: cut(e.term, 20),
                  nature: cut(e.nature, 20)
                };
              })
              .filter(function (e) {
                return e.name;
              })
          : []
      };
    });
  return {
    gpa: num(raw.gpa),
    planned: num(raw.plannedCourses),
    passedCount: num(raw.passedCourses),
    failed: num(raw.failedCourses),
    untaken: num(raw.untakenCourses),
    studying: num(raw.studyingCourses),
    categories: categories
  };
}

// 摊平成「成绩列表 + 学分模块条」
function academicRows(decoded) {
  if (!decoded) return { rows: [], credits: [] };
  var rows = [];
  var credits = [];
  decoded.categories.forEach(function (c) {
    if (c.required && c.required > 0) {
      credits.push({
        label: c.name,
        earned: c.earned || 0,
        required: c.required,
        percent: Math.min(100, Math.round(((c.earned || 0) / c.required) * 100)),
        done: c.passed === true || (c.earned || 0) >= c.required
      });
    }
    c.courses.forEach(function (e) {
      rows.push({
        course: e.name,
        credit: e.credit || 0,
        score: e.score || '',
        gpa: e.gpa,
        term: e.term,
        nature: e.nature,
        status: e.status,
        level: e.status === '未过' ? 'fail' : e.score === '' ? 'unknown' : 'ok'
      });
    });
  });
  return { rows: rows, credits: credits };
}

// ---------------------------------------------------------------- 考试（C7E8DC65）

// 单条裁剪：date/start/end 只接受严格格式，非法则置 null（条目保留）
function decodeExams(raw) {
  if (!CE.isRecord(raw) || !Array.isArray(raw.exams)) return null;
  var exams = [];
  raw.exams.slice(0, 200).forEach(function (item) {
    if (!CE.isRecord(item)) return;
    var course = cut(item.course, 60);
    if (!course) return;
    exams.push({
      course: course,
      date: typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : null,
      start: typeof item.start === 'string' && /^\d{2}:\d{2}$/.test(item.start) ? item.start : null,
      end: typeof item.end === 'string' && /^\d{2}:\d{2}$/.test(item.end) ? item.end : null,
      campus: cut(item.campus, 20),
      building: cut(item.building, 30),
      room: cut(item.room, 30),
      timeText: cut(item.timeText, 40)
    });
  });
  return {
    exams: exams,
    fetchedAt: CE.isFiniteNumber(raw.fetchedAt) ? raw.fetchedAt : 0
  };
}

// date → epoch day（非法为 null）
function examDay(exam) {
  if (!exam || !exam.date) return null;
  var parts = String(exam.date).split('-').map(Number);
  var r = time.epochDayFromYMD(parts[0], parts[1], parts[2]);
  return r.ok ? r.value : null;
}

function minutesOf(text) {
  if (!text) return null;
  var r = time.parseHM(text);
  return r.ok ? r.value : null;
}

function examStartMs(exam) {
  var day = examDay(exam);
  if (day === null) return null;
  var m = minutesOf(exam.start);
  return time.msOf(day, m === null ? 0 : m);
}

function examEndMs(exam) {
  var day = examDay(exam);
  if (day === null) return null;
  var end = minutesOf(exam.end);
  if (end !== null) return time.msOf(day, end);
  var start = minutesOf(exam.start);
  return time.msOf(day, start === null ? 0 : start) + DEFAULT_EXAM_MS;
}

function examPlace(exam) {
  var head = [exam.campus, exam.building].filter(Boolean).join(' ');
  return exam.room ? (head + ' ' + exam.room).trim() : head + (head ? ' · ' : '') + '考场待公布';
}

// 视图：key/course/start/end/when/place/left/days/soon/past/aria
function examVM(exam, nowMs) {
  var day = examDay(exam);
  var today = time.wallClock(nowMs).day;
  var startMs = examStartMs(exam);
  var endMs = examEndMs(exam);
  var range = exam.start ? String(exam.start) + (exam.end ? '–' + exam.end : '') : '';
  var when =
    day !== null
      ? time.fmtMonthDay(day) + ' ' + (time.WEEKDAY_CN[time.weekdayOf(day)] || '') + (range ? ' ' + range : '')
      : exam.timeText || '时间待定';
  var days = day !== null ? day - today : -1;
  var past = endMs !== null && endMs <= nowMs;
  var left;
  if (day === null) left = '时间待定';
  else if (past) left = '已结束';
  else if (startMs !== null && startMs <= nowMs) left = '进行中';
  else if (days === 0) left = '今天' + (exam.start ? ' ' + exam.start : '');
  else if (days === 1) left = '明天';
  else left = '还有 ' + days + ' 天';
  var place = examPlace(exam);
  return {
    key: (exam.date === null || exam.date === undefined ? 'x' : exam.date) + '-' + (exam.start === null || exam.start === undefined ? '' : exam.start) + '-' + exam.course,
    course: exam.course,
    start: exam.start || '',
    end: exam.end || '',
    when: when,
    place: place,
    left: left,
    days: days,
    soon: !past && day !== null && days <= EXAM_LEAD_DAYS,
    past: past,
    aria: exam.course + '考试，' + when + '，' + place + '，' + left
  };
}

// 排序：未来 → 日期未知 → 已结束（分别正序/倒序）
function examsVM(list, nowMs) {
  var bucket = function (vm) {
    return vm.past ? 2 : vm.days < 0 ? 1 : 0;
  };
  return list
    .map(function (exam) {
      var startMs = examStartMs(exam);
      return { v: examVM(exam, nowMs), t: startMs === null ? Number.MAX_SAFE_INTEGER : startMs };
    })
    .sort(function (a, b) {
      var ba = bucket(a.v);
      var bb = bucket(b.v);
      return ba - bb || (ba === 2 ? b.t - a.t : a.t - b.t);
    })
    .map(function (x) {
      return x.v;
    });
}

// 横幅：最近一场即将到来的考试
function examBanner(list, nowMs) {
  var soon = examsVM(list, nowMs).filter(function (v) {
    return v.soon;
  });
  var next = soon[0];
  if (!next) return null;
  return { next: next, count: soon.length, nudge: EXAM_NUDGE_DAYS.indexOf(next.days) >= 0 };
}

module.exports = {
  EXAM_LEAD_DAYS: EXAM_LEAD_DAYS,
  EXAM_NUDGE_DAYS: EXAM_NUDGE_DAYS,
  weightedAverage: weightedAverage,
  scoreLevel: scoreLevel,
  decodeGrades: decodeGrades,
  decodeAcademic: decodeAcademic,
  academicRows: academicRows,
  decodeExams: decodeExams,
  examDay: examDay,
  examStartMs: examStartMs,
  examEndMs: examEndMs,
  examVM: examVM,
  examsVM: examsVM,
  examBanner: examBanner
};
