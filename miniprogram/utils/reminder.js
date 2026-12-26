const schedule = require("./schedule");

function parseISODate(iso) {
  const parts = String(iso || "").split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function atTime(date, value) {
  const parts = String(value).split(":").map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), parts[0], parts[1], 0, 0);
}

function weekOf(termStartISO, date) {
  const start = schedule.mondayOf(parseISODate(termStartISO));
  const current = schedule.mondayOf(date);
  return Math.floor((current - start) / 604800000) + 1;
}

function sameRoom(a, b) {
  const left = String((a && a.place) || "").trim();
  const right = String((b && b.place) || "").trim();
  return !!left && !!right && left === right;
}

function leadMinutes(value, fallback) {
  const minutes = Number(value);
  return Number.isInteger(minutes) && minutes >= 5 && minutes <= 120 ? minutes : fallback;
}

/**
 * 提醒规则：
 * 1. 每个非连堂课程块在第一节开始前提醒；课程自身包含多节时只提醒一次。
 * 2. 紧邻上一课程块时视作连堂：教室相同不提醒，教室变化才在下一节前提醒。
 */
function buildReminderPlan(options) {
  const courses = Array.isArray(options.courses) ? options.courses : [];
  const termStart = options.termStart;
  const weekTotal = Number(options.weekTotal) || 25;
  const campus = options.campus === "huaxi" ? "huaxi" : "liangjiang";
  const now = options.now ? new Date(options.now) : new Date();
  const daysAhead = Math.min(200, Math.max(1, Number(options.daysAhead) || 30));
  const classLead = leadMinutes(options.classLeadMinutes, 30);
  const roomLead = leadMinutes(options.roomLeadMinutes, 10);
  const periods = schedule.periodsForCampus(campus);
  const plans = [];

  for (let offset = 0; offset <= daysAhead; offset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const week = weekOf(termStart, date);
    if (week < 1 || week > weekTotal) continue;
    const teaching = schedule.teachingDayForDate(date, termStart, options.termLabel);
    const daily = courses
      .filter((course) => {
        const courseDay = course.custom ? (date.getDay() || 7) : teaching.day;
        const courseWeek = course.custom ? week : teaching.week;
        return (course.custom || !teaching.noClass) && Number(course.day) === courseDay &&
          Array.isArray(course.weeks) && course.weeks.includes(courseWeek);
      })
      .slice()
      .sort((a, b) => Number(a.start) - Number(b.start));

    for (let index = 0; index < daily.length; index++) {
      const course = daily[index];
      const firstPeriod = periods[Number(course.start) - 1];
      if (!firstPeriod) continue;
      const classAt = atTime(date, firstPeriod.start);
      const previous = index > 0 ? daily[index - 1] : null;
      const isConsecutive = previous && Number(course.start) === Number(previous.start) + Number(previous.count || 1);
      const roomChanged = isConsecutive && !sameRoom(previous, course) && !!String(previous.place || "").trim() && !!String(course.place || "").trim();
      if (isConsecutive && !roomChanged) continue;
      const beforeMinutes = roomChanged ? roomLead : classLead;
      const dueAt = new Date(classAt.getTime() - beforeMinutes * 60000);
      if (dueAt <= now) continue;
      plans.push({
        id: `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}-${course.day}-${course.start}-${course.name}`,
        courseName: String(course.name || "课程"),
        place: String(course.place || "教室待定"),
        classAt: classAt.getTime(),
        dueAt: dueAt.getTime(),
        leadMinutes: beforeMinutes,
        kind: roomChanged ? "room_change" : "class_start",
        note: roomChanged ? `连堂教室变更：${previous.place} → ${course.place}` : `距离上课还有 ${beforeMinutes} 分钟`,
      });
    }
  }
  return plans.sort((a, b) => a.dueAt - b.dueAt);
}

function formatDateTime(timestamp) {
  const date = new Date(timestamp);
  return `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

module.exports = { buildReminderPlan, formatDateTime, weekOf, sameRoom };
