const store = require("../../utils/store");
const calendar = require("../../utils/calendar");
const records = require("../../utils/calendarRecords");
const i18n = require("../../utils/i18n");
Page({
  data: { isEn: false, rangeIndex: 0, rangeLabels: [], rows: [], staleRows: [], count: 0, busy: false, progress: "", error: "" },
  onShow() {
    require("../../utils/theme").apply(this);
    const isEn = i18n.getLanguage() === "en";
    this.setData({ isEn, rangeLabels: isEn ? ["Next 7 days", "Next 30 days"] : ["未来 7 天", "未来 30 天"] });
    i18n.setNavigationTitle(isEn ? "Calendar reminders" : "手机日历提醒");
    this.refresh();
  },
  changeRange(e) { if (!this.data.busy) { this.setData({ rangeIndex: Number(e.detail.value) === 1 ? 1 : 0 }); this.refresh(); } },
  refresh() {
    try {
      const settings = store.getSettings();
      this.termLabel = (settings.term || {}).label || store.getCourseTerm();
      const options = Object.assign({}, settings, { termLabel: this.termLabel,
        courses: store.getDisplayCoursesForTerm(this.termLabel), exams: store.getExams().filter((e) => !e.termLabel || e.termLabel === this.termLabel) });
      this.events = calendar.buildEvents(Object.assign({}, options, { daysAhead: this.data.rangeIndex ? 30 : 7 }));
      const all = calendar.buildEvents(Object.assign({}, options, { daysAhead: 200 }));
      this.staleRecords = records.stale(all, this.termLabel);
      const format = (e) => `${new Date(e.startTime * 1000).toLocaleString(this.data.isEn ? "en-GB" : "zh-CN", { hour12: false })} · ${e.location || "—"}`;
      const rows = this.events.map((event) => ({ key: calendar.eventKey(event), title: event.title, detail: format(event), state: (records.status(event) || {}).status || "new",
        alarmLabel: event.alarm ? (this.data.isEn ? `${event.alarmOffset / 60} min before` : `提前 ${event.alarmOffset / 60} 分钟提醒`) : (this.data.isEn ? "No alarm for this entry" : "此日程不重复设置提醒") }));
      this.setData({ rows, count: rows.filter((r) => r.state === "new").length, error: "",
        staleRows: this.staleRecords.map((r) => ({ key: r.key, title: r.event.title, detail: format(r.event) })) });
    } catch (e) { this.setData({ error: this.data.isEn ? "Could not read calendar records. Try again." : "读取日历记录失败，请重试。", count: 0 }); }
  },
  async importEvents() {
    if (this.data.busy) return;
    if (typeof wx.addPhoneCalendar !== "function") return wx.showToast({ title: this.data.isEn ? "Unsupported device" : "当前设备不支持写入日历", icon: "none" });
    this.refresh();
    if (this.data.error || !this.data.count) return;
    if (this.data.staleRows.length) return wx.showModal({ title: this.data.isEn ? "Review old entries" : "请先处理旧日历事项", content: this.data.isEn ? "Remove outdated entries in your phone calendar, then confirm below." : "课表或提醒时间有变化，请先在手机日历删除下方列出的旧事项，再点确认清理记录。", showCancel: false });
    this.setData({ busy: true });
    try {
      const answer = await new Promise((resolve) => wx.showModal({ title: this.data.isEn ? "Add calendar reminders" : "添加手机日历提醒",
        content: this.data.isEn ? `${this.data.count} new entries. The system may ask for confirmation for each entry. Cancel stops the batch. Notifications require phone permissions.` : `将添加 ${this.data.count} 条新日程，逐项写入，系统可能多次要求确认；中途取消会停止。请开启手机日历通知。`, success: resolve, fail: () => resolve({ confirm: false }) }));
      if (!answer.confirm) return;
      const pending = this.events.filter((e) => !records.status(e));
      let added = 0;
      for (const event of pending) {
        this.setData({ progress: `${added}/${pending.length}` });
        const result = await records.add(event, this.termLabel);
        if (result.added) added++;
      }
      this.setData({ progress: this.data.isEn ? `Added ${added}` : `已添加 ${added} 条` });
    } catch (e) {
      this.setData({ error: this.data.isEn ? "Stopped: cancelled, denied or failed. Successful entries are kept. Check the phone calendar before retrying unknown entries." : "已停止：操作取消、权限未允许或写入失败。已成功的条目会保留；结果待确认的条目请先检查手机日历。" });
    } finally {
      const error = this.data.error;
      this.setData({ busy: false }); this.refresh();
      if (error) this.setData({ error });
    }
  },
  clearStale() {
    if (this.data.busy || !this.staleRecords.length) return;
    wx.showModal({ title: this.data.isEn ? "Have you removed old entries?" : "已在手机日历删除旧事项？",
      content: this.data.isEn ? "This only clears local tracking, not phone calendar entries. Confirm only after manual removal." : "此按钮只清除本机添加记录，不会删除手机日历。请确认已经手动删除列出的旧日程，避免重复提醒。",
      success: (r) => { if (!r.confirm) return; try { records.forget(this.staleRecords.map((v) => v.key)); this.refresh(); } catch (e) { wx.showToast({ title: this.data.isEn ? "Failed" : "清理记录失败", icon: "none" }); } } });
  },
  clearUncertain(e) {
    if (this.data.busy) return;
    const key = e.currentTarget.dataset.key;
    const row = this.data.rows.find((r) => r.key === key && r.state === "pending");
    if (!row) return;
    wx.showModal({ title: this.data.isEn ? "Check phone calendar first" : "请先检查手机日历",
      content: this.data.isEn ? "If the entry exists, remove it first. Confirm only when it is absent. This clears tracking so you can retry; it does not delete calendar entries." : "若手机日历中存在该事项，请先删除。确认已无该事项后，才可清理本机记录并重新添加；此操作不会删除日历。",
      success: (r) => { if (!r.confirm) return; try { records.forget([key]); this.refresh(); } catch (e) { wx.showToast({ title: this.data.isEn ? "Failed" : "清理失败", icon: "none" }); } } });
  },
});
