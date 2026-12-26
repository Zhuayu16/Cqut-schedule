const i18n = require("../../utils/i18n");
const store = require("../../utils/store");
const schedule = require("../../utils/schedule");

const IMAGE = "/assets/autumn-2026-teaching-calendar.jpg";

Page({
  onShow() { require("../../utils/theme").apply(this); },
  data: {
    isEn: false,
    image: IMAGE,
    previewOpen: false,
    changeCount: 0,
  },

  onLoad() {
    const isEn = i18n.getLanguage() === "en";
    const report = store.getCourseChanges();
    this.report = report && report.termLabel === "2026-2027-1" ? report : null;
    this.setData({ isEn, changeCount: this.report ? Number(this.report.total) || 0 : 0 });
    i18n.setNavigationTitle(isEn ? "Holiday Class Adjustments" : "国庆调假安排");
  },

  openImage() {
    this.setData({ previewOpen: true });
  },

  closeImage() {
    this.setData({ previewOpen: false });
  },

  noop() {},

  openSyncedChanges() {
    if (!this.report) return;
    wx.showModal({
      title: this.data.isEn ? "Synced timetable changes" : "教务课表同步变动",
      content: changeDetails(this.report, this.data.isEn),
      showCancel: false,
      confirmText: this.data.isEn ? "Done" : "知道了",
    });
  },
});

function changeDetails(report, isEn) {
  const days = isEn ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : schedule.DAY_LABELS;
  const time = (course) => `${days[course.day - 1] || ""} ${isEn ? "P" : "第"}${course.start}-${course.start + course.count - 1}${isEn ? "" : "节"}`;
  const lines = (report.items || []).slice(0, 6).map((item) => {
    if (item.type === "added") return `${isEn ? "New" : "新增"}｜${item.after.name}\n${time(item.after)} · ${item.after.place || "—"}`;
    if (item.type === "removed") return `${isEn ? "Removed" : "取消"}｜${item.before.name}\n${time(item.before)} · ${item.before.place || "—"}`;
    const before = item.before;
    const after = item.after;
    const changes = [];
    if (item.fields.includes("time")) changes.push(`${time(before)} → ${time(after)}`);
    if (item.fields.includes("place")) changes.push(`${before.place || "—"} → ${after.place || "—"}`);
    if (item.fields.includes("teacher")) changes.push(`${before.teacher || "—"} → ${after.teacher || "—"}`);
    if (item.fields.includes("weeks")) changes.push(`${isEn ? "Weeks" : "周次"} ${(before.weeks || []).join(",")} → ${(after.weeks || []).join(",")}`);
    return `${isEn ? "Changed" : "调整"}｜${after.name}\n${changes.join("；")}`;
  });
  const remaining = Math.max(0, Number(report.total) - lines.length);
  if (remaining) lines.push(isEn ? `${remaining} more change(s)` : `另有 ${remaining} 项变动`);
  return lines.join("\n\n");
}
