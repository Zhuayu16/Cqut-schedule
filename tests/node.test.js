/**
 * Node 环境单元测试:验证解析器 / RSA / 学期计算 / 真实夹具。
 * 运行:node tests/node.test.js(不需要安装任何依赖)
 */

const assert = require("assert");
const path = require("path");
const fs = require("fs");
const vm = require("vm");

const U = (p) => path.join(__dirname, "..", "miniprogram", "utils", p);

const parser = require(U("parser.js"));
const schedule = require(U("schedule.js"));
const syncUtil = require(U("sync.js"));
const reminder = require(U("reminder.js"));
const i18n = require(U("i18n.js"));
const courseChanges = require(U("courseChanges.js"));
const calendar = require(U("calendar.js"));
const teacherAdjust = require(U("teacherAdjust.js"));
const exams = require(U("exams.js"));
const store = require(U("store.js"));
const { normalizeAccountIdentity } = require(path.join(__dirname, "..", "cloudfunctions", "syncCloud", "identity.js"));
global.Page = () => {};
const campusTimes = require(path.join(__dirname, "..", "miniprogram", "pages", "times", "times.js"));
delete global.Page;
global.Page = () => {};
const legalDocuments = require(path.join(__dirname, "..", "miniprogram", "pages", "legal", "legal.js")).DOCUMENTS;
delete global.Page;

let passed = 0;
function t(name, fn) {
  fn();
  passed++;
  console.log(`  ok - ${name}`);
}

t("考试按日期和时间映射到课表", () => {
  const item = exams.examToGrid({
    id: "exam_test",
    name: "测试考试",
    date: "2026-09-23",
    startTime: "09:00",
    endTime: "11:00",
    place: "测试教室",
    seat: "12",
  }, {
    termStart: "2026-08-31",
    week: 4,
    periods: schedule.periodsForCampus("liangjiang"),
  });
  assert.ok(item);
  assert.strictEqual(item.day, 3);
  assert.strictEqual(item.start, 1);
  assert.strictEqual(item.count, 3);
  assert.strictEqual(item.seat, "12");
});

t("非当前周考试不进入课表", () => {
  const item = exams.examToGrid({
    name: "测试考试",
    date: "2026-09-23",
    startTime: "09:00",
    endTime: "11:00",
  }, {
    termStart: "2026-08-31",
    week: 3,
    periods: schedule.periodsForCampus("liangjiang"),
  });
  assert.strictEqual(item, null);
});

console.log("parser.parseZcd");
t("范围周次", () => {
  const w = parser.parseZcd("1-8周,10-17周");
  assert.strictEqual(w.size, 16);
  assert.ok(w.has(1) && w.has(8) && w.has(10) && w.has(17) && !w.has(9));
});
t("单周/双周", () => {
  const odd = parser.parseZcd("1-16周(单)");
  assert.deepStrictEqual([...odd].filter((x) => x % 2 === 0), []);
  const even = parser.parseZcd("1-16周(双)");
  assert.deepStrictEqual([...even].filter((x) => x % 2 === 1), []);
});
t("单周列表", () => {
  const w = parser.parseZcd("1,3,5周");
  assert.deepStrictEqual([...w].sort(), [1, 3, 5]);
});

console.log("parser.parseJc");
t("逗号节次", () => {
  assert.deepStrictEqual(parser.parseJc("1,2"), { start: 1, count: 2 });
  assert.deepStrictEqual(parser.parseJc("5,6,7"), { start: 5, count: 3 });
});
t("四位节次", () => {
  assert.deepStrictEqual(parser.parseJc("0102"), { start: 1, count: 2 });
  assert.deepStrictEqual(parser.parseJc("0304"), { start: 3, count: 2 });
  assert.deepStrictEqual(parser.parseJc("1-4节"), { start: 1, count: 4 });
});

console.log("parser.normalizeKb");
t("归一化 + 去重", () => {
  const courses = parser.normalizeKb([
    {
      kcmc: "高等数学",
      xm: "张三",
      xqj: "1",
      jc: "1,2",
      zcd: "1-8周,10-17周",
      cdmc: "教学楼A301",
    },
    {
      kcmc: "高等数学",
      xm: "张三",
      xqj: "1",
      jc: "1,2",
      zcd: "1-8周,10-17周",
      cdmc: "教学楼A301",
    },
  ]);
  assert.strictEqual(courses.length, 1);
  assert.strictEqual(courses[0].name, "高等数学");
  assert.strictEqual(courses[0].start, 1);
  assert.strictEqual(courses[0].count, 2);
  assert.ok(courses[0].weeks.includes(17));
});

console.log("parser.extractKbList(真实夹具格式)");
const sample = fs.readFileSync(path.join(__dirname, "fixtures", "kb_sample.json"), "utf8");
t("从 JSON 响应提取", () => {
  const kb = parser.extractKbList(sample);
  assert.ok(Array.isArray(kb) && kb.length >= 2);
});
t("从页面源码片段提取", () => {
  const wrapped = `<html><script>var kbList=${sample};var x=1;</script></html>`;
  const kb = parser.extractKbList(wrapped);
  assert.strictEqual(kb.length, JSON.parse(sample).kbList.length);
});
t("无课表数据时报错", () => {
  assert.throws(() => parser.extractKbList("<html>没有数据</html>"), /kbList/);
});

console.log("schedule");
t("学期推断", () => {
  assert.deepStrictEqual(
    (() => {
      const t = schedule.currentTerm(new Date(2026, 8, 15)); // 9 月
      return { xnm: t.xnm, xqm: t.xqm };
    })(),
    { xnm: "2026", xqm: "3" }
  );
  const spring = schedule.currentTerm(new Date(2026, 2, 10)); // 3 月
  assert.strictEqual(spring.xnm, "2025");
  assert.strictEqual(spring.xqm, "12");
  const jan = schedule.currentTerm(new Date(2027, 0, 10)); // 1 月
  assert.strictEqual(jan.xnm, "2026");
});
t("周次计算", () => {
  const week = schedule.weekNumber("2026-08-31", new Date(2026, 8, 14)); // 9/14 周一
  assert.strictEqual(week, 3);
});
t("两校区作息独立", () => {
  const liangjiang = schedule.periodsForCampus("liangjiang");
  const huaxi = schedule.periodsForCampus("huaxi");
  assert.strictEqual(liangjiang.length, 10);
  assert.deepStrictEqual(liangjiang[4], { start: "14:20", end: "15:05" });
  assert.deepStrictEqual(liangjiang[9], { start: "19:50", end: "20:35" });
  assert.strictEqual(huaxi.length, 11);
  assert.deepStrictEqual(huaxi[0], { start: "08:20", end: "09:05" });
  assert.deepStrictEqual(huaxi[10], { start: "20:50", end: "21:35" });
});
t("上课时间标记下一节", () => {
  const beforeClass = campusTimes.periodRowsForCampus("liangjiang", new Date(2026, 8, 14, 8, 0));
  assert.strictEqual(beforeClass.find((item) => item.isNext).number, 1);
  const betweenClasses = campusTimes.periodRowsForCampus("liangjiang", new Date(2026, 8, 14, 9, 16));
  assert.strictEqual(betweenClasses.find((item) => item.isNext).number, 2);
  const finished = campusTimes.periodRowsForCampus("huaxi", new Date(2026, 8, 14, 22, 0));
  assert.strictEqual(finished.some((item) => item.isNext), false);
});
t("校车时刻表完整", () => {
  assert.strictEqual(campusTimes.BUS_SCHEDULES.mon.length, 11);
  assert.strictEqual(campusTimes.BUS_SCHEDULES.weekday.length, 15);
  assert.strictEqual(campusTimes.BUS_SCHEDULES.sat.length, 4);
  assert.strictEqual(campusTimes.BUS_SCHEDULES.holiday.length, 1);
  assert.deepStrictEqual(campusTimes.BUS_SCHEDULES.holiday[0], [
    "16:30",
    "杨家坪校区",
    "两江校区",
    "16:50 经停花溪",
  ]);
});
t("识别正在进行和之后最近的一节课", () => {
  const courses = [
    { name: "上午课", day: 1, start: 1, count: 2, weeks: [3], place: "A101" },
    { name: "下午课", day: 1, start: 5, count: 2, weeks: [3], place: "A202" },
    { name: "周二课", day: 2, start: 1, count: 2, weeks: [3], place: "B101" },
  ];
  const ongoing = schedule.findNextCourse({ courses, termStartISO: "2026-08-31", campus: "liangjiang", now: new Date(2026, 8, 14, 8, 45) });
  assert.strictEqual(ongoing.name, "上午课");
  assert.strictEqual(ongoing.ongoing, true);
  const next = schedule.findNextCourse({ courses, termStartISO: "2026-08-31", campus: "liangjiang", now: new Date(2026, 8, 14, 12, 30) });
  assert.strictEqual(next.name, "下午课");
  assert.strictEqual(next.ongoing, false);
});
t("2026 秋季调休按实际日期映射教学周", () => {
  const termStart = "2026-08-31";
  const termLabel = "2026-2027-1";
  assert.strictEqual(schedule.teachingDayForDate(new Date(2026, 8, 25), termStart, termLabel).noClass, true);
  assert.deepStrictEqual(schedule.teachingDayForDate(new Date(2026, 8, 26), termStart, termLabel), {
    week: 5, day: 2, noClass: false, makeup: true,
  });
  assert.deepStrictEqual(schedule.teachingDayForDate(new Date(2026, 8, 27), termStart, termLabel), {
    week: 5, day: 3, noClass: false, makeup: true,
  });
  assert.deepStrictEqual(schedule.teachingDayForDate(new Date(2026, 9, 10), termStart, termLabel), {
    week: 6, day: 3, noClass: false, makeup: true,
  });
  for (const date of ["2026-09-29", "2026-09-30", "2026-10-01", "2026-10-07"]) {
    assert.strictEqual(schedule.teachingDayForDate(new Date(`${date}T12:00:00`), termStart, termLabel).noClass, true);
  }
  assert.strictEqual(schedule.teachingDayForDate(new Date(2026, 8, 25), termStart, "2025-2026-1").noClass, false);
  assert.deepStrictEqual([schedule.teachingDayForDate(new Date(2026, 8, 25), termStart, termLabel).name, schedule.teachingDayForDate(new Date(2026, 9, 1), termStart, termLabel).name], ["中秋节", "国庆节"]);
  assert.strictEqual(schedule.teachingDayForDate(new Date(2026, 8, 29), termStart, termLabel).type, "mid-autumn");
  const dates = schedule.weekDates(termStart, 4, termLabel);
  assert.strictEqual(dates[5].isoDate, "2026-09-26");
  assert.strictEqual(dates[5].teaching.week, 5);
});
t("调休后的下一节课与课前提醒使用补课日", () => {
  const courses = [
    { name: "第 5 周周二课", day: 2, start: 1, count: 2, weeks: [5], place: "A101" },
    { name: "第 5 周周三课", day: 3, start: 1, count: 2, weeks: [5], place: "B101" },
    { name: "第 4 周周五课", day: 5, start: 1, count: 2, weeks: [4], place: "C101" },
  ];
  const options = { courses, termStartISO: "2026-08-31", termLabel: "2026-2027-1", campus: "liangjiang" };
  const next = schedule.findNextCourse(Object.assign({}, options, { now: new Date(2026, 8, 25, 7, 0) }));
  assert.strictEqual(next.name, "第 5 周周二课");
  assert.strictEqual(next.week, 4);
  assert.strictEqual(next.day, 6);
  const plans = reminder.buildReminderPlan({
    courses, termStart: options.termStartISO, termLabel: options.termLabel,
    campus: "liangjiang", weekTotal: 25, now: new Date(2026, 8, 25, 7, 0), daysAhead: 2,
  });
  assert.deepStrictEqual(plans.map((item) => item.courseName), ["第 5 周周二课", "第 5 周周三课"]);
  assert.strictEqual(new Date(plans[0].classAt).getDate(), 26);
  assert.strictEqual(new Date(plans[1].classAt).getDate(), 27);
});
t("课前提醒合并连堂并识别换教室", () => {
  const plans = reminder.buildReminderPlan({
    termStart: "2026-08-31",
    weekTotal: 20,
    campus: "liangjiang",
    now: new Date(2026, 8, 14, 7, 0),
    daysAhead: 1,
    courses: [
      { name: "课程A", day: 1, start: 1, count: 2, weeks: [3], place: "A101" },
      { name: "课程B", day: 1, start: 3, count: 1, weeks: [3], place: "A101" },
      { name: "课程C", day: 1, start: 4, count: 1, weeks: [3], place: "A201" },
      { name: "课程D", day: 1, start: 7, count: 1, weeks: [3], place: "B301" },
    ],
  });
  assert.deepStrictEqual(plans.map((item) => [item.courseName, item.leadMinutes]), [
    ["课程A", 30],
    ["课程C", 10],
    ["课程D", 30],
  ]);
  assert.strictEqual(plans[1].kind, "room_change");
});
t("课前与换教室提醒可分别设置提前时间", () => {
  const plans = reminder.buildReminderPlan({
    termStart: "2026-08-31", termLabel: "2026-2027-1", weekTotal: 20,
    campus: "liangjiang", now: new Date(2026, 8, 14, 7, 0), daysAhead: 1,
    classLeadMinutes: 45, roomLeadMinutes: 15,
    courses: [
      { name: "课程A", day: 1, start: 1, count: 2, weeks: [3], place: "A101" },
      { name: "课程B", day: 1, start: 3, count: 2, weeks: [3], place: "B201" },
    ],
  });
  assert.deepStrictEqual(plans.map((item) => item.leadMinutes), [45, 15]);
  assert.deepStrictEqual(plans.map((item) => new Date(item.dueAt).getHours()), [7, 10]);
  assert.deepStrictEqual(plans.map((item) => new Date(item.dueAt).getMinutes()), [45, 15]);
});
t("手动课程在调休日仍生成课前提醒", () => {
  const plans = reminder.buildReminderPlan({
    termStart: "2026-08-31", termLabel: "2026-2027-1", weekTotal: 25,
    campus: "liangjiang", now: new Date(2026, 8, 29, 7, 0), daysAhead: 1,
    courses: [
      { name: "手动课程", custom: true, day: 2, start: 1, count: 2, weeks: [5], place: "A101" },
      { name: "教务课程", day: 2, start: 1, count: 2, weeks: [5], place: "B101" },
    ],
  });
  assert.deepStrictEqual(plans.map((item) => item.courseName), ["手动课程"]);
});
t("微信课前提醒模板字段与已生效模板一致", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "cloudfunctions", "reminderDispatch", "index.js"), "utf8");
  const moduleMock = { exports: {} };
  const sdkMock = { init() {}, DYNAMIC_CURRENT_ENV: "test" };
  vm.runInNewContext(source, {
    require: (name) => name === "wx-server-sdk" ? sdkMock : name === "./wechat" ? require(path.join(__dirname, "..", "cloudfunctions", "reminderDispatch", "wechat.js")) : require(name),
    module: moduleMock, exports: moduleMock.exports, process: { env: {} }, Date,
  });
  const data = moduleMock.exports.messageData({
    courseName: "高等数学", classAt: Date.UTC(2026, 8, 25, 0, 30), place: "A101", note: "提前到教室",
  });
  assert.strictEqual(Object.keys(data).sort().join(","), "thing4,thing5,thing8,time3");
  assert.strictEqual(data.time3.value, "2026-09-25 08:30");
  assert.strictEqual(data.thing8.value, "高等数学");
});

console.log("sync");
t("学期转换为云函数参数", () => {
  assert.deepStrictEqual(syncUtil.termToCloud({ xnm: "2026", xqm: "3" }), {
    schoolYear: "2026-2027",
    term: "1",
    termLabel: "2026-2027-1",
  });
  assert.strictEqual(syncUtil.termToCloud({ xnm: "2025", xqm: "12" }).term, "2");
});
t("每次启动只自动同步一次", () => {
  assert.strictEqual(syncUtil.shouldAutoSyncOnLaunch(false), true);
  assert.strictEqual(syncUtil.shouldAutoSyncOnLaunch(true), false);
});

console.log("courseChanges");
t("识别新增、取消、换时间和换教室", () => {
  const before = [
    { name: "高等数学", teacher: "张老师", day: 1, start: 1, count: 2, weeks: [1, 2], place: "A101" },
    { name: "大学英语", teacher: "李老师", day: 2, start: 3, count: 2, weeks: [1, 2], place: "B201" },
    { name: "大学物理", teacher: "王老师", day: 3, start: 5, count: 2, weeks: [1, 2], place: "C301" },
  ];
  const after = [
    { name: "高等数学", teacher: "张老师", day: 1, start: 3, count: 2, weeks: [1, 2], place: "A102" },
    { name: "大学物理", teacher: "王老师", day: 3, start: 5, count: 2, weeks: [1, 2], place: "C301" },
    { name: "工程制图", teacher: "赵老师", day: 4, start: 1, count: 2, weeks: [1, 2], place: "D401" },
  ];
  const report = courseChanges.diffCourses(before, after);
  assert.strictEqual(report.total, 3);
  assert.deepStrictEqual(report.counts, { added: 1, removed: 1, time: 1, place: 1, teacher: 0, weeks: 0 });
});
t("完全相同的课表不产生变动", () => {
  const courses = [{ name: "课程A", day: 1, start: 1, count: 2, weeks: [1, 2], place: "A101" }];
  assert.strictEqual(courseChanges.diffCourses(courses, courses).total, 0);
});

console.log("account identity");
t("自动识别学生与教师账号", () => {
  assert.deepStrictEqual(
    normalizeAccountIdentity({ staffCode: "student-example", userType: "STUDENT" }),
    { operatorId: "student-example", userType: "STUDENT" }
  );
  assert.deepStrictEqual(
    normalizeAccountIdentity({ staffCode: "teacher-example", userType: "TEACHER" }),
    { operatorId: "teacher-example", userType: "TEACHER" }
  );
});
t("身份缺失时拒绝请求", () => {
  assert.throws(() => normalizeAccountIdentity({}, ""), /缺少学号或工号/);
});
t("教师同一时段的多个教学班合并显示", () => {
  const result = parser.normalizeLightApp({
    list: [
      { courseName: "示例课程", className: "一班", week: "1,2", teacherName: "甲老师", classroomName: "A101", weekDay: "1", startTime: "1", endTime: "2" },
      { courseName: "示例课程", className: "二班", week: "1,2", teacherName: "甲老师", classroomName: "A101", weekDay: "1", startTime: "1", endTime: "2" },
    ],
  });
  assert.strictEqual(result.courses.length, 1);
  assert.strictEqual(result.courses[0].className, "一班、二班");
});
t("识别同周同节的课程冲突", () => {
  const conflicts = courseChanges.findConflicts([
    { name: "课程A", day: 1, start: 1, count: 2, weeks: [1, 2] },
    { name: "课程B", day: 1, start: 2, count: 2, weeks: [2, 3] },
    { name: "课程C", day: 2, start: 1, count: 2, weeks: [1, 2] },
  ]);
  assert.strictEqual(conflicts.length, 1);
  assert.strictEqual(conflicts[0].left.name, "课程A");
  assert.strictEqual(conflicts[0].right.name, "课程B");
});

console.log("calendar");
t("生成课程日历事件", () => {
  const event = calendar.courseEvent(
    { name: "课程A", day: 1, start: 1, count: 2, place: "A101", teacher: "张老师" },
    { termStart: "2026-08-31", week: 3, campus: "liangjiang" }
  );
  const start = new Date(event.startTime * 1000);
  const end = new Date(Number(event.endTime) * 1000);
  assert.deepStrictEqual([start.getFullYear(), start.getMonth() + 1, start.getDate(), start.getHours(), start.getMinutes()], [2026, 9, 14, 8, 30]);
  assert.deepStrictEqual([end.getHours(), end.getMinutes()], [10, 10]);
});
t("生成考试日历事件", () => {
  const event = calendar.examEvent({ name: "高等数学考试", date: "2026-09-30", startTime: "09:00", endTime: "11:00", place: "A101" });
  assert.strictEqual(new Date(event.startTime * 1000).getHours(), 9);
  assert.strictEqual(new Date(Number(event.endTime) * 1000).getHours(), 11);
});

console.log("store custom data");
t("自定义课程与同步课程分开保存并合并显示", () => {
  const storage = {};
  const previousWx = global.wx;
  global.wx = {
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = value; },
    removeStorageSync: (key) => { delete storage[key]; },
  };
  store.setCourses([{ name: "同步课程" }], "2026-2027-1");
  store.setCustomCourses([{ id: "c1", name: "自定义课程", termLabel: "2026-2027-1" }]);
  assert.deepStrictEqual(store.getCourses().map((item) => item.name), ["同步课程"]);
  assert.deepStrictEqual(store.getDisplayCoursesForTerm("2026-2027-1").map((item) => item.name), ["同步课程", "自定义课程"]);
  assert.deepStrictEqual(store.getDisplayCoursesForTerm("2025-2026-2"), []);
  global.wx = previousWx;
});
t("自定义课程按当前学期自然周显示，调休日不被教务校历过滤", () => {
  const storage = {};
  const previousWx = global.wx;
  const previousPage = global.Page;
  let indexPage;
  global.wx = {
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = value; },
    removeStorageSync: (key) => { delete storage[key]; },
  };
  global.Page = (page) => { indexPage = page; };
  try {
    require("../miniprogram/pages/index/index.js");
    store.saveSettings({ termStart: "2026-08-31", weekTotal: 25, campus: "liangjiang" });
    const base = { day: 2, start: 1, count: 2, weeks: [5], place: "A101" };
    store.setCourses([Object.assign({ name: "教务周二课" }, base)], "2026-2027-1");
    store.setCustomCourses([Object.assign({ id: "manual-1", name: "手动周二课", custom: true, termLabel: "2026-2027-1" }, base)]);
    const page = {
      term: { label: "2026-2027-1" }, week: 5,
      data: { campus: "liangjiang", isEn: false, t: i18n.section("index", "zh") },
      setData(patch) { Object.assign(this.data, patch); },
    };
    indexPage.render.call(page);
    assert.deepStrictEqual(page.data.days[1].courses.map((item) => item.name), ["手动周二课"]); // 9/29 调休
    page.week = 4;
    indexPage.render.call(page);
    assert.deepStrictEqual(page.data.days[5].courses.map((item) => item.name), ["教务周二课"]); // 9/26 补课
    const next = schedule.findNextCourse({
      courses: store.getDisplayCoursesForTerm("2026-2027-1"),
      termStartISO: "2026-08-31", termLabel: "2026-2027-1", campus: "liangjiang",
      now: new Date(2026, 8, 29, 7, 0),
    });
    assert.strictEqual(next.name, "手动周二课");
  } finally {
    global.wx = previousWx;
    global.Page = previousPage;
  }
});
t("添加页沿用课表当前学期和周次", () => {
  const previousWx = global.wx;
  const previousPage = global.Page;
  let customPage;
  global.wx = { getStorageSync: () => "", setStorageSync: () => {} };
  global.Page = (page) => { customPage = page; };
  try {
    require("../miniprogram/pages/custom/custom.js");
    const page = {
      data: {}, applyLanguage() {}, refresh() {},
      setData(patch) { Object.assign(this.data, patch); },
    };
    customPage.onLoad.call(page, { term: "2026-2027-1", week: "4" });
    assert.strictEqual(page.termLabel, "2026-2027-1");
    assert.strictEqual(page.originWeek, 4);
    assert.strictEqual(page.data.weekStartIndex, 3);
    assert.ok(page.data.weekEndIndex >= page.data.weekStartIndex);
  } finally {
    global.wx = previousWx;
    global.Page = previousPage;
  }
});
t("查看已添加课程会跳到该课程实际所在周", () => {
  const storage = {};
  const previousWx = global.wx;
  const previousPage = global.Page;
  let customPage;
  let destination = "";
  global.wx = {
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = value; },
    showModal: ({ success }) => success({ confirm: true }),
    reLaunch: ({ url }) => { destination = url; },
  };
  global.Page = (page) => { customPage = page; };
  try {
    delete require.cache[require.resolve("../miniprogram/pages/custom/custom.js")];
    require("../miniprogram/pages/custom/custom.js");
    const page = {
      originWeek: 4,
      data: { t: {} },
      setData() {},
      refresh() {},
    };
    customPage.commitCourse.call(page, { id: "c-new", name: "测试课", weeks: [6], day: 2, start: 1, count: 2 });
    assert.strictEqual(destination, "/pages/index/index?week=6");
    assert.strictEqual(store.getCustomCourses()[0].name, "测试课");
  } finally {
    global.wx = previousWx;
    global.Page = previousPage;
  }
});
t("首次课表下拉刷新提示状态可持久保存", () => {
  const storage = {};
  const previousWx = global.wx;
  global.wx = {
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = value; },
    removeStorageSync: (key) => { delete storage[key]; },
  };
  try {
    assert.strictEqual(store.hasSeenPullRefreshHint(), false);
    storage.cqut_pullRefreshHintSeen = true; // 已看过旧版提示的用户也应看到新版。
    assert.strictEqual(store.hasSeenPullRefreshHint(), false);
    store.markPullRefreshHintSeen();
    assert.strictEqual(store.hasSeenPullRefreshHint(), true);
    assert.strictEqual(storage.cqut_pullRefreshHintVersion, 4);
    store.clearPullRefreshHint();
    assert.strictEqual(store.hasSeenPullRefreshHint(), false);
    assert.strictEqual(storage.cqut_pullRefreshHintSeen, undefined);
  } finally {
    global.wx = previousWx;
  }
});
t("重置小程序清空全部应用数据并回到启动登录页", () => {
  const storage = {
    cqut_courses: [{ name: "测试课程" }],
    cqut_cred: { yhm: "test", password: "test" },
    cqut_settings: { language: "en" },
    cqut_lastSync: { at: 1 },
    cqut_courseTerm: "2026-2027-1",
    cqut_courseChanges: { total: 1 },
    cqut_customCourses: [{ name: "自定义课程" }],
    cqut_exams: [{ name: "测试考试" }],
    cqut_pullRefreshHintSeen: true,
    cqut_pullRefreshHintVersion: 2,
    unrelated: "keep",
  };
  const previousWx = global.wx;
  const previousPage = global.Page;
  const previousGetApp = global.getApp;
  let mePage;
  let destination;
  const app = { autoSyncDone: false };
  global.wx = {
    getStorageSync: (key) => storage[key],
    setStorageSync: (key, value) => { storage[key] = value; },
    removeStorageSync: (key) => { delete storage[key]; },
    showModal: ({ success }) => success({ confirm: true }),
    showToast: () => {},
    reLaunch: ({ url }) => { destination = url; },
  };
  global.getApp = () => app;
  global.Page = (page) => { mePage = page; };
  try {
    delete require.cache[require.resolve("../miniprogram/pages/me/me.js")];
    require("../miniprogram/pages/me/me.js");
    assert.strictEqual(typeof mePage.unbind, "undefined");
    mePage.resetApp.call({ data: { t: {} } });
    assert.strictEqual(store.hasSeenPullRefreshHint(), false);
    assert.deepStrictEqual(store.getCourses(), []);
    assert.deepStrictEqual(store.getSettings(), {});
    assert.strictEqual(store.getCredentials(), null);
    assert.deepStrictEqual(Object.keys(storage), ["unrelated"]);
    assert.strictEqual(destination, "/pages/login/login");
    assert.strictEqual(app.autoSyncDone, true);
  } finally {
    global.wx = previousWx;
    global.Page = previousPage;
    global.getApp = previousGetApp;
  }
});

console.log("teacher adjustment helper");
t("检测教师目标时段冲突", () => {
  const selected = { id: "a", name: "课程甲", day: 1, start: 1, count: 2, weeks: [3] };
  const conflict = { id: "b", name: "课程乙", day: 2, start: 4, count: 2, weeks: [3, 4] };
  const clear = { id: "c", name: "课程丙", day: 2, start: 7, count: 2, weeks: [3] };
  const matches = teacherAdjust.findTeacherConflicts(
    [selected, conflict, clear],
    selected,
    { week: 3, day: 2, start: 3, count: 2 }
  );
  assert.deepStrictEqual(matches.map((item) => item.id), ["b"]);
});
t("忽略原课程并生成本地调课草稿", () => {
  const course = { id: "a", name: "工程力学", className: "机设2401", day: 1, start: 1, count: 2, place: "A101", weeks: [3] };
  assert.deepStrictEqual(
    teacherAdjust.findTeacherConflicts([course], course, { week: 3, day: 1, start: 1, count: 2 }),
    []
  );
  const draft = teacherAdjust.buildAdjustmentSummary({
    course,
    target: { week: 3, day: 3, start: 5, count: 2 },
    targetPlace: "B202",
    reason: "参加会议",
  }, false);
  assert.match(draft, /课程：工程力学/);
  assert.match(draft, /拟调整：第3周 周三 第5-6节，B202/);
  assert.match(draft, /不会|不会代替|仅为本机|本机生成/);
});

console.log("i18n");
t("中英文文案与变量替换", () => {
  assert.strictEqual(i18n.section("me", "zh").language, "界面语言");
  assert.strictEqual(i18n.section("me", "en").language, "Language");
  assert.strictEqual(i18n.format("Synced {n} courses", { n: 6 }), "Synced 6 courses");
});
t("英文校车线路", () => {
  const text = i18n.section("times", "en");
  const rows = campusTimes.rowsFor("mon", new Date(2026, 8, 14, 6, 0), text, true);
  assert.strictEqual(rows[0].from, "Yangjiaping Campus");
  assert.strictEqual(rows[0].to, "Liangjiang Campus");
  assert.strictEqual(rows[4].to, "via Huaxi to Yangjiaping");
});
t("登录授权文案与协议入口完整", () => {
  const zhLogin = i18n.section("login", "zh");
  assert.match(zhLogin.tip, /云服务传输处理/);
  assert.strictEqual(zhLogin.serviceAgreement, "《用户服务协议》");
  assert.strictEqual(zhLogin.privacyPolicy, "《隐私政策》");
  const appConfig = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "miniprogram", "app.json"), "utf8"));
  assert.ok(appConfig.pages.includes("pages/legal/legal"));
  const loginMarkup = fs.readFileSync(path.join(__dirname, "..", "miniprogram", "pages", "login", "login.wxml"), "utf8");
  assert.match(loginMarkup, /openServiceAgreement/);
  assert.match(loginMarkup, /openPrivacyPolicy/);
});
t("隐私政策覆盖实际处理的信息", () => {
  const privacyText = JSON.stringify(legalDocuments.zh.privacy);
  ["学号", "密码", "OpenID", "位置信息", "图片或视频", "系统日历"].forEach((keyword) => {
    assert.ok(privacyText.includes(keyword), `隐私政策缺少:${keyword}`);
  });
  assert.match(privacyText, /不会在开发者服务器持久化保存/);
  assert.match(privacyText, /不会主动读取系统剪切板/);
  assert.match(privacyText, /当前设备本地解析/);
  assert.match(JSON.stringify(legalDocuments.zh.service), /非官方校园工具/);
  const feedbackMarkup = fs.readFileSync(path.join(__dirname, "..", "miniprogram", "pages", "feedback", "feedback.wxml"), "utf8");
  assert.match(feedbackMarkup, /openPrivacyPolicy/);
  assert.match(feedbackMarkup, /consent-box/);
});

console.log("parser.importFromText(知行理工轻应用真实样本)");
const yh = fs.readFileSync(path.join(__dirname, "fixtures", "yh_course_sample.json"), "utf8");
t("解析轻应用格式", () => {
  const { courses, meta } = parser.importFromText(yh);
  assert.strictEqual(courses.length, 7);
  const first = courses.find((c) => c.name === "示例课程甲");
  assert.strictEqual(first.day, 3);
  assert.strictEqual(first.start, 1);
  assert.strictEqual(first.count, 2);
  assert.ok(first.weeks.includes(2) && first.weeks.includes(18) && !first.weeks.includes(13));
});
t("保留课程班级信息", () => {
  const { courses } = parser.normalizeLightApp({
    list: [{ courseName: "测试课", className: "示例班级", week: "1", weekDay: "1", startTime: "1", endTime: "2" }],
  });
  assert.strictEqual(courses[0].className, "示例班级");
});
t("学期元数据(maxWeek/startDay)", () => {
  const { meta } = parser.importFromText(yh);
  assert.strictEqual(meta.source, "lightapp");
  assert.strictEqual(meta.maxWeek, 21);
  assert.strictEqual(meta.weekStartISO, "2026-09-14");
});
t("页面源码包裹也能提取", () => {
  const wrapped = `<html><body><script>var res = ${yh};</script></body></html>`;
  const { courses } = parser.importFromText(wrapped);
  assert.strictEqual(courses.length, 7);
});
t("节次跨度与星期", () => {
  const { courses } = parser.importFromText(yh);
  const situ = courses.find((c) => c.name === "示例课程丁");
  assert.strictEqual(situ.start, 5);
  assert.strictEqual(situ.count, 2);
  assert.strictEqual(situ.day, 2);
  const qicheFri = courses.find((c) => c.name === "示例课程戊" && c.day === 5);
  assert.strictEqual(qicheFri.start, 7);
  assert.strictEqual(qicheFri.count, 2);
});

console.log("zfsoft 对真实登录页夹具的解析");
const html = fs.readFileSync(path.join(__dirname, "fixtures", "login_page.html"), "utf8");
t("提取 csrftoken", () => {
  const m = /id="csrftoken"[^>]*value="([^"]+)"/.exec(html);
  assert.ok(m && m[1].length > 20, "csrftoken 应能从真实页面提取");
});

console.log(`\n全部通过:${passed} 项`);
