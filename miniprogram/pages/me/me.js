const store = require("../../utils/store");
const i18n = require("../../utils/i18n");
const syncUtil = require("../../utils/sync");
const auth = require("../../lib/zxl/auth");
const campusSession = require("../../utils/campusSession");

const VERSION = "V2.0.0";
const GITHUB = "https://github.com/Zhuayu16";

Page({
  data: {
    bound: false,
    lastSyncLabel: "",
    courseCount: 0,
    bindingLabel: "",
    version: VERSION,
    canLogout: false,
    supportOpen: false,
    supportImageFailed: false,
    isEn: false,
    t: i18n.section("me", "zh"),
  },

  onShow() {
    require("../../utils/theme").apply(this);
    this.applyLanguage();
    this.refresh();
  },

  applyLanguage(language) {
    const lang = language || i18n.getLanguage();
    const t = i18n.section("me", lang);
    this.setData({ isEn: lang === "en", t });
    i18n.setNavigationTitle(t.title);
  },

  onLanguageChange(e) {
    const language = e.detail.value ? "en" : "zh";
    store.setLanguage(language);
    this.applyLanguage(language);
    this.refresh();
    wx.showToast({ title: language === "en" ? this.data.t.switchedEn : this.data.t.switchedZh, icon: "none" });
  },

  refresh() {
    const cred = store.getCredentials();
    const last = store.getLastSync();
    const settings = store.getSettings();
    const courses = store.getDisplayCoursesForTerm(settings.term && settings.term.label);
    this.setData({
      bound: !!cred,
      canLogout: !!cred || auth.isSignedIn(),
      bindingLabel: cred
        ? ((cred.accountType === "TEACHER" ? this.data.t.boundTeacher : this.data.t.boundStudent))
        : this.data.t.unbound,
      lastSyncLabel: last
        ? new Date(last.at).toLocaleString(this.data.isEn ? "en-GB" : "zh-CN", { hour12: false }) +
          (last.via === "import" ? (this.data.isEn ? " (imported)" : "（导入）") : "")
        : this.data.t.never,
      courseCount: courses.length,
    });
  },

  async goSync() {
    if (this.syncingTimetable) return;
    const cred = store.getCredentials();
    if (!cred || !cred.yhm || !cred.password) {
      require("../../utils/loginEntry").open();
      return;
    }
    if (!syncUtil.isCloudReady()) {
      wx.showToast({ title: syncUtil.cloudErrorMessage(null, this.data.isEn), icon: "none" });
      return;
    }

    this.syncingTimetable = true;
    wx.showLoading({ title: this.data.isEn ? "Syncing timetable" : "正在同步课表" });
    let message;
    try {
      const term = store.getSettings().term || require("../../utils/schedule").currentTerm();
      const { courses, error, accountType } = await syncUtil.syncFullTimetable(cred, term);
      const t = i18n.section("index", this.data.isEn ? "en" : "zh");
      if (courses && courses.length) {
        const current = store.getCredentials();
        if (current && current.yhm === cred.yhm && current.password === cred.password) {
          store.saveCredentials({ ...current, accountType });
        }
        this.refresh();
        message = i18n.format(t.syncedCourses, { n: courses.length });
      } else {
        message = courses ? t.noCourses : i18n.safeError(error, t.syncFailed, this.data.isEn ? "en" : "zh");
      }
    } catch (error) {
      message = syncUtil.cloudErrorMessage(error, this.data.isEn);
    } finally {
      this.syncingTimetable = false;
      wx.hideLoading();
    }
    wx.showToast({ title: message, icon: "none" });
  },

  goImport() {
    wx.navigateTo({ url: "/pages/import/import" });
  },

  goFeedback() {
    wx.navigateTo({ url: "/pages/feedback/feedback" });
  },

  goReminder() {
    wx.navigateTo({ url: "/pages/reminder/reminder" });
  },

  goCalendar() { wx.navigateTo({ url: "/pages/calendar/calendar" }); },

  goSecondClass() { wx.switchTab({ url: "/pages/second/second" }); },

  openServiceAgreement() {
    wx.navigateTo({ url: "/pages/legal/legal?type=service" });
  },

  openPrivacyPolicy() {
    wx.navigateTo({ url: "/pages/legal/legal?type=privacy" });
  },

  copyContact() {
    wx.setClipboardData({
      data: "huayuzhou@foxmail.com",
      success: () => wx.showToast({ title: this.data.t.emailCopied, icon: "none" }),
    });
  },

  copyGithub() {
    wx.setClipboardData({
      data: GITHUB,
      success: () => wx.showToast({ title: this.data.isEn ? "GitHub link copied" : "已复制 GitHub 链接", icon: "none" }),
    });
  },

  previewSupportCode() {
    this.setData({ supportOpen: true, supportImageFailed: false });
  },

  closeSupportCode() {
    this.setData({ supportOpen: false });
  },

  onSupportImageError() {
    this.setData({ supportImageFailed: true });
  },

  noop() {},

  logout() {
    const en = this.data.isEn;
    wx.showModal({
      title: en ? "Sign out?" : "退出登录？",
      content: en ? "Saved credentials will be cleared. Your timetable stays on this device."
        : "将清除本机保存的账号密码和校园登录会话，已保存的课表会保留。",
      confirmText: en ? "Sign out" : "退出登录",
      cancelText: this.data.t.cancel,
      success: ({ confirm }) => {
        if (!confirm) return;
        campusSession.pauseAutoBridge();
        auth.clearSession(true);
        store.clearCredentials();
        if (store.getCredentials()) {
          wx.showToast({ title: en ? "Could not clear saved credentials" : "本机凭据清除失败，请重试", icon: "none" });
          return;
        }
        getApp().autoSyncDone = true;
        wx.reLaunch({ url: "/pages/login/login" });
      },
    });
  },

  /** 重置当前设备上的小程序数据，不触及云端提醒和反馈。 */
  resetApp() {
    wx.showModal({
      title: this.data.t.resetTitle,
      content: this.data.t.resetContent,
      confirmText: this.data.t.resetButton,
      cancelText: this.data.t.cancel,
      confirmColor: "#d1242f",
      success: (r) => {
        if (!r.confirm) return;
        if (!store.resetLocalData()) {
          wx.showToast({ title: this.data.t.resetFailed, icon: "none" });
          return;
        }
        auth.clearSession(true);
        campusSession.pauseAutoBridge();
        getApp().autoSyncDone = true;
        wx.reLaunch({ url: "/pages/login/login" });
      },
    });
  },
});
