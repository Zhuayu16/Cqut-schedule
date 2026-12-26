/**
 * 本地存储层。所有数据只存在用户手机的小程序沙箱里:
 *   courses   课表(归一化后)
 *   cred      教务凭证(仅在用户勾选「记住」时保存;可随时清除)
 *   settings  学期/学期起始日等
 *   lastSync  上次同步时间与结果
 */

const KEYS = {
  appearance: "cqut_appearance",
  calendarExports: "cqut_calendarExports",
  courses: "cqut_courses",
  cred: "cqut_cred",
  settings: "cqut_settings",
  lastSync: "cqut_lastSync",
  courseTerm: "cqut_courseTerm",
  courseChanges: "cqut_courseChanges",
  customCourses: "cqut_customCourses",
  exams: "cqut_exams",
  secondClass: "cqut_secondClass",
  aiChat: "cqut_aiChat",
  pullRefreshHintSeen: "cqut_pullRefreshHintSeen",
  pullRefreshHintVersion: "cqut_pullRefreshHintVersion",
};

const PULL_REFRESH_HINT_VERSION = 4;

function get(key, fallback) {
  try {
    const v = wx.getStorageSync(key);
    return v === "" || v === null || v === undefined ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

function set(key, value) {
  try {
    wx.setStorageSync(key, value);
  } catch (e) {
    /* 存储失败不阻塞主流程 */
  }
}

function remove(key) {
  try {
    wx.removeStorageSync(key);
  } catch (e) {
    /* ignore */
  }
}

function resetLocalData() {
  let success = true;
  for (const key of Object.values(KEYS)) {
    try {
      wx.removeStorageSync(key);
    } catch (e) {
      success = false;
    }
  }
  return success;
}

module.exports = {
  resetLocalData,
  getSecondClass: () => get(KEYS.secondClass, {}),
  saveSecondClass: (records) => wx.setStorageSync(KEYS.secondClass, records),
  getAiChat: () => get(KEYS.aiChat, []),
  setAiChat: (items) => set(KEYS.aiChat, Array.isArray(items) ? items.slice(-200) : []),
  getCourses: () => get(KEYS.courses, []),
  getCoursesForTerm: (termLabel) => {
    const savedTerm = get(KEYS.courseTerm, "");
    return savedTerm && termLabel && savedTerm !== termLabel ? [] : get(KEYS.courses, []);
  },
  getDisplayCoursesForTerm: (termLabel) => {
    const savedTerm = get(KEYS.courseTerm, "");
    const synced = savedTerm && termLabel && savedTerm !== termLabel ? [] : get(KEYS.courses, []);
    const custom = get(KEYS.customCourses, []).filter((item) => !termLabel || item.termLabel === termLabel);
    return synced.concat(custom);
  },
  getCourseTerm: () => get(KEYS.courseTerm, ""),
  setCourses: (v, termLabel) => {
    set(KEYS.courses, v);
    if (termLabel) set(KEYS.courseTerm, termLabel);
    else if (!v || !v.length) remove(KEYS.courseTerm);
  },
  getCustomCourses: () => get(KEYS.customCourses, []),
  setCustomCourses: (items) => set(KEYS.customCourses, Array.isArray(items) ? items : []),
  getExamsForTerm: (termLabel) => get(KEYS.exams, []).filter((item) => !termLabel || item.termLabel === termLabel),
  getExams: () => get(KEYS.exams, []),
  setExams: (items) => set(KEYS.exams, Array.isArray(items) ? items : []),

  getCredentials: () => get(KEYS.cred, null),
  saveCredentials: (cred) => set(KEYS.cred, cred),
  clearCredentials: () => remove(KEYS.cred),

  getSettings: () => get(KEYS.settings, {}),
  saveSettings: (s) => set(KEYS.settings, s),

  getLastSync: () => get(KEYS.lastSync, null),
  setLastSync: (info) => set(KEYS.lastSync, info),
  hasSeenPullRefreshHint: () => Number(get(KEYS.pullRefreshHintVersion, 0)) >= PULL_REFRESH_HINT_VERSION,
  markPullRefreshHintSeen: () => set(KEYS.pullRefreshHintVersion, PULL_REFRESH_HINT_VERSION),
  clearPullRefreshHint: () => {
    remove(KEYS.pullRefreshHintSeen);
    remove(KEYS.pullRefreshHintVersion);
  },
  getCourseChanges: () => get(KEYS.courseChanges, null),
  setCourseChanges: (info) => {
    if (info && info.total) set(KEYS.courseChanges, info);
    // 无新变动不抹掉尚未查看的上一份报告；用户可显式清除。
  },
  clearCourseChanges: () => remove(KEYS.courseChanges),

  getLanguage: () => {
    const settings = get(KEYS.settings, {});
    return settings.language === "en" ? "en" : "zh";
  },
  setLanguage: (language) => {
    const settings = get(KEYS.settings, {});
    settings.language = language === "en" ? "en" : "zh";
    set(KEYS.settings, settings);
  },
};
