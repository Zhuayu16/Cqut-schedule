/** 账号同步的公共规则：学期参数转换与单次启动去重。 */
const store = require("./store");
const { normalizeLightApp } = require("./parser");
const { diffCourses } = require("./courseChanges");

function termToCloud(term) {
  const xnm = String((term && term.xnm) || "");
  const xqm = String((term && term.xqm) || "");
  if (!/^\d{4}$/.test(xnm) || !["3", "12"].includes(xqm)) {
    throw new Error("学期参数无效，请重新选择学期");
  }
  return {
    schoolYear: `${xnm}-${Number(xnm) + 1}`,
    term: xqm === "3" ? "1" : "2",
    termLabel: `${xnm}-${Number(xnm) + 1}-${xqm === "3" ? 1 : 2}`,
  };
}

const AUTO_SYNC_MIN_INTERVAL_MS = 6 * 60 * 60 * 1000;

function isCloudReady() {
  const app = getApp();
  return app.cloudReady || (typeof app.initCloud === "function" && app.initCloud());
}

function cloudErrorMessage(error, isEn) {
  const code = String(error && error.errCode || "");
  const suffix = /^-?\d+$/.test(code) ? ` (${code})` : "";
  return (isEn ? "Could not reach the timetable service. Please retry." : "无法连接课表同步服务，请重试。") + suffix;
}

async function syncFullTimetable(credentials, term) {
  const { schoolYear, term: cloudTerm, termLabel } = termToCloud(term);
  const { result = {} } = await wx.cloud.callFunction({
    name: "syncCloud",
    data: {
      yhm: credentials.yhm,
      password: credentials.password,
      schoolYear,
      term: cloudTerm,
      isWeek: "NO",
      week: 1,
    },
  });
  if (result.errCode !== 0) return { error: result.errMsg || "", courses: null };

  const { courses, meta } = normalizeLightApp(result.content);
  if (!courses.length) return { courses };

  const settings = store.getSettings();
  if (!settings.term || settings.term.label === termLabel) {
    if (meta.maxWeek) settings.weekTotal = meta.maxWeek;
    if (meta.weekStartISO) settings.termStart = meta.weekStartISO;
    store.saveSettings(settings);
  }
  const previousCourses = store.getCoursesForTerm(termLabel);
  const last = store.getLastSync();
  if (previousCourses.length && (!last || last.via !== "zxl")) {
    const changes = diffCourses(previousCourses, courses);
    if (changes.total) store.setCourseChanges({ ...changes, at: Date.now(), termLabel, via: "sync" });
  }
  store.setCourses(courses, termLabel);
  const accountType = result.accountType === "TEACHER" ? "TEACHER" : "STUDENT";
  store.setLastSync({ at: Date.now(), via: "sync", termLabel, accountType });
  return { courses, accountType };
}

function shouldAutoSyncOnLaunch(done, lastSyncAt, now = Date.now()) {
  if (done) return false;
  if (typeof lastSyncAt === "number" && Number.isFinite(lastSyncAt) && lastSyncAt > 0) {
    const elapsed = now - lastSyncAt;
    if (elapsed >= 0 && elapsed < AUTO_SYNC_MIN_INTERVAL_MS) return false;
  }
  return true;
}

module.exports = { termToCloud, syncFullTimetable, isCloudReady, cloudErrorMessage, shouldAutoSyncOnLaunch, AUTO_SYNC_MIN_INTERVAL_MS };
