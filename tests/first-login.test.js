const assert = require("assert");
const fs = require("fs");
const path = require("path");

const store = require("../miniprogram/utils/store");
const i18n = require("../miniprogram/utils/i18n");
const sample = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "yh_course_sample.json"), "utf8"));

async function main() {
  const storage = {};
  const events = [];
  let timer;
  let modal;
  const app = { cloudReady: true, autoSyncDone: false };
  const previous = { wx: global.wx, Page: global.Page, getApp: global.getApp, setTimeout: global.setTimeout };
  global.wx = {
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = value; },
    removeStorageSync: (key) => { delete storage[key]; },
    cloud: { callFunction: async () => ({ result: { errCode: 0, content: sample.content, accountType: "STUDENT" } }) },
    showToast: () => {},
    showModal: (options) => { modal = options; },
    reLaunch: (options) => { events.push(["reLaunch", options.url]); },
    navigateBack: () => { events.push(["navigateBack"]); },
  };
  global.getApp = () => app;
  global.setTimeout = (callback) => { timer = callback; return 1; };
  try {
    let loginPage;
    global.Page = (page) => { loginPage = page; };
    require("../miniprogram/pages/login/login.js");
    const campusLogins = [];
    const login = {
      ...loginPage,
      data: {
        yhm: "test", password: "test", agreed: true,
        syncing: false, isEn: false, t: i18n.section("login", "zh"),
      },
      setData(patch) { Object.assign(this.data, patch); },
      async signInCampus(yhm, password) {
        campusLogins.push({ yhm, password });
        return true;
      },
    };
    login.data.agreed = false;
    await loginPage.doSync.call(login);
    assert.deepStrictEqual(campusLogins, []);
    login.data.agreed = true;
    await loginPage.doSync.call(login);
    assert.strictEqual(store.getLastSync().via, "sync");
    assert.deepStrictEqual(store.getCredentials(), {
      yhm: "test", password: "test", accountType: "STUDENT", campusAuthorized: true,
    });
    assert.deepStrictEqual(campusLogins, [{ yhm: "test", password: "test" }]);
    assert.strictEqual(app.autoSyncDone, true);
    timer();
    assert.deepStrictEqual(events, [["reLaunch", "/pages/index/index"]]);

    let indexPage;
    global.Page = (page) => { indexPage = page; };
    require("../miniprogram/pages/index/index.js");
    const index = { data: { hasData: true, t: i18n.section("index", "zh") } };
    indexPage.showPullRefreshHintOnce.call(index);
    timer();
    assert.strictEqual(modal.title, "欢迎");
    assert.strictEqual(modal.content, "重理工课表全新改版上线！此小程序由周华禹独立开发运营，为让大家的校园生活更加便捷，如果觉得不错的话，欢迎分享给身边的人～");
    assert.strictEqual(store.hasSeenPullRefreshHint(), false);
    modal.success({ confirm: true });
    modal.complete();
    assert.strictEqual(store.hasSeenPullRefreshHint(), true);
    storage.cqut_pullRefreshHintVersion = 3; // 模拟已确认过上一版提示的用户。
    index.data.hasData = false; // 老用户当前学期无课也应看到说明。
    modal = null;
    timer = null;
    indexPage.showPullRefreshHintOnce.call(index);
    assert.strictEqual(typeof timer, "function");
    timer();
    assert.strictEqual(modal.title, "欢迎");
    modal.success({ confirm: true });
    modal.complete();
    timer = null;
    indexPage.showPullRefreshHintOnce.call(index);
    assert.strictEqual(timer, null);
    console.log("新版提示流程通过：新登录和已登录用户各弹一次，确认后不重复");

    const term = { xnm: "2026", xqm: "3", label: "2026-2027-1" };
    const timetable = Object.assign({}, indexPage, {
      term,
      week: 18,
      data: { ...indexPage.data },
      setData(patch) { Object.assign(this.data, patch); },
    });
    store.saveSettings({ term, termStart: "2026-09-14" });
    store.setCourses([{ name: "旧版单周缓存", weeks: [16], day: 1, start: 1, count: 1 }], term.label);
    store.setLastSync({ via: "zxl", termLabel: term.label, at: Date.now() });
    const requests = [];
    wx.cloud.callFunction = async (request) => {
      requests.push(request);
      return { result: { errCode: 0, content: sample.content, accountType: "STUDENT" } };
    };
    let stopped = false;
    wx.stopPullDownRefresh = () => { stopped = true; };
    const auth = require("../miniprogram/lib/zxl/auth");
    const previousSignInCheck = auth.isSignedIn;
    auth.isSignedIn = () => true; // 校园服务已登录也应走整学期教务同步
    try {
      timetable.render();
      assert.ok(timetable.data.days.every((day) => day.courses.length === 0));
      await timetable.onPullDownRefresh();
      assert.ok(stopped);
      assert.strictEqual(requests[0].name, "syncCloud");
      assert.strictEqual(requests[0].data.isWeek, "NO");
      assert.strictEqual(requests[0].data.week, 1);
      assert.strictEqual(requests[0].data.schoolYear, "2026-2027");
      assert.strictEqual(requests[0].data.term, "1");
      assert.strictEqual(timetable.data.week, 18);
      assert.ok(timetable.data.days.some((day) => day.courses.length > 0));
      timetable.week = 2;
      timetable.render();
      assert.ok(timetable.data.days.some((day) => day.courses.length > 0));

      let mePage;
      global.Page = (page) => { mePage = page; };
      require("../miniprogram/pages/me/me.js");
      wx.showLoading = () => {};
      wx.hideLoading = () => {};
      const me = Object.assign({}, mePage, {
        data: { ...mePage.data },
        setData(patch) { Object.assign(this.data, patch); },
      });
      await me.goSync();
      assert.strictEqual(requests[1].data.isWeek, "NO");
      assert.strictEqual(me.data.courseCount, store.getCoursesForTerm(term.label).length);

      app.autoSyncDone = false;
      store.setLastSync({ via: "zxl", termLabel: term.label, at: Date.now() });
      await timetable.autoSync();
      assert.strictEqual(requests[2].data.isWeek, "NO");
      assert.strictEqual(store.getLastSync().via, "sync");

      const saved = store.getCoursesForTerm(term.label);
      wx.cloud.callFunction = async () => ({ result: { errCode: 2004, errMsg: "请求失败" } });
      await timetable.onPullDownRefresh();
      assert.deepStrictEqual(store.getCoursesForTerm(term.label), saved);
      assert.ok(timetable.data.days.some((day) => day.courses.length > 0));
    } finally {
      auth.isSignedIn = previousSignInCheck;
    }
    console.log("登录、启动、下拉及设置均同步整学期课表；其他周正常渲染，失败时保留上次结果");

    store.resetLocalData();
    app.autoSyncDone = false;
    await timetable.autoSync();
    assert.strictEqual(app.autoSyncDone, false, "游客访问不消耗登录后的自动同步机会");
    const campusLogin = {
      ...loginPage,
      data: {
        ...loginPage.data,
        campusOnly: true, yhm: "test", password: "test", agreed: true,
      },
      setData(patch) { Object.assign(this.data, patch); },
      signInCampus: async () => true,
    };
    const eventCount = events.length;
    await campusLogin.doSync();
    assert.match(campusLogin.data.campusError, /校园服务已登录。请求失败/);
    assert.strictEqual(events.length, eventCount);
    assert.strictEqual(campusLogin.data.syncing, false);
    assert.deepStrictEqual(store.getCourses(), []);
    assert.strictEqual(store.getCredentials().campusAuthorized, true);

    app.cloudReady = false;
    app.initCloud = () => { app.cloudReady = true; return true; };
    wx.cloud.callFunction = async () => ({ result: { errCode: 0, content: sample.content, accountType: "STUDENT" } });
    await campusLogin.doSync();
    assert.strictEqual(campusLogin.completed, true);
    assert.strictEqual(campusLogin.data.campusError, "");
    assert.ok(store.getCourses().length > 0);
    assert.deepStrictEqual(events.slice(eventCount), [["navigateBack"]]);
    console.log("校园服务登录后，教务失败留在页面显示原因，重试成功后写入课表");
  } finally {
    global.wx = previous.wx;
    global.Page = previous.Page;
    global.getApp = previous.getApp;
    global.setTimeout = previous.setTimeout;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
