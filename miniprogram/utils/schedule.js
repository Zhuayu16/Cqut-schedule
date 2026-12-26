/**
 * 学期 / 周次 / 作息时间计算。
 * 两校区时间依据项目收到的校方作息表录入；学校调整作息后需同步更新。
 */

// 两江、花溪校区作息不同。每小节的开始/结束时间(24h),index = 节次-1。
const CAMPUS_PERIODS = {
  liangjiang: [
  { start: "08:30", end: "09:15" },
  { start: "09:25", end: "10:10" },
  { start: "10:30", end: "11:15" },
  { start: "11:25", end: "12:10" },
  { start: "14:20", end: "15:05" },
  { start: "15:15", end: "16:00" },
  { start: "16:20", end: "17:05" },
  { start: "17:15", end: "18:00" },
  { start: "19:00", end: "19:45" },
  { start: "19:50", end: "20:35" },
  ],
  huaxi: [
    { start: "08:20", end: "09:05" },
    { start: "09:15", end: "10:00" },
    { start: "10:20", end: "11:05" },
    { start: "11:15", end: "12:00" },
    { start: "14:00", end: "14:45" },
    { start: "14:55", end: "15:40" },
    { start: "16:00", end: "16:45" },
    { start: "16:55", end: "17:40" },
    { start: "19:00", end: "19:45" },
    { start: "19:55", end: "20:40" },
    { start: "20:50", end: "21:35" },
  ],
};

const CAMPUS_LABELS = { liangjiang: "两江校区", huaxi: "花溪校区" };
// 向后兼容旧调用；新页面应使用 periodsForCampus()。
const CQUT_PERIODS = CAMPUS_PERIODS.liangjiang;

function periodsForCampus(campus) {
  return CAMPUS_PERIODS[campus === "huaxi" ? "huaxi" : "liangjiang"];
}

const DAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const DAY_LABELS_PLACEHOLDER = null;

/** 学期第一周(周一)——由实际校历确认:2026-2027-1 学期从 2026-08-31(周一)开始。 */
const DEFAULT_TERM_START = "2026-08-31";

// 重庆理工大学 2026 年中秋、国庆期间教学调整（用户提供的校历通知）。
const AUTUMN_2026_NO_CLASS = new Set([
  "2026-09-25", "2026-09-29", "2026-09-30",
  "2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04",
  "2026-10-05", "2026-10-06", "2026-10-07",
]);
const AUTUMN_2026_MAKEUP = {
  "2026-09-26": { week: 5, day: 2 },
  "2026-09-27": { week: 5, day: 3 },
  "2026-10-10": { week: 6, day: 3 },
};

function holidayForDate(key) {
  if (key === "2026-09-25") return { name: "中秋节", type: "mid-autumn" };
  if (key === "2026-09-29" || key === "2026-09-30") return { name: "调休放假", type: "mid-autumn" };
  if (key >= "2026-10-01" && key <= "2026-10-07") return { name: "国庆节", type: "national-day" };
  return null;
}

function isoDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** 实际日期对应的教学周和星期；放假日不安排常规课程。 */
function teachingDayForDate(date, termStartISO, termLabel) {
  const week = weekNumber(termStartISO, date);
  const day = date.getDay() === 0 ? 7 : date.getDay();
  if (termLabel === "2026-2027-1") {
    const key = isoDate(date);
    if (AUTUMN_2026_NO_CLASS.has(key)) return Object.assign({ week, day, noClass: true, makeup: false }, holidayForDate(key));
    if (AUTUMN_2026_MAKEUP[key]) {
      return Object.assign({ noClass: false, makeup: true }, AUTUMN_2026_MAKEUP[key]);
    }
  }
  return { week, day, noClass: false, makeup: false };
}

/**
 * 按日期推断当前学年学期(正方 xnm/xqm)。
 * 9~12 月与 1 月属于秋季学期(xnm = 秋季所在学年, xqm=3);
 * 2~8 月属于春季学期(xnm = 上一年, xqm=12)。
 */
function currentTerm(now) {
  const d = now || new Date();
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  if (m >= 9 || m === 1) {
    const xnm = m === 1 ? y - 1 : y;
    return { xnm: String(xnm), xqm: "3", label: `${xnm}-${xnm + 1}-1` };
  }
  const xnm = y - 1;
  return { xnm: String(xnm), xqm: "12", label: `${xnm}-${xnm + 1}-2` };
}

/** 候选学期列表,供用户手动切换(当前 + 往前 3 个)。 */
function termOptions(now) {
  const d = now || new Date();
  const list = [currentTerm(d)];
  let { xnm, xqm } = list[0];
  for (let i = 0; i < 3; i++) {
    if (xqm === "3") {
      xqm = "12"; // 同一学年的春季
    } else {
      xnm = String(Number(xnm) - 1);
      xqm = "3";
    }
    list.push({ xnm, xqm, label: `${xnm}-${xnm + 1}-${xqm === "3" ? 1 : 2}` });
  }
  return list;
}

/** 本周一 0 点。 */
function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay() === 0 ? 7 : d.getDay();
  d.setDate(d.getDate() - (day - 1));
  return d;
}

/** 学期第一周的周一日期(由设置提供,ISO 字符串)。 */
function weekNumber(termStartISO, date) {
  if (!termStartISO) return 1;
  const start = mondayOf(new Date(termStartISO + "T00:00:00"));
  const cur = mondayOf(date);
  const diff = Math.round((cur - start) / 86400000 / 7) + 1;
  return Math.min(25, Math.max(1, diff));
}

function weekDates(termStartISO, week, termLabel) {
  const start = mondayOf(new Date(termStartISO + "T00:00:00"));
  start.setDate(start.getDate() + (week - 1) * 7);
  return DAY_LABELS.map((label, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const teaching = teachingDayForDate(d, termStartISO, termLabel);
    return {
      label,
      date: `${d.getMonth() + 1}/${d.getDate()}`,
      isoDate: isoDate(d),
      teaching,
      isToday: sameDay(d, new Date()),
    };
  });
}

function sameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function clockOn(date, value) {
  const parts = String(value || "").split(":").map(Number);
  if (parts.length !== 2 || parts.some(Number.isNaN)) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), parts[0], parts[1], 0, 0);
}

/** 返回当前正在进行或之后最近的一节课。 */
function findNextCourse(options) {
  const input = options || {};
  const courses = Array.isArray(input.courses) ? input.courses : [];
  const now = input.now instanceof Date ? input.now : new Date();
  const periods = periodsForCampus(input.campus);
  if (!input.termStartISO || !courses.length || !periods.length) return null;
  const firstMonday = mondayOf(new Date(`${input.termStartISO}T00:00:00`));
  const scanStart = new Date(Math.max(firstMonday.getTime(), mondayOf(now).getTime()));
  let best = null;
  for (let offset = 0; offset < 25 * 7; offset++) {
    const date = new Date(scanStart);
    date.setDate(scanStart.getDate() + offset);
    const calendarWeek = Math.floor((mondayOf(date) - firstMonday) / 604800000) + 1;
    if (calendarWeek > 25) break;
    const teaching = teachingDayForDate(date, input.termStartISO, input.termLabel);
    for (const course of courses) {
      const courseDay = course.custom ? (date.getDay() || 7) : teaching.day;
      const courseWeek = course.custom ? calendarWeek : teaching.week;
      if ((!course.custom && teaching.noClass) || Number(course.day) !== courseDay ||
          !Array.isArray(course.weeks) || !course.weeks.includes(courseWeek)) continue;
      const first = periods[Number(course.start) - 1];
      const last = periods[Number(course.start) + Number(course.count) - 2];
      if (!first || !last) continue;
      const startAt = clockOn(date, first.start);
      const endAt = clockOn(date, last.end);
      if (!startAt || !endAt || endAt < now || (input.upcomingOnly && startAt <= now)) continue;
      if (!best || startAt < best.startAt) {
        best = Object.assign({}, course, {
          week: calendarWeek,
          day: date.getDay() === 0 ? 7 : date.getDay(),
          startAt: startAt.getTime(),
          endAt: endAt.getTime(),
          ongoing: startAt <= now,
        });
      }
    }
    if (best) break;
  }
  return best;
}

module.exports = {
  DEFAULT_TERM_START,
  CQUT_PERIODS,
  CAMPUS_PERIODS,
  CAMPUS_LABELS,
  periodsForCampus,
  DAY_LABELS,
  currentTerm,
  termOptions,
  mondayOf,
  weekNumber,
  weekDates,
  isoDate,
  teachingDayForDate,
  findNextCourse,
};
