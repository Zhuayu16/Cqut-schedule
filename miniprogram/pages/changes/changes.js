const store = require("../../utils/store");
const { displayItems } = require("../../utils/courseChanges");
const i18n = require("../../utils/i18n");
Page({
  data: { isEn: false, items: [], at: "", termLabel: "", hasCalendarRecords: false },
  onLoad(options) { this.termLabel = options.term || ""; },
  onShow() {
    require("../../utils/theme").apply(this);
    const isEn = i18n.getLanguage() === "en";
    i18n.setNavigationTitle(isEn ? "Schedule changes" : "课表变动对比");
    const report = store.getCourseChanges();
    const visible = report && (!this.termLabel || report.termLabel === this.termLabel) ? report : null;
    this.reportAt = visible && visible.at;
    let hasCalendarRecords = false;
    try { hasCalendarRecords = require("../../utils/calendarRecords").read().some((r) => r.termLabel === (visible && visible.termLabel)); } catch (e) { /* 日历提示不影响变动查看 */ }
    this.setData({ isEn, hasCalendarRecords, items: displayItems(visible, isEn), termLabel: visible ? visible.termLabel : this.termLabel,
      at: visible && visible.at ? new Date(visible.at).toLocaleString(isEn ? "en-GB" : "zh-CN", { hour12: false }) : "" });
  },
  goCalendar() { wx.navigateTo({ url: "/pages/calendar/calendar" }); },
  acknowledge() {
    const current = store.getCourseChanges();
    if (current && current.at === this.reportAt) store.clearCourseChanges();
    wx.navigateBack();
  },
});
