// 节次时间表：照抄 DAE8F880
// 两校区差异只在前 8 节；11/12 节 verified=false（UI 要显示「约」）

var CE = require('./contract.js');

var MAX_PERIOD = 12;

var CAMPUS_LABEL = { huaxi: '花溪校区', liangjiang: '两江校区' };

function buildSlots(campus, label, rows) {
  return {
    campus: campus,
    label: label,
    slots: rows.map(function (row, i) {
      return { period: i + 1, start: row[0], end: row[1], verified: row[2] };
    })
  };
}

var TIMETABLES = CE.deepFreeze({
  huaxi: buildSlots('huaxi', '花溪校区', [
    [500, 545, true],
    [555, 600, true],
    [620, 665, true],
    [675, 720, true],
    [840, 885, true],
    [895, 940, true],
    [960, 1005, true],
    [1015, 1060, true],
    [1140, 1185, true],
    [1190, 1235, true],
    [1240, 1285, false],
    [1290, 1335, false]
  ]),
  liangjiang: buildSlots('liangjiang', '两江校区', [
    [510, 555, true],
    [565, 610, true],
    [630, 675, true],
    [685, 730, true],
    [860, 905, true],
    [915, 960, true],
    [980, 1025, true],
    [1035, 1080, true],
    [1140, 1185, true],
    [1190, 1235, true],
    [1240, 1285, false],
    [1290, 1335, false]
  ])
});

function isPeriod(p) {
  return CE.isInt(p) && p >= 1 && p <= MAX_PERIOD;
}

function asPeriod(p) {
  CE.pre(isPeriod(p), 'period out of range: ' + p);
  return p;
}

function timetableOf(campus) {
  return TIMETABLES[campus] || TIMETABLES.huaxi;
}

function slotOf(tt, period) {
  var slot = tt.slots[period - 1];
  CE.invariant(slot && slot.period === period, 'slotOf: period ' + period);
  return slot;
}

// 起止节次 → 绝对时间区间 + 是否全部节次可信
function spanOf(tt, from, to) {
  CE.pre(from <= to, 'spanOf: from > to');
  var start = slotOf(tt, from).start;
  var end = slotOf(tt, to).end;
  var verified = true;
  for (var p = from; p <= to; p++) verified = verified && slotOf(tt, p).verified;
  return { start: start, end: end, verified: verified };
}

// 当前分钟落在哪一节
function periodAt(tt, minute) {
  var after = null;
  for (var i = 0; i < tt.slots.length; i++) {
    var s = tt.slots[i];
    if (minute >= s.start && minute < s.end) {
      return { kind: 'in', period: s.period, fraction: (minute - s.start) / (s.end - s.start) };
    }
    if (minute >= s.end) after = s.period;
    if (minute < s.start) return { kind: 'between', after: after, before: s.period };
  }
  return { kind: 'between', after: after, before: null };
}

function validateTimetable(tt) {
  var errors = [];
  if (!tt || !Array.isArray(tt.slots) || tt.slots.length !== MAX_PERIOD) {
    errors.push('T1: 节次数量 ' + tt.slots.length + ' ≠ ' + MAX_PERIOD);
    return CE.err(errors);
  }
  tt.slots.forEach(function (slot, i) {
    if (slot.period !== i + 1) errors.push('T1: 第 ' + i + ' 项 period 未对齐');
    if (!(slot.start < slot.end)) errors.push('T2: 第 ' + slot.period + ' 节 start >= end');
    var next = tt.slots[i + 1];
    if (next && slot.end > next.start) errors.push('T3: 第 ' + slot.period + ' 节与下一节重叠');
  });
  return errors.length ? CE.err(errors) : CE.ok(tt);
}

module.exports = {
  MAX_PERIOD: MAX_PERIOD,
  CAMPUS_LABEL: CAMPUS_LABEL,
  TIMETABLES: TIMETABLES,
  isPeriod: isPeriod,
  asPeriod: asPeriod,
  timetableOf: timetableOf,
  slotOf: slotOf,
  spanOf: spanOf,
  periodAt: periodAt,
  validateTimetable: validateTimetable
};
