const DAY_LABELS_ZH = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const DAY_LABELS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function overlap(startA, countA, startB, countB) {
  const endA = Number(startA) + Number(countA) - 1;
  const endB = Number(startB) + Number(countB) - 1;
  return Number(startA) <= endB && Number(startB) <= endA;
}

function isSameCourse(left, right) {
  if (!left || !right) return false;
  if (left.id && right.id) return left.id === right.id;
  return left.name === right.name &&
    left.className === right.className &&
    Number(left.day) === Number(right.day) &&
    Number(left.start) === Number(right.start);
}

function findTeacherConflicts(courses, selected, target) {
  const week = Number(target.week);
  const day = Number(target.day);
  const start = Number(target.start);
  const count = Number(target.count);
  return (Array.isArray(courses) ? courses : []).filter((course) => {
    if (!course || isSameCourse(course, selected)) return false;
    if (Number(course.day) !== day) return false;
    if (!Array.isArray(course.weeks) || !course.weeks.map(Number).includes(week)) return false;
    return overlap(start, count, Number(course.start), Number(course.count));
  });
}

function originalAtWeek(course, week) {
  return !!(course && Array.isArray(course.weeks) && course.weeks.map(Number).includes(Number(week)));
}

function periodLabel(start, count, isEn) {
  const end = Number(start) + Number(count) - 1;
  return isEn ? `periods ${start}-${end}` : `第${start}-${end}节`;
}

function buildAdjustmentSummary(input, isEn) {
  const course = input.course || {};
  const target = input.target || {};
  const dayLabels = isEn ? DAY_LABELS_EN : DAY_LABELS_ZH;
  const originalDay = dayLabels[Number(course.day) - 1] || "-";
  const targetDay = dayLabels[Number(target.day) - 1] || "-";
  const originalPlace = course.place || (isEn ? "TBA" : "待定");
  const targetPlace = String(input.targetPlace || "").trim() || (isEn ? "TBA" : "待定");
  const reason = String(input.reason || "").trim() || (isEn ? "Not provided" : "未填写");
  const className = course.className || (isEn ? "Not provided" : "未标注");

  if (isEn) {
    return [
      "Course adjustment draft",
      `Course: ${course.name || "-"}`,
      `Class: ${className}`,
      `Original: Week ${target.week}, ${originalDay}, ${periodLabel(course.start, course.count, true)}, ${originalPlace}`,
      `Proposed: Week ${target.week}, ${targetDay}, ${periodLabel(target.start, target.count, true)}, ${targetPlace}`,
      `Reason: ${reason}`,
      "Note: This is a local draft only. Verify room availability, student conflicts and approval requirements in the official system before submitting.",
    ].join("\n");
  }

  return [
    "调课申请参考",
    `课程：${course.name || "-"}`,
    `教学班：${className}`,
    `原安排：第${target.week}周 ${originalDay} ${periodLabel(course.start, course.count, false)}，${originalPlace}`,
    `拟调整：第${target.week}周 ${targetDay} ${periodLabel(target.start, target.count, false)}，${targetPlace}`,
    `调课原因：${reason}`,
    "说明：本内容仅为本机生成的申请草稿，请在学校官方系统中核对教室、学生冲突及审批要求后再提交。",
  ].join("\n");
}

module.exports = {
  DAY_LABELS_ZH,
  DAY_LABELS_EN,
  overlap,
  findTeacherConflicts,
  originalAtWeek,
  buildAdjustmentSummary,
};
