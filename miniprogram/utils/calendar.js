const schedule = require("./schedule");

function clock(date, value) {
  const parts = String(value || "").split(":").map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), parts[0] || 0, parts[1] || 0, 0, 0);
}

function courseEvent(course, options) {
  const input = options || {};
  const periods = schedule.periodsForCampus(input.campus);
  const first = periods[Number(course.start) - 1];
  const last = periods[Number(course.start) + Number(course.count) - 2];
  if (!first || !last || !input.termStart) return null;
  const date = schedule.mondayOf(new Date(`${input.termStart}T00:00:00`));
  date.setDate(date.getDate() + (Number(input.week) - 1) * 7 + Number(course.day) - 1);
  return {
    title: course.name,
    startTime: Math.floor(clock(date, first.start).getTime() / 1000),
    endTime: String(Math.floor(clock(date, last.end).getTime() / 1000)),
    location: course.place || "",
    description: [course.teacher, course.className].filter(Boolean).join(" · "),
    alarm: true,
    alarmOffset: Math.max(0, Math.min(120, Number(input.classLeadMinutes) || 10)) * 60,
  };
}

function examEvent(exam) {
  if (!exam || !exam.date || !exam.startTime) return null;
  const start = new Date(`${exam.date}T${exam.startTime}:00`);
  const end = new Date(`${exam.date}T${exam.endTime || exam.startTime}:00`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return null;
  return {
    title: exam.name,
    startTime: Math.floor(start.getTime() / 1000),
    endTime: String(Math.floor(Math.max(start.getTime(), end.getTime()) / 1000)),
    location: exam.place || "",
    description: exam.seat ? `座位：${exam.seat}` : "",
    alarm: true,
    alarmOffset: 1800,
  };
}

/** 按实际日期生成，遵循补课/放假和自定义课程自然周。 */
function buildEvents(options) {
  const now = options.now ? new Date(options.now) : new Date();
  if (!options.termStart || !Number.isFinite(new Date(options.termStart + "T00:00:00").getTime())) return [];
  const days = Math.max(1, Math.min(200, Number(options.daysAhead) || 7));
  const events = [];
  const reminderPlans = require("./reminder").buildReminderPlan(Object.assign({}, options, { now: new Date(now.getFullYear(), now.getMonth(), now.getDate()), daysAhead: days }));
  for (let offset = 0; offset < days; offset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const naturalWeek = schedule.weekNumber(options.termStart, date);
    if (naturalWeek < 1 || naturalWeek > (Number(options.weekTotal) || 25)) continue;
    const teaching = schedule.teachingDayForDate(date, options.termStart, options.termLabel);
    for (const course of options.courses || []) {
      const week = course.custom ? naturalWeek : teaching.week;
      const day = course.custom ? (date.getDay() || 7) : teaching.day;
      if ((!course.custom && teaching.noClass) || Number(course.day) !== day || !(course.weeks || []).map(Number).includes(week)) continue;
      const event = courseEvent(Object.assign({}, course, { day: date.getDay() || 7 }), Object.assign({}, options, { week: naturalWeek }));
      if (event && event.startTime * 1000 > now.getTime()) {
        const plan = reminderPlans.find((r) => r.classAt === event.startTime * 1000 && r.courseName === event.title && r.place === (event.location || "教室待定"));
        event.alarm = !!plan;
        event.alarmOffset = plan ? plan.leadMinutes * 60 : 0;
        events.push(event);
      }
    }
  }
  for (const exam of options.exams || []) {
    const event = examEvent(exam);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).getTime();
    if (event && event.startTime * 1000 > now.getTime() && event.startTime * 1000 < end) events.push(event);
  }
  const seen = new Set();
  return events.sort((a, b) => a.startTime - b.startTime).filter((event) => { const key = eventKey(event); if (seen.has(key)) return false; seen.add(key); return true; });
}
function eventKey(event) { return JSON.stringify([event.title, event.startTime, event.endTime, event.location || "", event.description || "", event.alarm !== false, event.alarmOffset]); }
module.exports = { courseEvent, examEvent, buildEvents, eventKey };
