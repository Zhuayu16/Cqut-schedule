const schedule = require("./schedule");

function minutes(value) {
  const parts = String(value || "").split(":").map(Number);
  if (parts.length !== 2 || parts.some(Number.isNaN)) return null;
  return parts[0] * 60 + parts[1];
}

function examToGrid(exam, options) {
  const input = options || {};
  if (!exam || !exam.date || !exam.startTime || !input.termStart) return null;
  const date = new Date(`${exam.date}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return null;
  const monday = schedule.mondayOf(new Date(`${input.termStart}T00:00:00`));
  monday.setDate(monday.getDate() + (Number(input.week) - 1) * 7);
  // The exam date is parsed at noon to avoid DST/date-boundary issues; floor keeps
  // Wednesday as the third day instead of rounding the half day up to Thursday.
  const day = Math.floor((date.getTime() - monday.getTime()) / 86400000) + 1;
  if (day < 1 || day > 7) return null;

  const periods = Array.isArray(input.periods) ? input.periods : [];
  const startMinute = minutes(exam.startTime);
  const endMinute = minutes(exam.endTime);
  if (startMinute === null || endMinute === null || endMinute <= startMinute || !periods.length) return null;
  const overlaps = [];
  periods.forEach((period, index) => {
    const periodStart = minutes(period.start);
    const periodEnd = minutes(period.end);
    if (periodStart !== null && periodEnd !== null && startMinute < periodEnd && periodStart < endMinute) {
      overlaps.push(index + 1);
    }
  });
  if (!overlaps.length) return null;
  const start = overlaps[0];
  const count = overlaps[overlaps.length - 1] - start + 1;
  const isEn = !!input.isEn;
  return {
    id: exam.id || `exam_${exam.date}_${exam.startTime}_${exam.name || ""}`,
    renderKey: `exam:${exam.id || `${exam.date}|${exam.startTime}|${exam.name || ""}`}`,
    exam: true,
    examData: exam,
    name: isEn ? `Exam · ${exam.name || "-"}` : `考试 · ${exam.name || "-"}`,
    place: exam.place || "",
    seat: exam.seat || "",
    day,
    start,
    count,
    weeks: [Number(input.week)],
    weeksLabel: exam.date,
    examDate: exam.date,
    examTime: `${exam.startTime}-${exam.endTime}`,
  };
}

module.exports = { minutes, examToGrid };
