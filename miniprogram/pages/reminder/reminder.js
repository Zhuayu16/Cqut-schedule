const config = require("../../config");
const reminder = require("../../utils/reminder");
const schedule = require("../../utils/schedule");
const store = require("../../utils/store");
const i18n = require("../../utils/i18n");

const LEAD_OPTIONS = [5, 10, 15, 20, 30, 45, 60, 90, 120];

Page({
  data: {
    configured: false, longTerm: false, templateChecked: false, senderReady: false, refreshing: false, testing: false,
    campusLabel: "两江校区", plans: [], preview: [], leadLabels: [],
    classLeadIndex: 4, roomLeadIndex: 1, subscribing: false, cancelling: false,
    active: false, nextDueLabel: "", statusLabel: "", lastError: "", serviceError: "", lastSentLabel: "",
    isEn: false, t: i18n.section("reminder", "zh"),
  },

  onShow() {
    require("../../utils/theme").apply(this);
    this.applyLanguage();
    this.refreshPlan();
    this.refreshCloudStatus();
  },

  goCalendar() { wx.navigateTo({ url: "/pages/calendar/calendar" }); },

  applyLanguage() {
    const lang = i18n.getLanguage();
    const t = i18n.section("reminder", lang);
    this.setData({
      isEn: lang === "en", t,
      leadLabels: LEAD_OPTIONS.map((minutes) => lang === "en" ? `${minutes} min` : `${minutes} 分钟`),
    });
    i18n.setNavigationTitle(t.title);
  },

  buildPlan(daysAhead) {
    const settings = store.getSettings();
    return reminder.buildReminderPlan({
      courses: store.getDisplayCoursesForTerm(settings.term && settings.term.label),
      termStart: settings.termStart,
      termLabel: (settings.term && settings.term.label) || store.getCourseTerm() || schedule.currentTerm().label,
      weekTotal: settings.weekTotal,
      campus: settings.campus,
      daysAhead,
      classLeadMinutes: settings.classLeadMinutes,
      roomLeadMinutes: settings.roomLeadMinutes,
    });
  },

  refreshPlan() {
    const settings = store.getSettings();
    const campus = settings.campus === "huaxi" ? "huaxi" : "liangjiang";
    const plans = this.buildPlan(30);
    this.setData({
      configured: !!config.SUBSCRIBE_TEMPLATE_ID && config.SUBSCRIBE_TEMPLATE_ID !== "YOUR_SUBSCRIBE_TEMPLATE_ID",
      campusLabel: campus === "huaxi" ? this.data.t.huaxiCampus : this.data.t.liangjiangCampus,
      classLeadIndex: leadIndex(settings.classLeadMinutes, 30),
      roomLeadIndex: leadIndex(settings.roomLeadMinutes, 10),
      plans,
      preview: plans.slice(0, 5).map((item) => Object.assign({}, item, {
        classLabel: formatDateTime(item.classAt, this.data.isEn),
        remindLabel: formatDateTime(item.dueAt, this.data.isEn),
        displayNote: this.data.isEn && item.kind === "room_change"
          ? String(item.note || "").replace(/^连堂教室变更：/, "Room change: ") : item.note,
      })),
    });
  },

  onClassLeadChange(event) { this.saveLead("classLeadMinutes", event.detail.value); },
  onRoomLeadChange(event) { this.saveLead("roomLeadMinutes", event.detail.value); },

  saveLead(key, value) {
    const index = Number(value);
    if (!Number.isInteger(index) || index < 0 || index >= LEAD_OPTIONS.length) return;
    const settings = store.getSettings();
    settings[key] = LEAD_OPTIONS[index];
    store.saveSettings(settings);
    this.refreshPlan();
  },

  async refreshCloudStatus() {
    const requestId = this.statusRequestId = (this.statusRequestId || 0) + 1;
    this.setData({ refreshing: true, templateChecked: false, longTerm: false, senderReady: false,
      serviceError: "", lastError: "", lastSentLabel: "", statusLabel: this.data.t.checking });
    if (!this.data.configured || !getApp().cloudReady) {
      this.setData({ statusLabel: this.data.t.serviceUnavailable, active: false, nextDueLabel: "", refreshing: false });
      return;
    }
    try {
      const read = (name, action) => wx.cloud.callFunction({ name, data: { action } }).catch(() => ({ result: { errCode: 5100 } }));
      const [templateResponse, statusResponse, healthResponse] = await Promise.all([
        read("reminderSave", "templateInfo"), read("reminderSave", "status"), read("reminderDispatch", "health"),
      ]);
      if (requestId !== this.statusRequestId) return;
      const template = templateResponse.result || {};
      const status = statusResponse.result || {};
      const health = healthResponse.result || {};
      const longTerm = template.errCode === 0 && template.templateType === 3;
      const templateChecked = template.errCode === 0 && [2, 3].includes(template.templateType);
      const senderReady = health.errCode === 0 && health.senderReady === true && health.templateId === config.SUBSCRIBE_TEMPLATE_ID;
      const active = status.errCode === 0 && !!status.active;
      const dispatcherAt = Number(status.dispatcherAt) || 0;
      this.setData({
        longTerm, templateChecked, senderReady, active,
        nextDueLabel: active && status.nextDueAt ? formatDateTime(status.nextDueAt, this.data.isEn) : "",
        statusLabel: status.errCode !== 0 ? this.data.t.statusUnavailable
          : !templateChecked ? this.data.t.templateUnavailable
            : !longTerm ? this.data.t.continuousUnavailable
              : !senderReady ? this.data.t.serviceUnavailable
                : !dispatcherAt || Date.now() - dispatcherAt > 15 * 60000 ? this.data.t.dispatcherUnconfirmed
                  : active ? this.data.t.active : this.data.t.inactive,
        serviceError: !senderReady ? formatSendError(health.errCode || 5100, "", this.data.isEn) : "",
        lastError: status.lastErrorMessage && status.lastErrorAt ? `${formatDateTime(status.lastErrorAt, this.data.isEn)} · ${formatSendError(status.lastErrorCode, status.lastErrorMessage, this.data.isEn)}` : "",
        lastSentLabel: status.lastSentAt ? formatDateTime(status.lastSentAt, this.data.isEn) : "",
      });
    } catch (error) {
      if (requestId === this.statusRequestId) this.setData({ statusLabel: this.data.t.statusUnavailable, active: false, nextDueLabel: "" });
    } finally {
      if (requestId === this.statusRequestId) this.setData({ refreshing: false });
    }
  },

  sendTest() {
    if (this.data.testing || !this.data.senderReady || !this.data.templateChecked) return;
    this.setData({ testing: true });
    wx.requestSubscribeMessage({
      tmplIds: [config.SUBSCRIBE_TEMPLATE_ID],
      success: async (result) => {
        try {
          if (!["accept", "acceptWithAudio"].includes(result[config.SUBSCRIBE_TEMPLATE_ID])) {
            wx.showToast({ title: this.data.t.denied, icon: "none" });
            return;
          }
          const response = await wx.cloud.callFunction({ name: "reminderDispatch", data: { action: "test" } });
          const sent = response.result || {};
          wx.showModal({ title: this.data.t.testTitle, showCancel: false,
            content: sent.errCode === 0 ? this.data.t.testAccepted : formatSendError(sent.errCode, "", this.data.isEn) });
        } catch (e) { wx.showToast({ title: this.data.t.serviceUnavailable, icon: "none" }); }
        finally { this.setData({ testing: false }); }
      },
      fail: () => { this.setData({ testing: false }); wx.showToast({ title: this.data.t.subscribeFailed, icon: "none" }); },
    });
  },

  subscribe() {
    if (this.data.subscribing) return;
    if (!this.data.configured || !this.data.templateChecked || !this.data.longTerm || !this.data.senderReady || !getApp().cloudReady) {
      wx.showToast({ title: this.data.t.serviceUnavailable, icon: "none" });
      return;
    }
    const plans = this.buildPlan(200);
    if (!plans.length) {
      wx.showToast({ title: this.data.t.none, icon: "none" });
      return;
    }
    this.setData({ subscribing: true });
    wx.requestSubscribeMessage({
      tmplIds: [config.SUBSCRIBE_TEMPLATE_ID],
      success: async (result) => {
        try {
          const decision = result[config.SUBSCRIBE_TEMPLATE_ID];
          if (decision !== "accept" && decision !== "acceptWithAudio") {
            wx.showToast({ title: this.data.t.denied, icon: "none" });
            return;
          }
          const revision = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
          for (let offset = 0; offset < plans.length; offset += 40) {
            const response = await wx.cloud.callFunction({
              name: "reminderSave", data: { reminders: plans.slice(offset, offset + 40), revision },
            });
            const saved = response.result || {};
            if (saved.errCode !== 0) throw new Error(saved.errMsg || this.data.t.saveFailed);
          }
          wx.showToast({ title: this.data.t.enabled, icon: "success" });
          await this.refreshCloudStatus();
        } catch (error) {
          try { await wx.cloud.callFunction({ name: "reminderSave", data: { action: "cancel" } }); } catch (e) { /* 保留原始错误 */ }
          wx.showToast({ title: i18n.safeError(error.message, this.data.t.saveFailed, this.data.isEn ? "en" : "zh"), icon: "none" });
          await this.refreshCloudStatus();
        } finally { this.setData({ subscribing: false }); }
      },
      fail: (error) => {
        this.setData({ subscribing: false });
        wx.showToast({ title: i18n.safeError(error.errMsg, this.data.t.subscribeFailed, this.data.isEn ? "en" : "zh"), icon: "none" });
      },
    });
  },

  cancelSubscription() {
    if (this.data.cancelling || !this.data.active) return;
    wx.showModal({
      title: this.data.t.cancelTitle, content: this.data.t.cancelConfirm,
      success: async (answer) => {
        if (!answer.confirm) return;
        this.setData({ cancelling: true });
        try {
          const response = await wx.cloud.callFunction({ name: "reminderSave", data: { action: "cancel" } });
          if (!response.result || response.result.errCode !== 0) throw new Error(this.data.t.cancelFailed);
          await this.refreshCloudStatus();
          wx.showToast({ title: this.data.t.cancelled, icon: "success" });
        } catch (error) {
          wx.showToast({ title: this.data.t.cancelFailed, icon: "none" });
        } finally { this.setData({ cancelling: false }); }
      },
    });
  },
});

function leadIndex(value, fallback) {
  const index = LEAD_OPTIONS.indexOf(Number(value || fallback));
  return index >= 0 ? index : LEAD_OPTIONS.indexOf(fallback);
}

function formatDateTime(value, isEn) {
  if (!isEn) return reminder.formatDateTime(value);
  const date = new Date(value);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatSendError(code, message, isEn) {
  if (code === 43101) return isEn ? "No subscription permission remains." : "微信订阅次数已用完；一次性模板需重新授权。";
  if (code === 47003) return isEn ? "Template fields do not match. Contact the developer." : "消息模板字段不匹配，请联系开发者。";
  if (code === -501001 && /invalid wx openapi access_token/i.test(message)) {
    return isEn ? "WeChat delivery credentials were invalid." : "微信发送凭证失效，消息未成功发送。";
  }
  if (code === 5200) return isEn ? "The developer must configure the scheduled delivery service." : "定时发送服务尚未配置，请联系开发者。";
  if (code === 5100) return isEn ? "Unable to verify the delivery service. Tap Recheck." : "暂时无法核实发送服务，请点击重新检查。";
  if ([5201, 40001, 40014, 40013, 40125, 40164, 42001].includes(code)) return isEn ? "WeChat delivery authentication failed. Contact the developer." : "微信发送认证失败，请联系开发者核对配置。";
  if (code === 5202) return isEn ? "WeChat delivery status is unavailable. Try later." : "微信接口连接异常，请稍后重新检查。";
  return isEn ? `Last send failed (${code || "unknown"}): ${message}` : `最近一次发送失败（${code || "未知"}）：${message}`;
}
