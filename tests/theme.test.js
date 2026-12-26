const assert = require("assert");
const fs = require("fs");
const path = require("path");
const theme = require("../miniprogram/utils/theme");
const store = require("../miniprogram/utils/store");
let storage = {}, passed = 0;
global.wx = { getStorageSync: (key) => storage[key], setStorageSync: (key, value) => { storage[key] = value; }, removeStorageSync: (key) => { delete storage[key]; } };
function test(name, run) { run(); console.log(`ok - ${name}`); passed++; }
test("首次使用保持理工蓝，异常缓存回退", () => {
  assert.deepStrictEqual(theme.get(), theme.DEFAULT);
  storage[theme.KEY] = { preset: "bad", color: "url(secret)" };
  assert.deepStrictEqual(theme.get(), theme.DEFAULT);
});
test("五套预设都能持久保存与重新读取", () => {
  for (const preset of theme.PRESETS) {
    theme.save({ preset: preset.id });
    assert.strictEqual(theme.get().color, preset.color);
    assert.ok(theme.style(theme.get()).includes(`--theme-primary:${preset.color}`));
  }
});
test("自定义配色验证与明暗文字对比", () => {
  assert.strictEqual(theme.hex("#abc"), null);
  assert.strictEqual(theme.hex("#fffFFF"), "#FFFFFF");
  assert.strictEqual(theme.foreground("#FFFF00"), "#172033");
  assert.strictEqual(theme.foreground("#0B308E"), "#FFFFFF");
  theme.save({ preset: "custom", color: "#A123EF", background: "#FFF5FD", effects: false });
  assert.strictEqual(theme.get().preset, "custom");
  assert.strictEqual(theme.get().color, "#A123EF");
  assert.ok(theme.style(theme.get()).includes("--press-scale:1;"));
  assert.ok(theme.style(theme.get()).includes("--press-duration:0ms"));
  assert.strictEqual(theme.normalize({ preset: "custom", color: "#A123EF", background: "#111111" }).preset, "blue");
});
test("页面应用外观不依赖原有账号与课表数据", () => {
  const page = { setData(patch) { this.data = patch; } };
  theme.apply(page);
  assert.strictEqual(page.data.themeEffects, false);
  assert.ok(page.data.themePageStyle.includes("#FFF5FD"));
});
test("独立主题页滑块、验证、动效开关与恢复默认", () => {
  let definition;
  global.Page = (page) => { definition = page; };
  require("../miniprogram/pages/theme/theme");
  delete global.Page;
  const page = Object.assign({}, definition, { data: Object.assign({}, definition.data), setData(patch) { Object.assign(this.data, patch); } });
  page.refreshAppearance();
  page.changeColorChannel({ currentTarget: { dataset: { channel: 0 } }, detail: { value: 255 } });
  assert.strictEqual(page.data.customColor, "#FF23EF");
  page.applyCustomTheme();
  assert.strictEqual(theme.get().color, "#FF23EF");
  page.editThemeBackground({ detail: { value: "#000000" } });
  page.applyCustomTheme();
  assert.ok(page.data.themeError);
  assert.strictEqual(theme.get().background, "#FFF5FD");
  page.toggleEffects({ detail: { value: true } });
  assert.strictEqual(theme.get().effects, true);
  page.restoreTheme();
  assert.deepStrictEqual(theme.get(), theme.DEFAULT);
});
test("全部注册页面均接入主题与原生触摸反馈", () => {
  const pages = require("../miniprogram/app.json").pages;
  for (const name of pages) {
    const file = path.join(__dirname, "../miniprogram", name);
    assert.ok(fs.readFileSync(file + ".js", "utf8").includes('require("../../utils/theme").apply(this)'), name);
    const markup = fs.readFileSync(file + ".wxml", "utf8");
    assert.ok(markup.startsWith('<page-meta page-style="{{themePageStyle}}"'), name);
    for (const tag of markup.match(/<button\b[^>]*>/g) || []) {
      if (/bindtap=/.test(tag)) assert.ok(tag.includes("hover-class="), name);
    }
  }
});
test("首页主题调整在五个入口正中，点击进入主题设置", () => {
  const markup = fs.readFileSync(path.join(__dirname, "../miniprogram/pages/index/index.wxml"), "utf8");
  const shortcuts = markup.slice(markup.indexOf('<view class="map-shortcuts">')).split("</view>\n</view>")[0];
  assert.deepStrictEqual(Array.from(shortcuts.matchAll(/bindtap="([^"]+)"/g), (m) => m[1]), ["goLiangjiangMap", "goHuaxiMap", "goTheme", "goCampusTimes", "goCustom"]);
  let page, route;
  global.Page = (definition) => { page = definition; };
  require("../miniprogram/pages/index/index");
  delete global.Page;
  wx.navigateTo = (options) => { route = options.url; };
  page.goTheme();
  assert.strictEqual(route, "/pages/theme/theme");
});
test("主题与设置页面内容隔离，原设置入口不变", () => {
  const me = fs.readFileSync(path.join(__dirname, "../miniprogram/pages/me/me.wxml"), "utf8");
  const appearance = fs.readFileSync(path.join(__dirname, "../miniprogram/pages/theme/theme.wxml"), "utf8");
  assert.ok(!me.includes("theme-settings"));
  assert.ok(!me.includes("selectTheme"));
  assert.ok(me.includes("resetApp"));
  assert.ok(me.includes("goSync"));
  assert.ok(appearance.includes("selectTheme"));
  assert.ok(!appearance.includes("resetApp"));
  assert.ok(!appearance.includes("goSync"));
  assert.ok(require("../miniprogram/app.json").pages.includes("pages/theme/theme"));
});
test("重置小程序同时清除外观，但保存外观不触及账号", () => {
  storage.cqut_cred = "keep";
  theme.save({ preset: "purple" });
  assert.strictEqual(storage.cqut_cred, "keep");
  assert.strictEqual(store.resetLocalData(), true);
  assert.strictEqual(storage[theme.KEY], undefined);
  assert.deepStrictEqual(theme.get(), theme.DEFAULT);
});
console.log(`${passed} theme tests passed`);
