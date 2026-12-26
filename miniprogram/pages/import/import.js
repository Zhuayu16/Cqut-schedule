const store = require("../../utils/store");
const { diffCourses } = require("../../utils/courseChanges");
const { importFromText } = require("../../utils/parser");
const i18n = require("../../utils/i18n");

Page({
  data: {
    text: "",
    termLabels: [],
    termIndex: 0,
    termStart: "",
    weekNo: 1,
    weekNoOptions: [],
    courseCount: 0,
    isEn: false,
    t: i18n.section("import", "zh"),
  },

  onLoad() {
    this.applyLanguage();
    const schedule = require("../../utils/schedule");
    const settings = store.getSettings();
    const terms = schedule.termOptions(new Date());
    const saved = settings.term ? terms.findIndex((t) => t.label === settings.term.label) : -1;
    this.setData({
      terms,
      termLabels: terms.map((t) => t.label),
      termIndex: saved >= 0 ? saved : 0,
      termStart: settings.termStart || schedule.DEFAULT_TERM_START,
      weekNoOptions: Array.from({ length: 25 }, (_, i) => String(i + 1)),
    });
  },

  onShow() {
    require("../../utils/theme").apply(this);
    this.applyLanguage();
    this.setData({ courseCount: store.getCourses().length });
  },

  applyLanguage() {
    const lang = i18n.getLanguage();
    const t = i18n.section("import", lang);
    this.setData({ isEn: lang === "en", t });
    i18n.setNavigationTitle(t.title);
  },

  /** 删除之前导入/同步的课表(学期设置保留)。 */
  deleteImported() {
    const count = store.getCourses().length;
    if (!count) {
      wx.showToast({ title: this.data.t.none, icon: "none" });
      return;
    }
    wx.showModal({
      title: this.data.t.deleteTitle,
      content: i18n.format(this.data.t.deleteConfirm, { n: count }),
      confirmText: this.data.t.deleteButton,
      cancelText: this.data.t.cancel,
      confirmColor: "#d1242f",
      success: (r) => {
        if (!r.confirm) return;
        store.setCourses([]);
        store.clearCourseChanges();
        const last = store.getLastSync();
        if (last && last.via === "import") store.setLastSync(null);
        this.setData({ courseCount: 0 });
        wx.showToast({ title: this.data.t.deleted, icon: "none" });
      },
    });
  },

  onInput(e) {
    this.setData({ text: e.detail.value });
  },

  onWeekNoChange(e) {
    this.setData({ weekNo: Number(e.detail.value) + 1 });
  },

  onTermChange(e) {
    const idx = Number(e.detail.value);
    const term = this.data.terms[idx];
    this.setData({ termIndex: idx });
    store.saveSettings(Object.assign({}, store.getSettings(), { term }));
  },

  onTermStart(e) {
    const termStart = e.detail.value;
    this.setData({ termStart });
    store.saveSettings(Object.assign({}, store.getSettings(), { termStart }));
    wx.showToast({ title: this.data.t.firstWeekSaved, icon: "none" });
  },

  parse() {
    try {
      const { courses, meta } = importFromText(this.data.text);
      if (!courses.length) {
        wx.showToast({ title: this.data.t.empty, icon: "none" });
        return;
      }

      const settings = store.getSettings();
      // 周次锚点自动校准:
      //   - 响应里 currentWeek 有值(页面停在本学期当前周)→ 直接用它反推
      //   - 否则用「复制时页面所选周次」选择器的值
      // termStart(学期第一周周一)= 所选周的周一 −(所选周次 − 1)× 7 天
      if (meta.source === "lightapp" && meta.weekStartISO) {
        const anchor = meta.currentWeek || this.data.weekNo;
        const [y, m, d] = meta.weekStartISO.split("-").map(Number);
        const monday = new Date(y, m - 1, d);
        monday.setDate(monday.getDate() - (anchor - 1) * 7);
        const iso = (dt) =>
          `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
            dt.getDate()
          ).padStart(2, "0")}`;
        settings.termStart = iso(monday);
        this.setData({ termStart: settings.termStart });
      }
      if (meta.maxWeek) settings.weekTotal = meta.maxWeek;
      store.saveSettings(settings);

      const term = this.data.terms[this.data.termIndex];
      const termLabel = term && term.label;
      const previousCourses = store.getCoursesForTerm(termLabel);
      const changeReport = diffCourses(previousCourses, courses);
      store.setCourseChanges(previousCourses.length && changeReport.total
        ? Object.assign(changeReport, { at: Date.now(), termLabel, via: "import" })
        : null);
      store.setCourses(courses, termLabel);
      store.setLastSync({ at: Date.now(), via: "import", termLabel });
      const extra = meta.maxWeek ? i18n.format(this.data.t.totalWeeks, { n: meta.maxWeek }) : "";
      wx.showToast({ title: i18n.format(this.data.t.imported, { n: courses.length, extra }), icon: "success", duration: 2000 });
      setTimeout(() => wx.navigateBack(), 1200);
    } catch (e) {
      wx.showModal({
        title: this.data.t.parseFailed,
        content: i18n.safeError(e.message, this.data.t.retrySteps, this.data.isEn ? "en" : "zh"),
        showCancel: false,
      });
    }
  },
});
