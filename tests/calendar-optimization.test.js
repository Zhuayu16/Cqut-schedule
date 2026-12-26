const assert = require("assert");
const fs = require("fs");
const path = require("path");
const calendar = require("../miniprogram/utils/calendar");
const records = require("../miniprogram/utils/calendarRecords");
const changes = require("../miniprogram/utils/courseChanges");
const store = require("../miniprogram/utils/store");
let storage = {}, passed = 0;
global.wx = { getStorageSync: (key) => storage[key], setStorageSync: (key, value) => { storage[key] = JSON.parse(JSON.stringify(value)); }, removeStorageSync: (key) => { delete storage[key]; } };
const base = { title: "测试课程", startTime: Math.floor(Date.now() / 1000) + 86400, endTime: String(Math.floor(Date.now() / 1000) + 90000), location: "A101", description: "", alarm: true, alarmOffset: 1800 };
async function test(name, run) { storage = {}; await run(); passed++; console.log(`ok - ${name}`); }
function loadPage(name) {
  let definition; global.Page = (p) => { definition = p; };
  const file = require.resolve("../miniprogram/pages/" + name + "/" + name);
  delete require.cache[file]; require(file); delete global.Page;
  return Object.assign({}, definition, { data: Object.assign({}, definition.data), setData(patch) { Object.assign(this.data, patch); } });
}
async function main() {
  await test("超过六条变动全部展示，含周次和班级", () => {
    const c = { name: "课", day: 1, start: 1, count: 2, weeks: [1, 2], place: "A101", teacher: "教师", className: "一班" };
    const report = { items: Array.from({ length: 12 }, (_, i) => ({ type: "changed", fields: ["place"], before: c, after: Object.assign({}, c, { place: "B" + i }) })) };
    const rows = changes.displayItems(report);
    assert.strictEqual(rows.length, 12);
    assert.ok(rows[0].before.includes("A101"));
    assert.ok(rows[0].after.includes("B0"));
    assert.ok(rows[0].before.includes("一班"));
    assert.ok(rows[0].before.includes("周次 1,2"));
  });
  await test("重复周次不造成虚假变动", () => {
    const course = { name: "课", day: 1, start: 1, count: 2, weeks: [1, 1, 2] };
    assert.strictEqual(changes.diffCourses([course], [Object.assign({}, course, { weeks: [2, 1] })]).total, 0);
  });
  await test("无新变动保留待查看报告，显式清除生效", () => {
    store.setCourseChanges({ total: 1, items: [], at: 1 });
    store.setCourseChanges(null);
    assert.strictEqual(store.getCourseChanges().total, 1);
    store.clearCourseChanges(); assert.strictEqual(store.getCourseChanges(), null);
  });
  await test("查看中若新报告到达，旧页确认不能清除新报告", () => {
    const page = loadPage("changes");
    page.reportAt = 1; store.setCourseChanges({ total: 1, at: 2 });
    wx.navigateBack = () => {};
    page.acknowledge(); assert.strictEqual(store.getCourseChanges().at, 2);
    page.reportAt = 2; page.acknowledge(); assert.strictEqual(store.getCourseChanges(), null);
  });
  await test("批量日历遵循节假日补课映射和自定义课自然周", () => {
    const events = calendar.buildEvents({ now: new Date(2026, 8, 25, 6), daysAhead: 3, termStart: "2026-08-31", termLabel: "2026-2027-1",
      courses: [
        { name: "补课", day: 2, start: 1, count: 2, weeks: [5], place: "A101" },
        { name: "放假课", day: 5, start: 1, count: 2, weeks: [4], place: "A101" },
        { name: "自定义", custom: true, day: 5, start: 3, count: 2, weeks: [4], place: "B101" },
      ] });
    assert.deepStrictEqual(events.map((e) => e.title), ["自定义", "补课"]);
    assert.deepStrictEqual(events.map((e) => new Date(e.startTime * 1000).getDate()), [25, 26]);
  });
  await test("同教室连堂不重复响铃，换教室使用独立提前量", () => {
    const events = calendar.buildEvents({ now: new Date(2026, 9, 8, 7), daysAhead: 1, termStart: "2026-08-31", termLabel: "2026-2027-1", classLeadMinutes: 45, roomLeadMinutes: 15,
      courses: [1, 3, 5].map((start, i) => ({ name: "课" + i, day: 4, start, count: 2, weeks: [6], place: i === 2 ? "B101" : "A101" })) });
    assert.deepStrictEqual(events.map((e) => [e.alarm, e.alarmOffset]), [[true, 2700], [false, 0], [true, 900]]);
  });
  await test("无效学期日期不会创建日历，重复课程只生成一次", () => {
    assert.deepStrictEqual(calendar.buildEvents({ termStart: "bad" }), []);
    const c = { name: "课", day: 4, start: 1, count: 2, weeks: [6] };
    const events = calendar.buildEvents({ now: new Date(2026, 9, 8, 7), daysAhead: 1, termStart: "2026-08-31", courses: [c, c] });
    assert.strictEqual(events.length, 1);
  });
  await test("并发及再次点击都不会重复调用系统日历", async () => {
    let calls = 0, finish;
    wx.addPhoneCalendar = (options) => { calls++; finish = options.success; };
    const first = records.add(base, "term");
    assert.deepStrictEqual(await records.add(base, "term"), { skipped: true });
    finish(); await first;
    await records.add(base, "term");
    assert.strictEqual(calls, 1); assert.strictEqual(records.status(base).status, "added");
  });
  await test("取消写入不记录已添加，可重新尝试", async () => {
    wx.addPhoneCalendar = (options) => options.fail({ errMsg: "addPhoneCalendar:fail cancel" });
    await assert.rejects(records.add(base, "term"));
    assert.strictEqual(records.status(base), undefined);
    wx.addPhoneCalendar = (options) => options.success();
    assert.strictEqual((await records.add(base, "term")).added, true);
  });
  await test("添加成功但记录保存失败时保留未知状态，不再次添加", async () => {
    let writes = 0;
    const original = wx.setStorageSync;
    wx.setStorageSync = (key, value) => { if (++writes === 2) throw Error("disk full"); original(key, value); };
    wx.addPhoneCalendar = (options) => options.success();
    await assert.rejects(records.add(base, "term"));
    wx.setStorageSync = original;
    assert.strictEqual(records.status(base).status, "pending");
    assert.strictEqual((await records.add(base, "term")).skipped, true);
  });
  await test("调课与提前时间变化识别旧记录，不误报其他学期", async () => {
    wx.addPhoneCalendar = (options) => options.success();
    await records.add(base, "term");
    assert.strictEqual(records.stale([base], "term").length, 0);
    assert.strictEqual(records.stale([Object.assign({}, base, { location: "B202" })], "term").length, 1);
    assert.strictEqual(records.stale([Object.assign({}, base, { alarmOffset: 900 })], "term").length, 1);
    assert.strictEqual(records.stale([], "other-term").length, 0);
  });
  await test("批量中途取消立即停止并保留之前成功的条目", async () => {
    const page = loadPage("calendar");
    page.events = [base, Object.assign({}, base, { title: "课2" }), Object.assign({}, base, { title: "课3" })];
    page.termLabel = "term"; page.refresh = () => {};
    Object.assign(page.data, { count: 3, staleRows: [], error: "" });
    wx.showModal = (options) => options.success({ confirm: true });
    let calls = 0;
    wx.addPhoneCalendar = (options) => { if (++calls === 2) options.fail({ errMsg: "cancel" }); else options.success(); };
    await page.importEvents();
    assert.strictEqual(calls, 2); assert.strictEqual(records.read().length, 1);
    assert.strictEqual(page.data.busy, false); assert.ok(page.data.error);
  });
  console.log(`${passed} optimization tests passed`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
