const store = require("../../utils/store");
const schedule = require("../../utils/schedule");
const i18n = require("../../utils/i18n");
const teacherAdjust = require("../../utils/teacherAdjust");

Page({
  data: {
    allowed: false,
    isEn: false,
    t: i18n.section("teacher", "zh"),
    courses: [],
    courseOptions: [],
    courseIndex: 0,
    weekOptions: [],
    weekIndex: 0,
    weekdays: [],
    dayIndex: 0,
    periods: [],
    startIndex: 0,
    targetPlace: "",
    reason: "",
    selectedMeta: "",
    checked: false,
    conflict: false,
    conflictText: "",
    draft: "",
  },

  onLoad() {
    this.applyLanguage();
    this.loadTeacherData();
  },

  onShow() {
    require("../../utils/theme").apply(this);
    this.applyLanguage();
  },

  applyLanguage() {
    const isEn = i18n.getLanguage() === "en";
    const t = i18n.section("teacher", isEn ? "en" : "zh");
    this.setData({
      isEn,
      t,
      weekdays: isEn ? teacherAdjust.DAY_LABELS_EN : teacherAdjust.DAY_LABELS_ZH,
    });
    i18n.setNavigationTitle(t.title);
  },

  loadTeacherData() {
    const cred = store.getCredentials();
    const last = store.getLastSync();
    const allowed = (cred && cred.accountType === "TEACHER") || (last && last.accountType === "TEACHER");
    if (!allowed) {
      this.setData({ allowed: false });
      return;
    }

    const settings = store.getSettings();
    const term = settings.term || schedule.currentTerm();
    const courses = store.getCoursesForTerm(term.label).filter((course) => !course.custom);
    const periodCount = schedule.periodsForCampus(settings.campus).length;
    const periods = Array.from({ length: periodCount }, (_, index) =>
      this.data.isEn ? `Period ${index + 1}` : `第 ${index + 1} 节`
    );
    const courseOptions = courses.map((course) => ({
      label: formatCourseOption(course, this.data.isEn),
    }));
    this.setData({ allowed: true, courses, courseOptions, periods });
    if (courses.length) this.selectCourse(0);
  },

  selectCourse(index) {
    const course = this.data.courses[index];
    if (!course) return;
    const weekOptions = (Array.isArray(course.weeks) ? course.weeks : [])
      .map(Number)
      .filter((week) => Number.isFinite(week))
      .sort((a, b) => a - b)
      .map(String);
    this.setData({
      courseIndex: index,
      weekOptions,
      weekIndex: 0,
      dayIndex: Math.max(0, Number(course.day || 1) - 1),
      startIndex: Math.max(0, Number(course.start || 1) - 1),
      targetPlace: course.place || "",
      selectedMeta: formatCourseMeta(course, this.data.isEn),
      checked: false,
      draft: "",
      conflictText: "",
    });
  },

  onCourseChange(e) {
    this.selectCourse(Number(e.detail.value));
  },

  onPicker(e) {
    this.setData({
      [e.currentTarget.dataset.field]: Number(e.detail.value),
      checked: false,
      draft: "",
    });
  },

  onInput(e) {
    this.setData({
      [e.currentTarget.dataset.field]: e.detail.value,
      checked: false,
      draft: "",
    });
  },

  checkAdjustment() {
    const course = this.data.courses[this.data.courseIndex];
    const week = Number(this.data.weekOptions[this.data.weekIndex]);
    if (!course || !week) {
      return wx.showToast({ title: this.data.t.noCourse, icon: "none" });
    }
    if (!this.data.reason.trim()) {
      return wx.showToast({ title: this.data.t.reasonRequired, icon: "none" });
    }

    const target = {
      week,
      day: this.data.dayIndex + 1,
      start: this.data.startIndex + 1,
      count: Number(course.count || 1),
    };
    if (target.start + target.count - 1 > this.data.periods.length) {
      return wx.showToast({ title: this.data.t.periodRangeError, icon: "none" });
    }

    const conflicts = teacherAdjust.findTeacherConflicts(this.data.courses, course, target);
    const conflictText = conflicts.length
      ? conflicts.map((item) => `${item.name}${item.className ? `（${item.className}）` : ""}`).join("、")
      : this.data.t.noConflict;
    const draft = teacherAdjust.buildAdjustmentSummary({
      course,
      target,
      targetPlace: this.data.targetPlace,
      reason: this.data.reason,
    }, this.data.isEn);
    this.setData({
      checked: true,
      conflict: conflicts.length > 0,
      conflictText,
      draft,
    });
  },

  copyDraft() {
    if (!this.data.draft) return;
    wx.setClipboardData({
      data: this.data.draft,
      success: () => wx.showToast({ title: this.data.t.copied, icon: "success" }),
    });
  },
});

function formatCourseOption(course, isEn) {
  const dayLabels = isEn ? teacherAdjust.DAY_LABELS_EN : teacherAdjust.DAY_LABELS_ZH;
  const day = dayLabels[Number(course.day) - 1] || "-";
  const end = Number(course.start) + Number(course.count || 1) - 1;
  return `${course.name}${course.className ? ` · ${course.className}` : ""} · ${day} ${course.start}-${end}`;
}

function formatCourseMeta(course, isEn) {
  const dayLabels = isEn ? teacherAdjust.DAY_LABELS_EN : teacherAdjust.DAY_LABELS_ZH;
  const day = dayLabels[Number(course.day) - 1] || "-";
  const end = Number(course.start) + Number(course.count || 1) - 1;
  const weeks = course.weeksLabel || (Array.isArray(course.weeks) ? course.weeks.join(",") : "-");
  if (isEn) return `${weeks} · ${day} · periods ${course.start}-${end} · ${course.place || "TBA"}`;
  return `${weeks} · ${day} · 第${course.start}-${end}节 · ${course.place || "地点待定"}`;
}

module.exports = { formatCourseOption, formatCourseMeta };
