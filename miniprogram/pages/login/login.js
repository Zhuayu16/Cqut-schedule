const store = require("../../utils/store");
const syncUtil = require("../../utils/sync");
const i18n = require("../../utils/i18n");
const loginEntry = require("../../utils/loginEntry");
const campusSession = require("../../utils/campusSession");

Page({
  data: {
    progress: 0,
    stage: "",
    yhm: "",
    password: "",
    showPwd: false,
    hasSaved: false,
    agreed: false,
    syncing: false,
    cloudReady: false,
    ready: false,
    campusOnly: false,
    campusError: "",
    isEn: false,
    t: i18n.section("login", "zh"),
  },

  toggleAgree() {
    this.setData({ agreed: !this.data.agreed });
  },

  openServiceAgreement() {
    wx.navigateTo({ url: "/pages/legal/legal?type=service" });
  },

  openPrivacyPolicy() {
    wx.navigateTo({ url: "/pages/legal/legal?type=privacy" });
  },

  onLoad(options) {
    // 进来就把卡死的状态清掉（上次异常退出可能留下 syncing=true）
    this.completed = false;
    this.syncingSince = 0;
    this.setData({ syncing: false, progress: 0, stage: "" });
    if (!loginEntry.enter(this)) {
      wx.navigateBack();
      return;
    }
    this.isEntryPage = getCurrentPages().length === 1;
    const campusOnly = !!(options && options.mode === "campus");
    const cred = store.getCredentials();
    if (this.isEntryPage && !campusOnly &&
        ((cred && cred.yhm && cred.password) || (function () { try { return require("../../lib/zxl/auth").isSignedIn(); } catch (e) { return false; } })())) {
      wx.switchTab({
        url: "/pages/index/index",
        fail: () => this.showForm(cred, campusOnly),
      });
      return;
    }
    this.showForm(cred, campusOnly);
  },

  showForm(cred, campusOnly) {
    require("../../utils/theme").apply(this);
    this.applyLanguage();
    this.setData({
      ready: true,
      cloudReady: getApp().cloudReady,
      yhm: cred ? cred.yhm : "",
      password: cred ? cred.password || "" : "",
      hasSaved: !!cred,
      campusOnly,
    });
  },

  onShow() {
    if (!this.data.ready) return;
    require("../../utils/theme").apply(this);
    this.applyLanguage();
  },

  onUnload() {
    loginEntry.leave(this);
  },

  applyLanguage() {
    const lang = i18n.getLanguage();
    const t = i18n.section("login", lang);
    this.setData({ isEn: lang === "en", t });
    i18n.setNavigationTitle(lang === "en" ? "Sign in" : "登录");
  },

  onInput(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },

  clearYhm() {
    this.setData({ yhm: "" });
  },

  togglePwd() {
    this.setData({ showPwd: !this.data.showPwd });
  },

  continueWithoutLogin() {
    if (this.data.syncing) return;
    this.setData({ password: "" });
    if (this.isEntryPage) {
      wx.switchTab({ url: "/pages/index/index" });
      return;
    }
    wx.navigateBack({ fail: () => wx.switchTab({ url: "/pages/index/index" }) });
  },

  // 进度：文字 + 百分比（模板里画进度条）
  setStage(text, percent) {
    this.setData({ stage: text || "", progress: Math.max(0, Math.min(100, percent || 0)) });
  },

  async signInCampus(yhm, password, forceRelogin) {
    const auth = require("../../lib/zxl/auth");
    if (auth.isSignedIn()) {
      const account = require("../../lib/zxl/account");
      if (!forceRelogin && account.accountKey() === account.accountKeyOf(yhm)) return true;
      await auth.logout(false);
    }
    const failure = await auth.signIn(yhm, password);
    if (!failure && auth.isSignedIn()) {
      require("../../lib/zxl/gate").exitGuest();
      return true;
    }
    this.setData({ campusError: failure ? failure.message : (this.data.isEn ? "Campus service sign-in failed." : "校园服务登录失败。") });
    return false;
  },

  clearSaved() {
    store.clearCredentials();
    campusSession.pauseAutoBridge();
    this.setData({ password: "", hasSaved: false });
    wx.showToast({ title: this.data.t.cleared, icon: "none" });
  },

  async continueCampusOnly(yhm, password) {
    const { isEn, t, campusOnly } = this.data;
    this.setData({ syncing: true, campusError: "" });
    let signedIn = false;
    let message;
    try {
      this.setStage("正在登录校园服务", 30);
      signedIn = await this.signInCampus(yhm, password);
      if (!signedIn) return;
      campusSession.resetBridge();
      const existing = store.getCredentials();
      store.saveCredentials({
        yhm,
        password,
        accountType: (existing && existing.yhm === yhm && existing.accountType) || "STUDENT",
        campusAuthorized: true,
      });
      this.setData({ hasSaved: true });

      // 课表由 /schedule 在课表页自动同步（带进度条），这里不再依赖云函数
      this.completed = true;
      this.setStage("登录成功", 100);
      wx.showToast({ title: isEn ? "Signed in" : "登录成功", icon: "none", duration: 1000 });
      setTimeout(() => wx.reLaunch({ url: "/pages/index/index", fail: () => wx.navigateBack() }), 700);
      return;
    } catch (error) {
      message = signedIn ? syncUtil.cloudErrorMessage(error, isEn) : t.syncFailed;
    } finally {
      this.syncingSince = 0;
      this.setData({ syncing: false, progress: 0, stage: "" });
    }
    if (message) {
      const prefix = signedIn ? (isEn ? "Campus services signed in. " : "校园服务已登录。") : "";
      this.setData({ campusError: prefix + message });
    }
  },

  async doSync() {
    const { password, syncing, agreed } = this.data;
    const yhm = this.data.yhm.trim();
    const nowMs = Date.now();
    if (syncing && this.syncingSince && nowMs - this.syncingSince > 45000) {
      this.setData({ syncing: false });
      wx.showToast({ title: "上次请求已超时，已为你重置", icon: "none" });
    } else if (syncing) {
      wx.showToast({ title: "正在登录中，请稍候", icon: "none" });
      return;
    }
    if (this.completed) return;
    if (!agreed) {
      wx.showToast({ title: this.data.t.agreeFirst, icon: "none" });
      return;
    }
    if (!yhm || !password) {
      wx.showToast({ title: this.data.t.enterCredentials, icon: "none" });
      return;
    }

    this.syncingSince = Date.now();
    this.setData({ syncing: true, campusError: "", progress: 10, stage: "正在校验账号" });

    let synced = 0;
    let syncErr = "";
    let accountType = "STUDENT";
    let connected = false;

    // ① 教务课表：原 syncCloud 链路 —— 一次取整学期，整理后写入本机
    if (syncUtil.isCloudReady()) {
      try {
        this.setStage("正在从教务同步整学期课表", 30);
        const term = store.getSettings().term || require("../../utils/schedule").currentTerm();
        const r = await syncUtil.syncFullTimetable({ yhm, password }, term);
        if (r && r.courses && r.courses.length) {
          synced = r.courses.length;
          accountType = r.accountType || "STUDENT";
        } else if (r && r.courses) {
          syncErr = this.data.t.noCourses || "本学期暂无课表数据";
        } else {
          syncErr = i18n.safeError((r && r.error) || "", this.data.t.syncFailed, this.data.isEn ? "en" : "zh");
        }
      } catch (e) {
        syncErr = syncUtil.cloudErrorMessage(e, this.data.isEn);
      }
    } else {
      syncErr = "云函数未就绪";
    }

    // ② 校园服务登录（付款 / 二课 / 工作 / 服务）
    try {
      this.setStage("正在登录校园服务", 65);
      connected = await this.signInCampus(yhm, password);
    } catch (e) {
      connected = false;
    }

    // 两边都没成 → 停下并显示原因
    if (!connected && !synced) {
      this.syncingSince = 0;
      const msg = this.data.campusError || syncErr || this.data.t.syncFailed;
      this.setData({ syncing: false, progress: 0, stage: "", campusError: msg });
      wx.showToast({ title: msg, icon: "none", duration: 2500 });
      return;
    }

    // ③ 记住账号密码
    const existing = store.getCredentials();
    store.saveCredentials({
      yhm,
      password,
      accountType: (existing && existing.yhm === yhm && existing.accountType) || accountType,
      campusAuthorized: connected === true,
    });
    this.setData({ hasSaved: true });
    if (connected) campusSession.resetBridge();

    // 只有真的拿到课表才算「本次启动已同步」；否则首页 autoSync 会自动重试
    getApp().autoSyncDone = synced > 0;
    this.completed = true;
    this.setStage("登录成功", 100);
    this.setData({ password: "" });

    let tip;
    if (synced && connected) tip = i18n.format(this.data.t.successCount, { n: synced });
    else if (synced) tip = "课表已同步（校园服务未登录）";
    else tip = "登录成功，课表同步失败，正在重试";
    wx.showToast({ title: tip, icon: "none", duration: 1400 });
    setTimeout(() => wx.reLaunch({ url: "/pages/index/index", fail: () => wx.navigateBack() }), 900);
  },

  goImport() {
    wx.navigateTo({ url: "/pages/import/import" });
  },
});
