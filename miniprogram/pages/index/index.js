const schedule = require("../../utils/schedule");
const store = require("../../utils/store");
const syncUtil = require("../../utils/sync");
const i18n = require("../../utils/i18n");
const calendar = require("../../utils/calendar");
const examUtil = require("../../utils/exams");
const aiChat = require("../../utils/aiChat");

const ROW_RPX = 110; // 单节高度
const COLORS = 12;

Page({
  data: {
    hasData: false,
    days: [],
    slots: [],
    week: 1,
    weekTotal: 25,
    weekOptions: [],
    isCurrentWeek: true,
    nowLinePercent: null,
    termLabel: "",
    termIndex: 0,
    termLabels: [],
    lastSyncLabel: "",
    notThisWeek: 0,
    campus: "liangjiang",
    gridHeight: 1100,
    nextCourse: null,
    courseChangeReport: null,
    changeSummary: "",
    holidayNoticeVisible: false,
    isTeacher: false,
    campusSignedIn: false,
    xiaoliOpen: false,
    todayFeedTitle: "",
    todayFeed: [],
    countdownItem: null,
    reminderDesc: "",
    isEn: false,
    syncing: false,
    syncProgress: 0,
    syncStage: '',
    syncFailed: false,
    t: i18n.section("index", "zh"),
  },

  onLoad(options) {
    this.applyLanguage();
    const settings = store.getSettings();
    const campus = settings.campus === "huaxi" ? "huaxi" : "liangjiang";
    const slots = schedule.periodsForCampus(campus).map((p, i) => ({
      n: i + 1,
      start: p.start,
      end: p.end,
    }));
    const terms = schedule.termOptions(new Date());
    const saved = settings.term ? terms.findIndex((t) => t.label === settings.term.label) : -1;
    const term = saved >= 0 ? terms[saved] : terms[0];
    // 学期第一周:未设置时使用校历默认值(2026-2027-1 → 2026-08-31)
    if (!settings.termStart) {
      settings.termStart = schedule.DEFAULT_TERM_START;
      store.saveSettings(settings);
    }
    this.setData({
      slots,
      terms,
      termLabels: terms.map((t) => t.label),
      termIndex: saved >= 0 ? saved : 0,
      termLabel: term.label,
      weekTotal: settings.weekTotal || 25,
      campus,
      gridHeight: slots.length * ROW_RPX,
    });
    this.term = term;
    const requestedDate = options && options.date
      ? new Date(`${options.date}T12:00:00`)
      : null;
    const requestedWeek = Number(options && options.week);
    const calculatedWeek = requestedDate && Number.isFinite(requestedDate.getTime())
      ? schedule.weekNumber(settings.termStart, requestedDate)
      : requestedWeek;
    this.week = Number.isFinite(calculatedWeek) && calculatedWeek > 0
      ? Math.min(settings.weekTotal || 25, calculatedWeek)
      : schedule.weekNumber(settings.termStart, new Date());
    this.setData({ week: this.week });
    this.render();
  },

  onShow() {
    require("../../utils/theme").apply(this);
    this.applyLanguage();
    const settings = store.getSettings();
    const campus = settings.campus === "huaxi" ? "huaxi" : "liangjiang";
    if (campus !== this.data.campus) {
      const slots = schedule.periodsForCampus(campus).map((p, i) => ({ n: i + 1, start: p.start, end: p.end }));
      this.setData({ campus, slots, gridHeight: slots.length * ROW_RPX });
    }
    this.render();
    this.loadTodayFeedExtras();
    this.startNextCourseTimer();
    this.autoSync();
    this.showPullRefreshHintOnce();
  },

  syncTabBarModal(open) {
    const bar = typeof this.getTabBar === "function" && this.getTabBar();
    if (bar && typeof bar.setModalOpen === "function") bar.setModalOpen(open);
  },

  onHide() {
    this.syncTabBarModal(false);
    this.stopNextCourseTimer();
    clearTimeout(this.pullRefreshHintTimer);
    this.pullRefreshHintTimer = null;
    this.pullRefreshHintShowing = false;
  },

  onUnload() {
    this.stopNextCourseTimer();
    clearTimeout(this.pullRefreshHintTimer);
    this.pullRefreshHintTimer = null;
    this.pullRefreshHintShowing = false;
  },

  showPullRefreshHintOnce() {
    const lastSync = store.getLastSync();
    if (!lastSync || lastSync.via !== "sync" ||
        store.hasSeenPullRefreshHint() || this.pullRefreshHintTimer || this.pullRefreshHintShowing) return;
    this.pullRefreshHintTimer = setTimeout(() => {
      this.pullRefreshHintTimer = null;
      if (store.hasSeenPullRefreshHint() || !store.getLastSync()) return;
      this.pullRefreshHintShowing = true;
      wx.showModal({
        title: this.data.t.pullRefreshHintTitle,
        content: this.data.t.pullRefreshHintContent,
        showCancel: false,
        confirmText: this.data.t.pullRefreshHintConfirm,
        success: (result) => {
          if (result.confirm) store.markPullRefreshHintSeen();
        },
        complete: () => { this.pullRefreshHintShowing = false; },
      });
    }, 1200);
  },

  onPullDownRefresh() {
    return this.sync().finally(() => wx.stopPullDownRefresh());
  },

  onShareAppMessage() {
    return {
      title: this.data.t.shareTitle,
      path: "/pages/index/index",
      imageUrl: "/assets/app-icon.png",
    };
  },

  retrySync() {
    return this.sync();
  },

  render() {
    const settings = store.getSettings();
    const all = store.getDisplayCoursesForTerm(this.term && this.term.label);
    const weekTotal = settings.weekTotal || 25;
    const now = new Date();
    const currentWeek = Math.min(weekTotal, schedule.weekNumber(settings.termStart, now));
    if (this._renderedTermStart && this._renderedTermStart !== settings.termStart &&
        this._renderedTermLabel === (this.term && this.term.label) &&
        this.week === schedule.weekNumber(this._renderedTermStart, now)) {
      this.week = currentWeek;
    }
    this._renderedTermStart = settings.termStart;
    this._renderedTermLabel = this.term && this.term.label;
    this.week = Math.min(this.week, weekTotal);
    const week = this.week;
    const dates = schedule.weekDates(settings.termStart, week, this.term && this.term.label);
    const periods = schedule.periodsForCampus(this.data.campus);
    const exams = store.getExamsForTerm(this.term && this.term.label);
    const examItems = exams
      .map((exam) => examUtil.examToGrid(exam, {
        termStart: settings.termStart,
        week,
        periods,
        isEn: this.data.isEn,
      }))
      .filter(Boolean);
    const renderItems = all.concat(examItems);
    const courseColors = new Map();
    // Give visible courses distinct colors before assigning hidden-week courses.
    const colorOrder = renderItems.filter(c => c.weeks.includes(week)).concat(renderItems.filter(c => !c.weeks.includes(week)));
    for (const course of colorOrder) {
      if (!courseColors.has(course.name)) courseColors.set(course.name, courseColors.size % COLORS);
    }

    let notThisWeek = 0;
    const dayLabels = this.data.isEn
      ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
      : schedule.DAY_LABELS;
    const days = dates.map((d, i) => {
      const courses = [];
      const teaching = d.teaching;
      for (const c of renderItems) {
        if (!c.exam && !c.custom && teaching.noClass) continue;
        const classDay = c.exam || c.custom ? i + 1 : teaching.day;
        const classWeek = c.exam || c.custom ? week : teaching.week;
        if (Number(c.day) !== classDay) continue;
        if (!c.weeks.includes(classWeek)) {
          notThisWeek++;
          continue;
        }
        const firstPeriod = periods[c.start - 1];
        const lastPeriod = periods[c.start + c.count - 2];
        const clockLabel = firstPeriod && lastPeriod ? ` · ${firstPeriod.start}-${lastPeriod.end}` : "";
        courses.push({
          renderKey: c.renderKey || c.id || `${c.name}|${c.className || ""}|${c.day}|${c.start}|${c.place || ""}`,
          name: c.name,
          start: c.start,
          teacher: c.teacher,
          place: c.place,
          shortPlace: ((c.place || '').match(/[A-Za-z]?\d{3,}[A-Za-z]?/) || [c.place || ''])[0],
          topPercent: (c.start - 1) / periods.length * 100,
          heightPercent: c.count / periods.length * 100,
          top: (c.start - 1) * ROW_RPX + 4,
          height: c.count * ROW_RPX - 10,
          color: c.exam ? 5 : courseColors.get(c.name),
          className: c.className || "",
          id: c.id || "",
          day: i + 1,
          start: c.start,
          count: c.count,
          custom: !!c.custom,
          exam: !!c.exam,
          examData: c.examData || null,
          examDate: c.examDate || "",
          examTime: c.examTime || "",
          seat: c.seat || "",
          weeksLabel: this.data.isEn && !c.exam ? englishWeeksLabel(c.weeksLabel) : c.weeksLabel,
          timeLabel: c.exam ? c.examTime : (this.data.isEn
            ? `${dayLabels[i]}, periods ${c.start}-${c.start + c.count - 1}${clockLabel}`
            : `${schedule.DAY_LABELS[i]} 第${c.start}-${c.start + c.count - 1}节${clockLabel}`),
        });
      }
      const holiday = teaching.noClass ? teaching : null;
      const holidayLabel = holiday
        ? (this.data.isEn
          ? (holiday.type === "national-day" ? "National Day" : holiday.name === "中秋节" ? "Mid-Autumn" : "Holiday")
          : holiday.name)
        : "";
      return Object.assign({}, d, { label: dayLabels[i], holidayLabel, holidayType: holiday ? holiday.type : "", courses });
    });

    const last = store.getLastSync();
    const cred = store.getCredentials();
    const courseChangeReport = store.getCourseChanges();
    const visibleChanges = courseChangeReport && courseChangeReport.termLabel === (this.term && this.term.label)
      ? courseChangeReport
      : null;
    const nextCourse = formatNextCourse(
      schedule.findNextCourse({ courses: all, termStartISO: settings.termStart, termLabel: this.term && this.term.label, campus: this.data.campus, now: new Date() }),
      this.data.isEn
    );
    const weekOptions = Array.from({ length: weekTotal }, (_, idx) => (
      this.data.isEn ? `Week ${idx + 1}` : `第 ${idx + 1} 周`
    ));
    const nowLinePercent = computeNowLinePercent(periods, new Date());
    const todayDate = new Date();
    const todayFeedTitle = formatTodayFeedTitle(todayDate, this.data.isEn);
    const { countdownItem, todayFeed } = buildTodayFeed({
      exams,
      secondActivities: this._secondListings || [],
      campusEvents: this._campusEvents || [],
      now: todayDate,
      isEn: this.data.isEn,
    });
    const classLead = settings.classLeadMinutes || 30;
    const roomLead = settings.roomChangeLeadMinutes || 10;
    const reminderDesc = this.data.isEn
      ? `Alert ${classLead}m before class, ${roomLead}m before room change; supports phone calendar`
      : `课前 ${classLead} 分钟、换教室前 ${roomLead} 分钟提醒；支持一键写入手机日历`;
    let campusSignedIn = false;
    try {
      const zxlAuth = require("../../lib/zxl/auth");
      zxlAuth.restore();
      campusSignedIn = zxlAuth.isSignedIn();
    } catch (_) {}
    this.setData({
      days,
      hasData: all.length > 0 || exams.length > 0,
      notThisWeek,
      week,
      weekTotal,
      weekOptions,
      isCurrentWeek: week === currentWeek,
      nowLinePercent,
      todayFeedTitle,
      todayFeed,
      countdownItem,
      reminderDesc,
      campusSignedIn,
      nextCourse,
      courseChangeReport: visibleChanges,
      changeSummary: visibleChanges ? formatChangeSummary(visibleChanges, this.data.isEn) : "",
      holidayNoticeVisible: !!(this.term && this.term.label === "2026-2027-1" && week >= 3 && week <= 6),
      isTeacher: (cred && cred.accountType === "TEACHER") || (last && last.accountType === "TEACHER"),
      lastSyncLabel: last
        ? `${this.data.t.synced} ${timeAgo(last.at, this.data.isEn)}${last.via === "import" ? this.data.t.imported : ""}`
        : "",
    });
  },

  applyLanguage() {
    const lang = i18n.getLanguage();
    const t = i18n.section("index", lang);
    this.setData({ isEn: lang === "en", t });
    i18n.setNavigationTitle(t.appTitle);
  },

  haptic() {
    if (this.data.themeEffects !== false && typeof wx.vibrateShort === "function") {
      try { wx.vibrateShort({ type: "light" }); } catch (_) {}
    }
  },

  prevWeek() {
    if (this.week > 1) {
      this.week--;
      this.haptic();
      this.render();
    } else if (typeof wx.showToast === "function") {
      wx.showToast({ title: this.data.isEn ? "Already at Week 1" : "已是第 1 周", icon: "none", duration: 900 });
    }
  },

  nextWeek() {
    if (this.week < this.data.weekTotal) {
      this.week++;
      this.haptic();
      this.render();
    } else if (typeof wx.showToast === "function") {
      wx.showToast({ title: this.data.isEn ? "Last week of term" : "已是本学期最后一周", icon: "none", duration: 900 });
    }
  },

  onWeekPick(e) {
    const picked = Number(e.detail.value) + 1;
    if (Number.isFinite(picked) && picked >= 1 && picked <= this.data.weekTotal && picked !== this.week) {
      this.week = picked;
      this.haptic();
      this.render();
    }
  },

  backToThisWeek() {
    const settings = store.getSettings();
    this.week = schedule.weekNumber(settings.termStart, new Date());
    this.haptic();
    this.render();
  },

  onGridTouchStart(e) {
    const touch = e.changedTouches && e.changedTouches[0];
    if (!touch) return;
    this._touchStart = { x: touch.clientX, y: touch.clientY, t: Date.now() };
  },

  onGridTouchEnd(e) {
    const start = this._touchStart;
    this._touchStart = null;
    const touch = e.changedTouches && e.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Date.now() - start.t > 700) return;
    if (Math.abs(dx) < 54 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0) this.nextWeek();
    else this.prevWeek();
  },

  copyDetailPlace() {
    const place = this.data.detail && this.data.detail.place;
    if (!place) return;
    this.haptic();
    wx.setClipboardData({
      data: place,
      success: () => wx.showToast({ title: this.data.isEn ? "Room copied" : "已复制教室", icon: "none" }),
    });
  },

  onTermChange(e) {
    const idx = Number(e.detail.value);
    const term = this.data.terms[idx];
    this.term = term;
    this.setData({ termIndex: idx, termLabel: term.label });
    store.saveSettings(Object.assign({}, store.getSettings(), { term }));
    this.week = 1;
    this.render();
    this.autoSync();
  },

  goImport() {
    wx.navigateTo({ url: "/pages/import/import" });
  },

  goSync() {
    return this.sync();
  },

  toggleLanguage() {
    const language = this.data.isEn ? "zh" : "en";
    store.setLanguage(language);
    this.applyLanguage();
    this.render();
    wx.showToast({
      title: language === "en" ? "Switched to English" : "已切换为中文",
      icon: "none",
    });
  },

  goMe() {
    wx.navigateTo({ url: "/pages/me/me" });
  },

  goTheme() {
    wx.navigateTo({ url: "/pages/theme/theme" });
  },

  goLiangjiangMap() {
    this.openCampusMap("liangjiang");
  },

  goHuaxiMap() {
    this.openCampusMap("huaxi");
  },

  switchCampus(e) {
    const campus = e.currentTarget.dataset.campus === "huaxi" ? "huaxi" : "liangjiang";
    if (campus === this.data.campus) return;
    this.haptic();
    const slots = schedule.periodsForCampus(campus).map((p, i) => ({
      n: i + 1,
      start: p.start,
      end: p.end,
    }));
    store.saveSettings(Object.assign({}, store.getSettings(), { campus }));
    this.setData({ campus, slots, gridHeight: slots.length * ROW_RPX }, () => {
      this.render();
      wx.showToast({
        title: campus === "huaxi" ? this.data.t.huaxiApplied : this.data.t.liangjiangApplied,
        icon: "none",
      });
    });
  },

  goCampusTimes() {
    wx.navigateTo({ url: `/pages/times/times?campus=${this.data.campus}` });
  },

  goCustom() {
    wx.navigateTo({ url: `/pages/custom/custom?term=${this.term.label}&week=${this.week}` });
  },

  goTeacher() {
    wx.navigateTo({ url: "/pages/teacher/teacher" });
  },

  goReminder() {
    wx.navigateTo({ url: "/pages/reminder/reminder" });
  },

  goSecondTab() {
    wx.switchTab({ url: "/pages/second/second" });
  },

  goCampusSignIn() {
    require("../../utils/loginEntry").openLegacy(true);
  },

  onCountdownTap() {
    const item = this.data.countdownItem;
    if (!item) return;
    if (item.target === "second") wx.switchTab({ url: "/pages/second/second" });
    else if (item.target === "work") wx.switchTab({ url: "/pages/work/work" });
    else wx.navigateTo({ url: "/pages/custom/custom" });
  },

  onFeedTap(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const item = this.data.todayFeed[idx];
    if (!item) return;
    this.haptic();
    if (item.kind === "second") {
      wx.switchTab({ url: "/pages/second/second" });
    } else if (item.kind === "intel") {
      wx.navigateTo({ url: "/pages/zxl-services/zxl-services?tab=intel" });
    } else if (item.kind === "exam") {
      wx.navigateTo({ url: "/pages/custom/custom" });
    }
  },

  loadTodayFeedExtras() {
    let zxlRemote, zxlSecond, campusSession;
    try {
      campusSession = require("../../utils/campusSession");
      zxlRemote = require("../../lib/zxl/remote");
      zxlSecond = require("../../lib/zxl/second");
    } catch (_) {
      return;
    }
    if (this._feedLoadedAt && Date.now() - this._feedLoadedAt < 180000) return;
    campusSession.ensureSignedIn().then((ok) => {
      if (!ok) return;
      this._feedLoadedAt = Date.now();
      return Promise.all([
        zxlRemote.listings().then((raw) => {
          const decoded = zxlSecond.decodeListings(raw);
          this._secondListings = decoded.list || [];
        }).catch(() => {}),
        zxlRemote.call("/campus-events", "GET", {}, 20000).then((data) => {
          const list = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : [];
          this._campusEvents = list;
        }).catch(() => {}),
      ]).then(() => {
        this.render();
      });
    });
  },

  goNextCourse() {
    const next = this.data.nextCourse;
    if (!next) return;
    this.week = next.week;
    this.render();
    const day = this.data.days[next.day - 1];
    const course = day && day.courses.find((item) => item.name === next.name && item.start === next.start);
    if (course) {
      this.syncTabBarModal(true);
      this.setData({ detail: course });
    }
  },

  openCourseChanges() {
    const report = this.data.courseChangeReport;
    if (!report) return;
    wx.navigateTo({ url: "/pages/changes/changes?term=" + encodeURIComponent(report.termLabel || "") });
  },

  openHolidayNotice() {
    wx.navigateTo({ url: "/pages/holiday/holiday" });
  },

  dismissCourseChanges() {
    store.clearCourseChanges();
    this.setData({ courseChangeReport: null, changeSummary: "" });
  },

  addDetailToCalendar() {
    const course = this.data.detail;
    if (!course) return;
    const settings = store.getSettings();
    const event = course.exam
      ? calendar.examEvent(course.examData)
      : calendar.courseEvent(course, {
        termStart: settings.termStart,
        week: this.week,
        campus: this.data.campus,
        classLeadMinutes: settings.classLeadMinutes || 30,
      });
    if (!event || typeof wx.addPhoneCalendar !== "function") {
      wx.showToast({ title: this.data.t.calendarUnsupported, icon: "none" });
      return;
    }
    if (this.calendarAdding) return;
    this.calendarAdding = true;
    require("../../utils/calendarRecords").add(event, (settings.term || {}).label || store.getCourseTerm())
      .then((result) => wx.showToast({ title: result.skipped ? (this.data.isEn ? "Already recorded; check calendar" : "本机已记录，请查看手机日历") : this.data.t.calendarAdded, icon: "none" }))
      .catch(() => wx.showToast({ title: this.data.t.calendarFailed, icon: "none" }))
      .finally(() => { this.calendarAdding = false; });
  },

  startNextCourseTimer() {
    this.stopNextCourseTimer();
    this.nextCourseTimer = setInterval(() => this.render(), 60000);
  },

  stopNextCourseTimer() {
    if (this.nextCourseTimer) clearInterval(this.nextCourseTimer);
    this.nextCourseTimer = null;
  },

  openCampusMap(campus) {
    const url = `/pages/map/map?campus=${campus}`;
    wx.navigateTo({
      url,
      fail: () => {
        // 页面栈达到上限时，改用重定向，确保地图仍能打开。
        wx.redirectTo({
          url,
          fail: (e) => {
            wx.showToast({ title: this.data.t.mapFailed, icon: "none" });
          },
        });
      },
    });
  },

  onCourseTap(e) {
    const { di, ci } = e.currentTarget.dataset;
    const day = this.data.days[Number(di)];
    const course = day && day.courses[Number(ci)];
    if (course) {
      this.haptic();
      this.syncTabBarModal(true);
      this.setData({ detail: course });
    }
  },

  closeDetail() {
    this.setData({ detail: null });
    this.syncTabBarModal(false);
  },

  openXiaoli() {
    this.haptic();
    this.syncTabBarModal(true);
    this.setData({ xiaoliOpen: true });
  },

  closeXiaoli() {
    this.setData({ xiaoliOpen: false });
    this.syncTabBarModal(false);
  },

  onXiaoliClear() {
    if (!aiChat.getState().messages.length) return;
    const isEn = this.data.isEn;
    wx.showModal({
      title: isEn ? "Clear chat" : "清空对话",
      content: isEn ? "This deletes all Xiaoli messages stored on this device." : "将删除本机保存的全部小理对话记录，无法恢复。",
      confirmText: isEn ? "Clear" : "清空",
      cancelText: isEn ? "Cancel" : "取消",
      success: (result) => {
        if (result.confirm) aiChat.clear();
      },
    });
  },

  noop() {},

  /** 有记住的凭证时静默刷新(距上次同步超 6 小时才自动同步，避免频繁登录 UIS 顶掉校园卡会话)。 */
  async autoSync() {
    const app = getApp();
    const cred = store.getCredentials();
    if (!cred || !cred.yhm || !cred.password || this.data.syncing || app.autoSyncDone) return;
    const last = store.getLastSync();
    const label = this.term && this.term.label;
    const sameTermAt = last && last.via === "sync" && last.termLabel === label &&
      store.getCoursesForTerm(label).length ? last.at : 0;
    if (!syncUtil.shouldAutoSyncOnLaunch(app.autoSyncDone, sameTermAt)) return;
    // 先记下「本次启动已尝试」，避免 onShow 反复触发；失败则由 sync() 内部兜底补拉
    app.autoSyncDone = true;
    await this.sync(cred, { silent: true });
  },

  // 教务云同步失败时的回退：用校园服务的 /schedule 拉课表（写入本地同格式）
  async fallbackScheduleSync(silent) {
    try {
      const zauth = require('../../lib/zxl/auth');
      zauth.restore();
      if (!zauth.isSignedIn()) return false;
      this.setData({ syncing: true, syncProgress: 30, syncStage: '教务同步失败，改用校园服务拉取课表', syncFailed: false });
      const r = await require('../../lib/zxl/bridge').syncTimetableFromZxl({ force: true });
      if (!r || !r.courses || !r.courses.length) return false;
      this.render();
      if (!silent) wx.showToast({ title: '课表已同步', icon: 'none' });
      return true;
    } catch (e) {
      return false;
    }
  },

  async sync(credOverride, options) {
    if (this.data.syncing) return;
    const silent = !!(options && options.silent);
    const cred = credOverride || store.getCredentials();
    if (!cred || !cred.yhm || !cred.password) {
      if (!silent) require("../../utils/loginEntry").open();
      return;
    }
    if (!syncUtil.isCloudReady()) {
      const okFb = await this.fallbackScheduleSync(silent);
      if (okFb) return;
      const message = syncUtil.cloudErrorMessage(null, this.data.isEn);
      this.setData({ syncFailed: true, syncStage: message });
      if (!silent) wx.showToast({ title: message, icon: 'none' });
      return;
    }
    this.setData({ syncing: true, syncProgress: 20, syncStage: "", syncFailed: false });
    try {
      const { courses, error, accountType } = await syncUtil.syncFullTimetable(cred, this.term);
      if (!courses || !courses.length) {
        const message = courses ? this.data.t.noCourses
          : i18n.safeError(error, this.data.t.syncFailed, this.data.isEn ? "en" : "zh");
        // 教务云同步没拿到 → 回退 /schedule（校园服务接口）
        const okFallback = await this.fallbackScheduleSync(silent);
        if (okFallback) return;
        this.setData({ syncFailed: true, syncStage: message });
        if (!silent) wx.showToast({ title: message, icon: 'none' });
        return;
      }
      const current = store.getCredentials();
      if (current && current.yhm === cred.yhm && current.password === cred.password) {
        store.saveCredentials({ ...current, accountType });
      }
      this.render();
      this.showPullRefreshHintOnce();
      if (!silent) wx.showToast({
        title: i18n.format(this.data.t.syncedCourses, { n: courses.length }),
        icon: "none",
        duration: 1800,
      });
    } catch (e) {
      const okFallback = await this.fallbackScheduleSync(silent);
      if (!okFallback) {
        const message = syncUtil.cloudErrorMessage(e, this.data.isEn);
        this.setData({ syncFailed: true, syncStage: message });
        if (!silent) wx.showToast({ title: message, icon: 'none', duration: 2500 });
      }
    } finally {
      this.setData({ syncing: false });
    }
  },
});

function timeAgo(ts, isEn) {
  const diff = Date.now() - ts;
  if (diff < 60000) return isEn ? "just now" : "刚刚";
  if (diff < 3600000) return isEn ? `${Math.floor(diff / 60000)} min ago` : `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return isEn ? `${Math.floor(diff / 3600000)} hr ago` : `${Math.floor(diff / 3600000)} 小时前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatChangeSummary(report, isEn) {
  const counts = report.counts || {};
  const labels = isEn
    ? { added: "new", removed: "removed", time: "time", place: "room", teacher: "teacher", weeks: "weeks" }
    : { added: "新增", removed: "取消", time: "时间", place: "教室", teacher: "教师", weeks: "周次" };
  const parts = ["added", "removed", "time", "place", "teacher", "weeks"]
    .filter((key) => Number(counts[key]) > 0)
    .map((key) => `${labels[key]} ${counts[key]}`);
  return parts.join(" · ");
}

function formatChangeDetails(report, isEn) {
  const days = isEn ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : schedule.DAY_LABELS;
  const time = (course) => {
    const end = course.start + course.count - 1;
    return isEn ? `${days[course.day - 1]} P${course.start}-${end}` : `${days[course.day - 1]} 第${course.start}-${end}节`;
  };
  const place = (value) => value || (isEn ? "TBA" : "待定");
  const weeks = (course) => course.weeks.join(",");
  const lines = (report.items || []).slice(0, 6).map((item) => {
    if (item.type === "added") return `${isEn ? "New" : "新增"}｜${item.after.name}\n${time(item.after)} · ${place(item.after.place)}`;
    if (item.type === "removed") return `${isEn ? "Removed" : "取消"}｜${item.before.name}\n${time(item.before)} · ${place(item.before.place)}`;
    const details = [];
    if (item.fields.includes("time")) details.push(`${time(item.before)} → ${time(item.after)}`);
    if (item.fields.includes("place")) details.push(`${place(item.before.place)} → ${place(item.after.place)}`);
    if (item.fields.includes("teacher")) details.push(`${item.before.teacher || "—"} → ${item.after.teacher || "—"}`);
    if (item.fields.includes("weeks")) details.push(`${isEn ? "Weeks" : "周次"} ${weeks(item.before)} → ${weeks(item.after)}`);
    return `${isEn ? "Changed" : "调整"}｜${item.after.name}\n${details.join("；")}`;
  });
  const remaining = Math.max(0, Number(report.total) - lines.length);
  if (remaining) lines.push(isEn ? `${remaining} more change(s)` : `另有 ${remaining} 项变动`);
  return lines.join("\n\n");
}

function englishWeeksLabel(value) {
  return String(value || "")
    .replace(/\(单\)/g, " (odd weeks)")
    .replace(/\(双\)/g, " (even weeks)")
    .replace(/周/g, "")
    .replace(/，/g, ", ")
    .trim();
}

function formatNextCourse(course, isEn) {
  if (!course) return null;
  const now = new Date();
  const start = new Date(course.startAt);
  const end = new Date(course.endAt);
  const pad = (n) => String(n).padStart(2, "0");
  const clock = `${pad(start.getHours())}:${pad(start.getMinutes())}-${pad(end.getHours())}:${pad(end.getMinutes())}`;
  const minutes = Math.max(0, Math.ceil((start.getTime() - now.getTime()) / 60000));
  let statusLabel;
  if (course.ongoing) statusLabel = isEn ? "In class now" : "正在上课";
  else if (minutes < 60) statusLabel = isEn ? `In ${minutes} min` : `${minutes} 分钟后`;
  else if (start.toDateString() === now.toDateString()) statusLabel = isEn ? "Later today" : "今天稍后";
  else {
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    statusLabel = start.toDateString() === tomorrow.toDateString()
      ? (isEn ? "Tomorrow" : "明天")
      : `${start.getMonth() + 1}/${start.getDate()}`;
  }
  return Object.assign({}, course, {
    statusLabel,
    clock,
    startClock: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
    endClock: `${pad(end.getHours())}:${pad(end.getMinutes())}`,
  });
}

function toMinutes(hhmm) {
  const parts = String(hhmm || "").split(":");
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

function computeNowLinePercent(periods, now) {
  if (!Array.isArray(periods) || !periods.length) return null;
  const cur = now.getHours() * 60 + now.getMinutes();
  const firstStart = toMinutes(periods[0].start);
  const lastEnd = toMinutes(periods[periods.length - 1].end);
  if (firstStart === null || lastEnd === null || cur < firstStart || cur > lastEnd) return null;
  const count = periods.length;
  for (let i = 0; i < count; i++) {
    const s = toMinutes(periods[i].start);
    const e = toMinutes(periods[i].end);
    if (s === null || e === null) continue;
    if (cur >= s && cur <= e) {
      const frac = e > s ? (cur - s) / (e - s) : 0;
      return Math.round(((i + frac) / count) * 1000) / 10;
    }
    const next = periods[i + 1];
    if (next) {
      const ns = toMinutes(next.start);
      if (ns !== null && cur > e && cur < ns) {
        return Math.round(((i + 1) / count) * 1000) / 10;
      }
    }
  }
  return null;
}

function formatTodayFeedTitle(now, isEn) {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const weekdaysZh = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const weekdaysEn = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return isEn
    ? `Today · ${m}/${d} ${weekdaysEn[now.getDay()]}`
    : `今天 · ${m}月${d}日 ${weekdaysZh[now.getDay()]}`;
}

function sameLocalDay(ms, now) {
  if (!ms) return false;
  const d = new Date(ms);
  return d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
}

function fmtHMFromMs(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function buildTodayFeed({ exams, secondActivities, campusEvents, now, isEn }) {
  const pad = (n) => String(n).padStart(2, "0");
  const todayISO = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const nowMs = now.getTime();
  const items = [];
  const upcomingExams = [];

  (exams || []).forEach((ex, idx) => {
    if (!ex || !ex.date) return;
    if (ex.date === todayISO) {
      items.push({
        id: `exam-${ex.id || idx}`,
        kind: "exam",
        tone: "exam",
        startText: ex.start || (isEn ? "All day" : "全天"),
        endText: ex.end || "",
        category: isEn ? "Campus · Exam" : "校园 · 考试",
        badge: ex.seat ? `${isEn ? "Seat" : "座号"} ${ex.seat}` : (isEn ? "Today" : "今日"),
        title: ex.name,
        meta: ex.place || "",
        sortKey: ex.start || "00:00",
      });
    } else {
      const target = new Date(`${ex.date}T00:00:00`).getTime();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const diffDays = Math.round((target - todayStart) / 86400000);
      if (diffDays > 0 && diffDays <= 45) {
        upcomingExams.push({ diffDays, exam: ex });
      }
    }
  });

  const openSecond = [];
  (secondActivities || []).forEach((act) => {
    if (!act) return;
    const isTodayAct = sameLocalDay(act.startMs, now);
    const isEnrollingNow = nowMs >= act.signupStartMs && nowMs < act.signupEndMs && nowMs < act.endMs;
    if (isEnrollingNow) openSecond.push(act);
    if (isTodayAct || (isEnrollingNow && items.length < 4)) {
      const catShort = act.moduleName || (require("../../lib/zxl/second").CATEGORY_SHORT[act.category]) || "二课";
      items.push({
        id: `second-${act.id}`,
        kind: "second",
        tone: "second",
        startText: isTodayAct ? fmtHMFromMs(act.startMs) : (isEn ? "Open" : "报名中"),
        endText: isTodayAct ? fmtHMFromMs(act.endMs) : "",
        category: isEn ? `2nd Class · ${catShort}` : `二课 · ${catShort}`,
        badge: act.points > 0 ? `${act.points} ${isEn ? "pts" : "分值"}` : (isEn ? "Open" : "报名中"),
        title: act.title,
        meta: [act.place, act.organizer].filter(Boolean).join(" · "),
        sortKey: isTodayAct ? fmtHMFromMs(act.startMs) : "23:58",
      });
    }
  });

  (campusEvents || []).slice(0, 6).forEach((ev, idx) => {
    if (!ev) return;
    const dateStr = String(ev.date || ev.timeText || "");
    if (!dateStr || dateStr.includes(todayISO) || dateStr.includes(`${now.getMonth() + 1}月${now.getDate()}日`) || items.length < 3) {
      items.push({
        id: `intel-${ev.id || ev.eventId || idx}`,
        kind: "intel",
        tone: "intel",
        startText: isEn ? "Event" : "校园",
        endText: "",
        category: isEn ? "Campus · Intel" : "校园 · 动态",
        badge: ev.tag || "",
        title: String(ev.title || ev.name || "校园动态"),
        meta: [ev.timeText || ev.date, ev.place || ev.location].filter(Boolean).join(" · "),
        sortKey: "23:59",
      });
    }
  });

  items.sort((a, b) => String(a.sortKey).localeCompare(String(b.sortKey)));

  let countdownItem = null;
  upcomingExams.sort((a, b) => a.diffDays - b.diffDays);
  if (upcomingExams.length) {
    const nearest = upcomingExams[0];
    const pct = Math.max(12, Math.min(96, Math.round(((30 - Math.min(30, nearest.diffDays)) / 30) * 100)));
    countdownItem = {
      daysLabel: isEn ? `${nearest.diffDays}d` : `${nearest.diffDays} 天`,
      title: nearest.exam.name,
      subtitle: `${nearest.exam.date}${nearest.exam.start ? " " + nearest.exam.start : ""}${nearest.exam.place ? " · " + nearest.exam.place : ""}`,
      extraCount: Math.max(0, upcomingExams.length - 1),
      percent: pct,
      target: "custom",
    };
  } else if (openSecond.length) {
    const first = openSecond[0];
    const leftHours = Math.max(1, Math.ceil((first.signupEndMs - nowMs) / 3600000));
    const daysLabel = leftHours >= 24
      ? (isEn ? `${Math.ceil(leftHours / 24)}d` : `${Math.ceil(leftHours / 24)} 天`)
      : (isEn ? `${leftHours}h` : `${leftHours} 小时`);
    countdownItem = {
      daysLabel,
      title: first.title,
      subtitle: isEn ? "Second Classroom open for signup" : `二课报名截止倒计时 · ${first.organizer || ""}`,
      extraCount: Math.max(0, openSecond.length - 1),
      percent: Math.max(18, Math.min(92, 100 - Math.min(82, leftHours * 2))),
      target: "second",
    };
  }

  return { countdownItem, todayFeed: items.slice(0, 6) };
}
