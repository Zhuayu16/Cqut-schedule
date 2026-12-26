const store = require("../../utils/store");
const schedule = require("../../utils/schedule");
const i18n = require("../../utils/i18n");
const calendar = require("../../utils/calendar");
const { findConflicts } = require("../../utils/courseChanges");

function id(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

Page({
  data: {
    mode: "course",
    t: i18n.section("custom", "zh"),
    isEn: false,
    weekdays: [],
    periods: [],
    durations: [],
    weekOptions: Array.from({ length: 25 }, (_, index) => String(index + 1)),
    parityOptions: [],
    dayIndex: 0,
    startIndex: 0,
    countIndex: 1,
    weekStartIndex: 0,
    weekEndIndex: 15,
    parityIndex: 0,
    name: "",
    teacher: "",
    place: "",
    examName: "",
    examPlace: "",
    examSeat: "",
    examDate: "",
    examStart: "09:00",
    examEnd: "11:00",
    customCourses: [],
    exams: [],
  },

  onLoad(options) {
    this.applyLanguage();
    const settings = store.getSettings();
    const term = settings.term || schedule.currentTerm();
    const requestedTerm = options && String(options.term || "");
    this.termLabel = /^\d{4}-\d{4}-[12]$/.test(requestedTerm) ? requestedTerm : (term.label || store.getCourseTerm());
    const requestedWeek = Number(options && options.week);
    const currentWeek = Number.isInteger(requestedWeek) && requestedWeek >= 1 && requestedWeek <= 25
      ? requestedWeek : schedule.weekNumber(settings.termStart || schedule.DEFAULT_TERM_START, new Date());
    this.originWeek = currentWeek;
    const tomorrow = new Date(Date.now() + 86400000);
    this.setData({
      weekStartIndex: Math.max(0, currentWeek - 1),
      weekEndIndex: Math.max(currentWeek - 1, Math.min(24, Number(settings.weekTotal || 20) - 1)),
      examDate: formatDate(tomorrow),
    });
    this.refresh();
  },

  onShow() {
    require("../../utils/theme").apply(this);
    this.applyLanguage();
    this.refresh();
  },

  applyLanguage() {
    const isEn = i18n.getLanguage() === "en";
    const t = i18n.section("custom", isEn ? "en" : "zh");
    const settings = store.getSettings();
    const periodCount = schedule.periodsForCampus(settings.campus).length;
    this.setData({
      isEn,
      t,
      weekdays: isEn ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : schedule.DAY_LABELS,
      periods: Array.from({ length: periodCount }, (_, index) => isEn ? `Period ${index + 1}` : `第 ${index + 1} 节`),
      durations: Array.from({ length: 4 }, (_, index) => isEn ? `${index + 1} period(s)` : `${index + 1} 节`),
      parityOptions: [t.allWeeks, t.oddWeeks, t.evenWeeks],
    });
    i18n.setNavigationTitle(t.title);
  },

  refresh() {
    if (!this.termLabel) return;
    this.setData({
      customCourses: store.getCustomCourses().filter((item) => item.termLabel === this.termLabel),
      exams: store.getExamsForTerm(this.termLabel).map((item) => Object.assign({}, item, {
        meta: `${item.date} ${item.startTime}-${item.endTime}${item.place ? ` · ${item.place}` : ""}`,
      })),
    });
  },

  switchMode(e) {
    this.setData({ mode: e.currentTarget.dataset.mode === "exam" ? "exam" : "course" });
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },

  onPicker(e) {
    this.setData({ [e.currentTarget.dataset.field]: Number(e.detail.value) });
  },

  onDate(e) {
    this.setData({ examDate: e.detail.value });
  },

  onTime(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },

  saveCourse() {
    const name = this.data.name.trim();
    if (!name) return wx.showToast({ title: this.data.t.enterName, icon: "none" });
    if (this.data.startIndex + this.data.countIndex + 1 > this.data.periods.length) {
      return wx.showToast({ title: this.data.t.periodRangeError, icon: "none" });
    }
    const from = this.data.weekStartIndex + 1;
    const to = this.data.weekEndIndex + 1;
    if (from > to) return wx.showToast({ title: this.data.t.weekRangeError, icon: "none" });
    const weeks = [];
    for (let week = from; week <= to; week++) {
      if (this.data.parityIndex === 1 && week % 2 === 0) continue;
      if (this.data.parityIndex === 2 && week % 2 === 1) continue;
      weeks.push(week);
    }
    if (!weeks.length) return wx.showToast({ title: this.data.t.emptyWeeks, icon: "none" });
    const item = {
      id: id("course"),
      custom: true,
      termLabel: this.termLabel,
      name,
      teacher: this.data.teacher.trim(),
      place: this.data.place.trim(),
      day: this.data.dayIndex + 1,
      start: this.data.startIndex + 1,
      count: this.data.countIndex + 1,
      weeks,
      weeksLabel: `${from}-${to}${this.data.parityIndex === 1 ? "周(单)" : this.data.parityIndex === 2 ? "周(双)" : "周"}`,
    };
    const conflicts = findConflicts(store.getDisplayCoursesForTerm(this.termLabel).concat(item))
      .filter((entry) => entry.left.id === item.id || entry.right.id === item.id);
    if (!conflicts.length) return this.commitCourse(item);
    const other = conflicts[0].left.id === item.id ? conflicts[0].right : conflicts[0].left;
    wx.showModal({
      title: this.data.t.conflictTitle,
      content: i18n.format(this.data.t.conflictContent, { name: other.name }),
      confirmText: this.data.t.saveAnyway,
      cancelText: this.data.t.cancel,
      success: (result) => { if (result.confirm) this.commitCourse(item); },
    });
  },

  commitCourse(item) {
    store.setCustomCourses(store.getCustomCourses().concat(item));
    const saved = store.getCustomCourses().some((course) => course.id === item.id);
    if (!saved) {
      return wx.showToast({ title: this.data.t.saveFailed, icon: "none" });
    }
    this.setData({ name: "", teacher: "", place: "" });
    this.refresh();
    wx.showModal({
      title: this.data.t.saved,
      content: this.data.t.savedToSchedule,
      confirmText: this.data.t.viewSchedule,
      cancelText: this.data.t.addAnother,
      success: (result) => {
        if (!result.confirm) return;
        const targetWeek = item.weeks.includes(this.originWeek) ? this.originWeek : item.weeks[0];
        wx.reLaunch({ url: `/pages/index/index?week=${targetWeek}` });
      },
    });
  },

  saveExam() {
    const name = this.data.examName.trim();
    if (!name) return wx.showToast({ title: this.data.t.enterName, icon: "none" });
    if (!this.data.examDate || this.data.examEnd <= this.data.examStart) {
      return wx.showToast({ title: this.data.t.examTimeError, icon: "none" });
    }
    const item = {
      id: id("exam"),
      termLabel: this.termLabel,
      name,
      place: this.data.examPlace.trim(),
      seat: this.data.examSeat.trim(),
      date: this.data.examDate,
      startTime: this.data.examStart,
      endTime: this.data.examEnd,
    };
    store.setExams(store.getExams().concat(item));
    if (!store.getExams().some((exam) => exam.id === item.id)) {
      return wx.showToast({ title: this.data.t.saveFailed, icon: "none" });
    }
    this.setData({ examName: "", examPlace: "", examSeat: "" });
    this.refresh();
    wx.showModal({
      title: this.data.t.examSaved,
      content: this.data.t.examSavedToSchedule,
      confirmText: this.data.t.viewSchedule,
      cancelText: this.data.t.addAnother,
      success: (result) => {
        if (!result.confirm) return;
        wx.reLaunch({ url: `/pages/index/index?date=${item.date}` });
      },
    });
  },

  addExamCalendar(e) {
    const exam = store.getExams().find((item) => item.id === e.currentTarget.dataset.id);
    const event = calendar.examEvent(exam);
    if (!event || typeof wx.addPhoneCalendar !== "function") {
      return wx.showToast({ title: this.data.t.calendarUnsupported, icon: "none" });
    }
    if (this.calendarAdding) return;
    this.calendarAdding = true;
    require("../../utils/calendarRecords").add(event, exam.termLabel || (store.getSettings().term || {}).label || store.getCourseTerm())
      .then((result) => wx.showToast({ title: result.skipped ? (this.data.isEn ? "Already recorded; check calendar" : "本机已记录，请查看手机日历") : this.data.t.calendarAdded, icon: "none" }))
      .catch(() => wx.showToast({ title: this.data.t.calendarFailed, icon: "none" }))
      .finally(() => { this.calendarAdding = false; });
  },

  deleteItem(e) {
    const type = e.currentTarget.dataset.type;
    const itemId = e.currentTarget.dataset.id;
    wx.showModal({
      title: this.data.t.deleteTitle,
      content: this.data.t.deleteContent,
      confirmText: this.data.t.delete,
      confirmColor: "#d1242f",
      cancelText: this.data.t.cancel,
      success: (result) => {
        if (!result.confirm) return;
        if (type === "exam") store.setExams(store.getExams().filter((item) => item.id !== itemId));
        else store.setCustomCourses(store.getCustomCourses().filter((item) => item.id !== itemId));
        this.refresh();
      },
    });
  },
});

function formatDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
