function text(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function weeks(value) {
  return Array.from(new Set((Array.isArray(value) ? value : []).map(Number).filter(Number.isFinite))).sort((a, b) => a - b);
}

function normalize(course) {
  return {
    name: text(course && course.name),
    teacher: text(course && course.teacher),
    className: text(course && course.className),
    place: text(course && course.place),
    day: Number(course && course.day) || 1,
    start: Number(course && course.start) || 1,
    count: Number(course && course.count) || 1,
    weeks: weeks(course && course.weeks),
  };
}

function fingerprint(course) {
  const c = normalize(course);
  return [c.name, c.teacher, c.className, c.place, c.day, c.start, c.count, c.weeks.join(",")].join("|");
}

function sameWeeks(a, b) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function overlapCount(a, b) {
  const right = new Set(b);
  return a.reduce((count, value) => count + (right.has(value) ? 1 : 0), 0);
}

function pairScore(a, b) {
  if (a.name !== b.name) return -1;
  let score = 1;
  if (a.teacher && a.teacher === b.teacher) score += 8;
  if (a.className && a.className === b.className) score += 6;
  if (overlapCount(a.weeks, b.weeks)) score += 5;
  if (a.day === b.day) score += 4;
  if (a.start === b.start) score += 3;
  if (a.count === b.count) score += 2;
  if (a.place && a.place === b.place) score += 2;
  return score;
}

function diffCourses(before, after) {
  const oldList = (before || []).map(normalize);
  const newList = (after || []).map(normalize);
  const usedOld = new Set();
  const usedNew = new Set();

  // Remove exact matches first so repeated weekly sessions pair predictably.
  for (let oi = 0; oi < oldList.length; oi++) {
    const key = fingerprint(oldList[oi]);
    const ni = newList.findIndex((course, index) => !usedNew.has(index) && fingerprint(course) === key);
    if (ni >= 0) {
      usedOld.add(oi);
      usedNew.add(ni);
    }
  }

  const items = [];
  for (let oi = 0; oi < oldList.length; oi++) {
    if (usedOld.has(oi)) continue;
    const oldCourse = oldList[oi];
    let bestIndex = -1;
    let bestScore = -1;
    for (let ni = 0; ni < newList.length; ni++) {
      if (usedNew.has(ni)) continue;
      const score = pairScore(oldCourse, newList[ni]);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = ni;
      }
    }
    if (bestIndex < 0 || bestScore < 1) continue;
    const newCourse = newList[bestIndex];
    usedOld.add(oi);
    usedNew.add(bestIndex);
    const fields = [];
    if (oldCourse.day !== newCourse.day || oldCourse.start !== newCourse.start || oldCourse.count !== newCourse.count) fields.push("time");
    if (oldCourse.place !== newCourse.place) fields.push("place");
    if (oldCourse.teacher !== newCourse.teacher) fields.push("teacher");
    if (!sameWeeks(oldCourse.weeks, newCourse.weeks)) fields.push("weeks");
    if (fields.length) items.push({ type: "changed", fields, before: oldCourse, after: newCourse });
  }

  oldList.forEach((course, index) => {
    if (!usedOld.has(index)) items.push({ type: "removed", before: course });
  });
  newList.forEach((course, index) => {
    if (!usedNew.has(index)) items.push({ type: "added", after: course });
  });

  const counts = { added: 0, removed: 0, time: 0, place: 0, teacher: 0, weeks: 0 };
  items.forEach((item) => {
    if (item.type === "added" || item.type === "removed") counts[item.type]++;
    else item.fields.forEach((field) => counts[field]++);
  });
  return { total: items.length, counts, items };
}

function findConflicts(courses) {
  const list = (courses || []).map((course, index) => Object.assign(normalize(course), {
    id: course && course.id,
    sourceIndex: index,
  }));
  const conflicts = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const left = list[i];
      const right = list[j];
      if (left.day !== right.day || !overlapCount(left.weeks, right.weeks)) continue;
      const leftEnd = left.start + left.count - 1;
      const rightEnd = right.start + right.count - 1;
      if (left.start <= rightEnd && right.start <= leftEnd) conflicts.push({ left, right });
    }
  }
  return conflicts;
}

function describe(course, isEn) {
  if (!course) return "—";
  const days = isEn ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
  return `${days[course.day - 1]} ${isEn ? "P" : "第"}${course.start}-${course.start + course.count - 1}${isEn ? "" : "节"} · ${course.place || (isEn ? "Room TBA" : "教室待定")}\n${isEn ? "Weeks" : "周次"} ${(course.weeks || []).join(",")} · ${course.teacher || "—"}${course.className ? " · " + course.className : ""}`;
}
function displayItems(report, isEn) {
  const labels = isEn ? { time: "Time", place: "Room", teacher: "Teacher", weeks: "Weeks" } : { time: "时间", place: "教室", teacher: "教师", weeks: "周次" };
  return ((report && report.items) || []).map((item, index) => ({
    id: index, type: item.type, name: (item.after || item.before || {}).name || "—",
    label: item.type === "added" ? (isEn ? "Added" : "新增") : item.type === "removed" ? (isEn ? "Removed" : "取消") : (item.fields || []).map((f) => labels[f]).join(" · "),
    before: describe(item.before, isEn), after: describe(item.after, isEn),
  }));
}
module.exports = { diffCourses, findConflicts, displayItems };
