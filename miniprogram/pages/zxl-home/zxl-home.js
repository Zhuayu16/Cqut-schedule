// 数据源总览：验证整条链路（登录 → /schedule → 解码 → 今日课表）
// 也是各功能页的入口

const auth = require('../../lib/zxl/auth.js');
const account = require('../../lib/zxl/account.js');
const remote = require('../../lib/zxl/remote.js');
const S = require('../../lib/zxl/schedule.js');
const TT = require('../../lib/zxl/timetable.js');
const time = require('../../lib/zxl/time.js');
const runtime = require('../../lib/zxl/runtime.js');
const errMod = require('../../lib/zxl/error.js');

Page({
  data: {
    signedIn: false,
    nickname: '',
    maskedId: '',
    phase: 'idle', // idle | loading | ready | error
    error: '',
    weekLabel: '',
    todayLabel: '',
    classes: [],
    conflicts: 0,
    features: [
      { key: 'services', title: '校园服务', desc: '图书馆 · 自习室 · 体测 · 签到', url: '/pages/zxl-services/zxl-services' },
      { key: 'directory', title: '信息查询', desc: '教师 · 校领导', url: '/pages/zxl-directory/zxl-directory' },
      { key: 'tasks', title: '自动化', desc: '抢名额 · 自动签到', url: '/pages/zxl-tasks/zxl-tasks' },
      { key: 'eval', title: '评教与学业', desc: '一键评教 · 学业评估', url: '/pages/zxl-eval/zxl-eval' },
      { key: 'calendar', title: '校历', desc: '停课 · 调休补课', url: '/pages/zxl-calendar/zxl-calendar' },
      { key: 'certs', title: '证书与考试', desc: '考试日历 · 报名时间', url: '/pages/zxl-certs/zxl-certs' },
      { key: 'notices', title: '通知公告', desc: '校园通知 · 未读提醒', url: '/pages/zxl-notices/zxl-notices' },
      { key: 'fitness', title: '体测与报名', desc: '体测成绩 · 我的报名记录', url: '/pages/zxl-fitness/zxl-fitness' }
    ]
  },

  onShow() {
    require("../../utils/theme").apply(this);
    auth.restore();
    const signedIn = auth.isSignedIn();
    const card = account.accountCard();
    this.setData({
      signedIn: signedIn,
      nickname: (card && card.nickname) || '',
      maskedId: (card && card.maskedId) || ''
    });
    if (signedIn) {
      this.load();
    }
  },

  onPullDownRefresh() {
    const that = this;
    this.load(true).then(() => wx.stopPullDownRefresh());
  },

  load(force) {
    const that = this;
    this.setData({ phase: 'loading', error: '' });
    return remote
      .schedule(force)
      .then((res) => {
        const semester = res.semester;
        const decoded = S.decodeSchedule(res.sessions, semester);
      // 校历调休：停课日移除、调休日补课
      var CalMod = require('../../lib/zxl/calendar.js');
      CalMod.refreshCalendar(false).catch(function () {});
      var adjusted = decoded.ok ? CalMod.applyCalendar(decoded.value, semester.firstMonday, CalMod.calendar()) : decoded;
        if (!decoded.ok) {
          throw new Error('课表格式有变化：' + (decoded.error[0] ? decoded.error[0].path : ''));
        }
        const sessions = adjusted;
        const nowMs = time.now();
        const clock = time.wallClock(nowMs);
        const tt = TT.timetableOf('huaxi');
        const todays = S.classesOnDay(sessions, tt, semester, clock.day);
        const week = S.weekOf(semester, clock.day);
        that.setData({
          phase: 'ready',
          weekLabel: week.kind === 'in' ? '第 ' + week.week + ' 周 · ' + semester.name : semester.name,
          todayLabel: time.WEEKDAY_CN[clock.weekday] + ' · ' + time.fmtMonthDay(clock.day),
          classes: todays.map((s) => ({
            id: s.id,
            course: s.course,
            time: (s.verified ? '' : '约 ') + time.fmtHM(s.start) + '–' + time.fmtHM(s.end),
            place: s.building + (s.zone ? s.zone : '') + (s.zone ? '' : ''),
            room: s.room,
            teacher: s.teacher || '',
            now: clock.minute >= s.start && clock.minute < s.end
          })),
          conflicts: S.findConflicts(sessions).length
        });
      })
      .catch((err) => {
        that.setData({ phase: 'error', error: errMod.errorText(err, '课表暂时取不到') });
      });
  },

  goFeature(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.url) {
      runtime.toast('该功能正在接入');
      return;
    }
    runtime.tick();
    wx.navigateTo({ url: item.url });
  },

  goLogin() {
    require('../../lib/zxl/gate.js').openLogin();
  },

  doLogout() {
    const that = this;
    runtime.confirm('退出登录', '将清除本机会话，课表数据也会一起清掉').then((ok) => {
      if (!ok) return;
      auth.logout(true).then(() => {
        campusSession.pauseAutoBridge();
        that.setData({ signedIn: false, phase: 'idle', classes: [], nickname: '', maskedId: '' });
        runtime.toast('已退出');
      });
    });
  }
});
