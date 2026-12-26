const assert = require("assert");
const fs = require("fs");
const path = require("path");

let passed = 0;
function test(name, fn) {
  fn();
  console.log(`ok - ${name}`);
  passed++;
}

function loadPage(relPath) {
  const full = path.resolve(__dirname, "..", relPath);
  delete require.cache[full];
  let def;
  const prevPage = global.Page;
  global.Page = (p) => { def = p; };
  try {
    require(full);
  } finally {
    if (prevPage === undefined) delete global.Page;
    else global.Page = prevPage;
  }
  return Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data || {})),
    setData(patch, cb) {
      Object.assign(this.data, patch);
      if (typeof cb === "function") cb();
    },
  });
}

const prevWx = global.wx;
let storage = {};
let toasts = [];
let brightnessCalls = [];
let vibrated = 0;
let navigated = [];
let switched = [];

global.wx = {
  getStorageSync: (k) => storage[k],
  setStorageSync: (k, v) => { storage[k] = v; },
  removeStorageSync: (k) => { delete storage[k]; },
  showToast: (opts) => { toasts.push(opts.title); },
  vibrateShort: () => { vibrated++; },
  setNavigationBarTitle: () => {},
  setNavigationBarColor: () => {},
  setBackgroundColor: () => {},
  getScreenBrightness: ({ success }) => success && success({ value: 0.4 }),
  setScreenBrightness: (opts) => { brightnessCalls.push(opts.value); },
  setClipboardData: ({ data, success }) => { storage._clip = data; if (success) success(); },
  navigateTo: ({ url }) => { navigated.push(url); },
  switchTab: ({ url }) => { switched.push(url); },
};

try {
  test("支持二维码使用包内图片预览，可以关闭并在重开时清除错误", () => {
    const page = loadPage("miniprogram/pages/me/me.js");
    const template = fs.readFileSync(path.join(__dirname, "../miniprogram/pages/me/me.wxml"), "utf8");
    const imagePath = template.match(/<image class="support-image" src="(\/[^"]+)"/)[1];
    // 收款码是个人素材，不进公开仓库；本机有这张图时才检查它非空
    const imageFile = path.join(__dirname, "../miniprogram", imagePath);
    if (fs.existsSync(imageFile)) assert.ok(fs.statSync(imageFile).size > 0);
    page.previewSupportCode();
    assert.strictEqual(page.data.supportOpen, true);
    page.onSupportImageError();
    assert.strictEqual(page.data.supportImageFailed, true);
    page.closeSupportCode();
    assert.strictEqual(page.data.supportOpen, false);
    page.previewSupportCode();
    assert.strictEqual(page.data.supportImageFailed, false);
  });

  test("设置页复制 GitHub 链接，退出登录清除凭据并保留课表", () => {
    const store = require("../miniprogram/utils/store");
    const auth = require("../miniprogram/lib/zxl/auth");
    const campusSession = require("../miniprogram/utils/campusSession");
    const app = {};
    const previousGetApp = global.getApp;
    const courses = [{ name: "测试课程" }];
    let modal;
    let relaunched;
    storage = {};
    global.getApp = () => app;
    wx.showModal = (opts) => { modal = opts; };
    wx.reLaunch = ({ url }) => { relaunched = url; };
    try {
      store.setCourses(courses);
      store.saveCredentials({ yhm: "1234567890", password: "test-password", campusAuthorized: true });
      auth.hold("test-password", "1234567890");
      const page = loadPage("miniprogram/pages/me/me.js");
      page.refresh();
      assert.strictEqual(page.data.canLogout, true);
      page.copyGithub();
      assert.strictEqual(storage._clip, "https://github.com/Zhuayu16");
      page.logout();
      modal.success({ confirm: false });
      assert.ok(store.getCredentials());
      assert.strictEqual(relaunched, undefined);
      page.logout();
      modal.success({ confirm: true });
      assert.ok(!store.getCredentials());
      assert.ok(!auth.canSilentRelogin());
      assert.deepStrictEqual(store.getCourses(), courses);
      assert.strictEqual(relaunched, "/pages/login/login");
      page.refresh();
      assert.strictEqual(page.data.canLogout, false);
    } finally {
      campusSession.resetBridge();
      storage = {};
      global.getApp = previousGetApp;
      delete wx.showModal;
      delete wx.reLaunch;
    }
  });

  test("课表首页支持左右滑切周、直达周次选择、复制教室与下滑今日动态", () => {
    const page = loadPage("miniprogram/pages/index/index.js");
    page.week = 3;
    page.data.weekTotal = 20;
    page.data.themeEffects = true;
    let renders = 0;
    const origRender = page.render;
    page.render = () => { renders++; };

    page.onGridTouchStart({ changedTouches: [{ clientX: 240, clientY: 300 }] });
    page.onGridTouchEnd({ changedTouches: [{ clientX: 120, clientY: 308 }] });
    assert.strictEqual(page.week, 4);
    assert.strictEqual(renders, 1);

    page.onGridTouchStart({ changedTouches: [{ clientX: 100, clientY: 300 }] });
    page.onGridTouchEnd({ changedTouches: [{ clientX: 210, clientY: 304 }] });
    assert.strictEqual(page.week, 3);
    assert.strictEqual(renders, 2);

    page.onGridTouchStart({ changedTouches: [{ clientX: 150, clientY: 100 }] });
    page.onGridTouchEnd({ changedTouches: [{ clientX: 210, clientY: 260 }] });
    assert.strictEqual(page.week, 3);

    page.onWeekPick({ detail: { value: 11 } });
    assert.strictEqual(page.week, 12);
    assert.ok(vibrated >= 3);

    page.data.detail = { place: "二教B205" };
    page.copyDetailPlace();
    assert.strictEqual(storage._clip, "二教B205");

    // 验证真实渲染能够产出今日动态（今日二课 + 考试）
    page.render = origRender;
    page.term = { label: "2026-2027-1" };
    const now = Date.now();
    page._secondListings = [
      {
        id: "act-1",
        title: "研读毛选，悟践初心",
        category: "ideology",
        moduleName: "德育",
        organizer: "心理中心",
        place: "汇文楼",
        points: 2,
        signupStartMs: now - 3600000,
        signupEndMs: now + 3600000 * 6,
        startMs: now + 3600000,
        endMs: now + 7200000,
      },
    ];
    page.render();
    assert.ok(page.data.todayFeedTitle.startsWith("今天 · "));
    assert.ok(page.data.todayFeed.some((it) => it.kind === "second" && it.title === "研读毛选，悟践初心"));
    assert.ok(page.data.countdownItem && page.data.countdownItem.target === "second");
  });

  test("登录页支持密码显隐与学号一键清除", () => {
    const page = loadPage("miniprogram/pages/login/login.js");
    page.setData({ yhm: "00000000001", showPwd: false });
    page.togglePwd();
    assert.strictEqual(page.data.showPwd, true);
    page.clearYhm();
    assert.strictEqual(page.data.yhm, "");
  });

  test("二课总分只计一次，学校汇总不作为分类，并生成五育雷达图模型", () => {
    const { creditModules, buildCreditRadar } = require("../miniprogram/lib/zxl/second");
    const record = (title, score) => ({ id: title, title, fields: [{ label: "积分", value: String(score) }] });
    const categories = [
      record("德育", 19), record("智育", 18), record("体育", 4),
      record("美育", 10), record("劳育", 7), record("其他", 0),
    ];
    const credit = creditModules({ section: "credits", facts: [], rows: [record("学校汇总", 58), ...categories] });
    assert.strictEqual(credit.earned, 58);
    assert.deepStrictEqual(credit.rows.map((row) => row.label), categories.map((row) => row.title));
    assert.strictEqual(credit.rows[0].percent, null);
    assert.strictEqual(creditModules({ rows: categories }).earned, 58);

    const radar = buildCreditRadar(credit.rows);
    assert.strictEqual(radar.axes.length, 5);
    assert.strictEqual(radar.maxScale, 20);
    assert.strictEqual(radar.topLabel, "德育");
    assert.ok(radar.axes[0].ratio > radar.axes[2].ratio);
    const withOther = buildCreditRadar(credit.rows.map((r) => (r.label === "其他" ? { ...r, earned: 3 } : r)));
    assert.strictEqual(withOther.axes.length, 6);
  });

  test("我的活动提取日期和分值，首页三条，完整列表保留待办筛选，统计与成绩单关联准确", () => {
    const page = loadPage("miniprogram/pages/second/second.js");
    const rows = page.timelineRows(Array.from({ length: 4 }, (_, i) => ({
      id: String(i),
      title: "二课活动 " + i,
      fields: [
        { label: "活动时间", value: "2026-12-07 15:33" },
        { label: "分类", value: "德育" },
        { label: "积分", value: "0.5 分" },
        { label: "状态", value: i === 2 ? "已签退 · 未提交总结" : i === 0 ? "已签退" : "报名成功" },
      ],
    })));
    assert.strictEqual(rows[0].day, 7);
    assert.strictEqual(rows[0].month, "12月");
    assert.strictEqual(rows[0].caption, "15:33 · 德育 · 0.5 分");
    assert.strictEqual(rows[0].completed, true);
    assert.strictEqual(rows[2].completed, false);
    assert.strictEqual(rows[2].dueSummary, true);
    page.data.mineCursor = "next-page-cursor-1234";
    page.data.credit = { earned: 19, rows: [{ key: "德育", label: "德育", earned: 19, percent: null }] };
    page.updateMine(rows, "all");
    assert.strictEqual(page.data.minePreview.length, 3);
    assert.strictEqual(page.data.mineVisible.length, 4);
    assert.deepStrictEqual(page.data.stats, { joined: "4+", completed: 1, pending: 1 });
    assert.strictEqual(page.data.credit.rows[0].activities.length, 4);
    page.selectMineFilter({ currentTarget: { dataset: { filter: "summary" } } });
    assert.strictEqual(page.data.mineOpen, true);
    assert.deepStrictEqual(page.data.mineVisible.map((row) => row.id), ["2"]);

    // 首次冷启动统计为占位符 '—'，并且缓存写入后同账号可 0ms 恢复学分与雷达图
    const fresh = loadPage("miniprogram/pages/second/second.js");
    assert.deepStrictEqual(fresh.data.stats, { joined: "—", completed: "—", pending: "—" });
    fresh.mineCacheOwner = () => "00000000001";
    fresh.saveMineCache({
      credit: { earned: 58, rows: [{ key: "德育", label: "德育", earned: 19 }, { key: "智育", label: "智育", earned: 18 }, { key: "体育", label: "体育", earned: 4 }] },
      mine: rows,
      mineCursor: null,
    });
    const reopen = loadPage("miniprogram/pages/second/second.js");
    reopen.mineCacheOwner = () => "00000000001";
    assert.strictEqual(reopen.hydrateMineCache(), true);
    assert.strictEqual(reopen.data.credit.earned, 58);
    assert.strictEqual(reopen.data.creditRadar.axes.length, 3);
    assert.strictEqual(reopen.data.mine.length, 4);
    const otherUser = loadPage("miniprogram/pages/second/second.js");
    otherUser.mineCacheOwner = () => "99999999999";
    assert.strictEqual(otherUser.hydrateMineCache(), false);
  });

  test("二课页支持分类计数筛选、积分/时间排序与只看报名中开关", () => {
    const page = loadPage("miniprogram/pages/second/second.js");
    page.data.activities = [
      { id: "1", categoryShort: "德育", phase: "open", canApply: true, points: 1, startMs: 1000 },
      { id: "2", categoryShort: "德育", phase: "soon", canApply: false, points: 3, startMs: 2000 },
      { id: "3", categoryShort: "美育", phase: "open", canApply: true, points: 2, startMs: 500 },
    ];
    const chips = page.buildCategoryChips(page.data.activities);
    assert.deepStrictEqual(chips, [
      { key: "all", label: "全部", count: 3 },
      { key: "德育", label: "德育", count: 2 },
      { key: "美育", label: "美育", count: 1 },
    ]);

    page.selectCategory({ currentTarget: { dataset: { cat: "德育" } } });
    assert.strictEqual(page.data.filteredActivities.length, 2);

    page.changeSort({ currentTarget: { dataset: { sort: "points" } } });
    assert.strictEqual(page.data.filteredActivities[0].id, "2");

    page.toggleOnlyOpen();
    assert.strictEqual(page.data.onlyOpen, true);
    assert.strictEqual(page.data.filteredActivities.length, 1);
    assert.strictEqual(page.data.filteredActivities[0].id, "1");
  });

  test("工作台支持分区切换、成绩筛选展开与校园工具", () => {
    const page = loadPage("miniprogram/pages/work/work.js");
    assert.strictEqual(page.data.quickServices.length, 5);
    assert.strictEqual(page.data.section, "academic");
    page.selectSection({ currentTarget: { dataset: { section: "agenda" } } });
    assert.strictEqual(page.data.section, "agenda");
    page.selectSection({ currentTarget: { dataset: { section: "services" } } });
    assert.strictEqual(page.data.section, "services");
    page.selectSection({ currentTarget: { dataset: { section: "unknown" } } });
    assert.strictEqual(page.data.section, "services");
    page.data.grades = Array.from({ length: 8 }, (_, i) => ({
      course: `课程${i + 1}`,
      term: i < 4 ? "2025-2026-1" : "2025-2026-2",
    }));
    page.data.filteredGrades = page.data.grades;
    page.data.visibleGrades = page.data.grades.slice(0, 6);

    page.toggleGradesExpand();
    assert.strictEqual(page.data.visibleGrades.length, 8);

    page.selectTerm({ currentTarget: { dataset: { term: "2025-2026-2" } } });
    assert.strictEqual(page.data.filteredGrades.length, 4);

    page.onCampusChange({ detail: { value: 1 } });
    assert.strictEqual(page.data.campus, "huaxi");

    navigated = [];
    page.openUrl({ currentTarget: { dataset: { url: "/pages/zxl-services/zxl-services?tab=rooms" } } });
    assert.deepStrictEqual(navigated, ["/pages/zxl-services/zxl-services?tab=rooms"]);
  });

  test("校园卡授权校验失败时停止自动取码，并忽略过时请求的结果", () => {
    const page = loadPage("miniprogram/pages/zxl-pay/zxl-pay.js");
    page.state = { seq: 3, failures: 0, view: { tag: "loading" } };
    const denied = { code: "rejected", message: "校园卡授权或会话未通过校验，请重新登录" };
    page.handlePayFailure(2, denied);
    assert.strictEqual(page.data.needsLogin, false);
    page.handlePayFailure(3, denied);
    assert.strictEqual(page.data.needsLogin, true);
    assert.strictEqual(page.data.authFailed, true);
    assert.strictEqual(page.state.view.retryable, false);
    assert.match(page.data.errorText, /重新登录/);
  });

  test("付款页展示校园码自动提亮，离开时恢复原始亮度，且支持同账号静默续签判断", () => {
    const page = loadPage("miniprogram/pages/zxl-pay/zxl-pay.js");
    brightnessCalls = [];
    page.boostBrightness();
    assert.deepStrictEqual(brightnessCalls, [0.85]);
    page.restoreBrightness();
    assert.deepStrictEqual(brightnessCalls, [0.85, 0.4]);

    const auth = require("../miniprogram/lib/zxl/auth");
    auth.forgetHeld();
    assert.strictEqual(page.canSilentRenew(), false);
    auth.hold("test-only", "00000000001");
    assert.strictEqual(page.canSilentRenew(), true);
    auth.forgetHeld();
  });

  test("课表启动自动同步在 6 小时冷却内跳过，超过后正常触发", () => {
    const syncUtil = require("../miniprogram/utils/sync");
    const now = 1_700_000_000_000;
    assert.strictEqual(syncUtil.shouldAutoSyncOnLaunch(false, now - 60_000, now), false);
    assert.strictEqual(syncUtil.shouldAutoSyncOnLaunch(false, now - syncUtil.AUTO_SYNC_MIN_INTERVAL_MS - 1, now), true);
    assert.strictEqual(syncUtil.shouldAutoSyncOnLaunch(true, 0, now), false);
  });

  test("默认本机存储的教务密码仅在授权校园服务后可用于续登", () => {
    const campusSession = require("../miniprogram/utils/campusSession");
    campusSession.resetBridge();
    delete storage.cqut_cred;
    assert.strictEqual(campusSession.hasSavedCredentials(), false);
    storage.cqut_cred = { yhm: "00000000001", password: "secret" };
    assert.strictEqual(campusSession.hasSavedCredentials(), false);
    storage.cqut_cred.campusAuthorized = true;
    assert.strictEqual(campusSession.hasSavedCredentials(), true);
    campusSession.pauseAutoBridge();
    assert.strictEqual(campusSession.hasSavedCredentials(), false);
    campusSession.resetBridge();
    assert.strictEqual(campusSession.hasSavedCredentials(), true);
    delete storage.cqut_cred;

  });

  test("主题页支持浅色基底快捷色点选择", () => {
    const page = loadPage("miniprogram/pages/theme/theme.js");
    page.pickBackgroundTint({ currentTarget: { dataset: { bg: "#F3EFF9" } } });
    assert.strictEqual(page.data.customBackground, "#F3EFF9");
  });

  test("液态玻璃核心令牌、悬浮胶囊与下滑结构完整生效", () => {
    const tokens = fs.readFileSync(path.join(__dirname, "../miniprogram/styles/glass-tokens.wxss"), "utf8");
    const appWxss = fs.readFileSync(path.join(__dirname, "../miniprogram/app.wxss"), "utf8");
    const tabWxss = fs.readFileSync(path.join(__dirname, "../miniprogram/custom-tab-bar/index.wxss"), "utf8");
    const indexWxss = fs.readFileSync(path.join(__dirname, "../miniprogram/pages/index/index.wxss"), "utf8");
    assert.ok(tokens.includes("--glass-card-blur"));
    assert.ok(tokens.includes("--glass-lens-shadow"));
    assert.ok(tokens.includes("--glass-dock-shadow"));
    assert.ok(appWxss.includes("backdrop-filter"));
    assert.ok(appWxss.includes("--press-swell"));
    assert.ok(tabWxss.includes(".nav-lens"));
    assert.ok(tabWxss.includes("border-radius: 999rpx"));
    assert.ok(tabWxss.includes("backdrop-filter"));
    assert.ok(indexWxss.includes(".today-feed"));
    const pageRule = indexWxss.slice(indexWxss.indexOf(".schedule-page.has-data"), indexWxss.indexOf("}", indexWxss.indexOf(".schedule-page.has-data")));
    assert.ok(!pageRule.includes("overflow: hidden"));
  });

  test("UI/UX Pro Max 规范：无结构性 Emoji、矢量 SVG 图标完整、可见表单标签与减少动效支持", () => {
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{26A1}\u{270E}]/u;
    const checkedFiles = [
      "miniprogram/pages/index/index.wxml",
      "miniprogram/pages/second/second.wxml",
      "miniprogram/pages/work/work.wxml",
      "miniprogram/pages/work/work.js",
      "miniprogram/pages/zxl-pay/zxl-pay.wxml",
      "miniprogram/pages/zxl-services/zxl-services.wxml",
    ];
    for (const rel of checkedFiles) {
      const text = fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
      assert.ok(!emojiRe.test(text), `发现结构性 Emoji: ${rel}`);
      for (const m of text.matchAll(/\/assets\/icons\/([a-z0-9-]+\.svg)/g)) {
        const iconPath = path.join(__dirname, "../miniprogram/assets/icons", m[1]);
        assert.ok(fs.statSync(iconPath).size > 0, `缺失 SVG 图标: ${m[1]}`);
      }
    }
    const appWxss = fs.readFileSync(path.join(__dirname, "../miniprogram/app.wxss"), "utf8");
    const loginWxml = fs.readFileSync(path.join(__dirname, "../miniprogram/pages/login/login.wxml"), "utf8");
    const secondWxml = fs.readFileSync(path.join(__dirname, "../miniprogram/pages/second/second.wxml"), "utf8");
    const srvWxml = fs.readFileSync(path.join(__dirname, "../miniprogram/pages/zxl-services/zxl-services.wxml"), "utf8");
    assert.ok(appWxss.includes("prefers-reduced-motion: reduce"));
    assert.ok(appWxss.includes(".glass-skeleton"));
    assert.ok(loginWxml.includes("field-label"));
    assert.ok(secondWxml.includes("input-label"));
    assert.ok(srvWxml.includes("zxl-field-label"));

    const secPage = loadPage("miniprogram/pages/second/second.js");
    secPage.data.activities = [
      { id: "1", categoryShort: "德育", phase: "open", canApply: true, points: 1, startMs: 1000 },
      { id: "2", categoryShort: "美育", phase: "soon", canApply: false, points: 2, startMs: 2000 },
    ];
    secPage.selectCategory({ currentTarget: { dataset: { cat: "德育" } } });
    secPage.toggleOnlyOpen();
    assert.strictEqual(secPage.data.filteredActivities.length, 1);
    secPage.resetFilters();
    assert.strictEqual(secPage.data.selectedCategory, "all");
    assert.strictEqual(secPage.data.onlyOpen, false);
    assert.strictEqual(secPage.data.filteredActivities.length, 2);
  });

  console.log(`${passed} liquid-glass UI tests passed`);
} finally {
  if (prevWx === undefined) delete global.wx;
  else global.wx = prevWx;
}
