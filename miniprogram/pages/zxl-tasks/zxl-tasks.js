// 二课自动化：只保留「二课自动签到」（本机执行）
// 已删除：自动预约、自动提交总结（服务端任务，本机无法执行，且服务端对当前账号未授权）
// 保留：运行记录（事件流）、消息提醒
const auth = require('../../lib/zxl/auth.js');
const auto = require('../../lib/zxl/auto.js');
const events = require('../../lib/zxl/events.js');
const settings = require('../../lib/zxl/settings.js');
const vip = require('../../lib/zxl/vip.js');
const time = require('../../lib/zxl/time.js');
const runtime = require('../../lib/zxl/runtime.js');
const errMod = require('../../lib/zxl/error.js');
const remote = require('../../lib/zxl/remote.js');
const grab = require('../../lib/zxl/grab.js');

Page({
  data: {
    signedIn: false,
    loading: false,
    error: '',
    gateOff: vip.GATE_OFF,
    // 二课自动签到（本机）
    autoOn: false,
    checkCount: 0,
    okCount: 0,
    failCount: 0,
    lastCheckText: '—',
    hero: { stateText: '未开启', live: false, lastText: '—', todayText: '0 次' },
    stateText: '未开启',
    live: false,
    lastText: '—',
    todayText: '0 次',
    autoLogs: [],
    // 运行记录
    chips: events.FILTER_CHIPS,
    filter: 'all',
    logs: [],
    fullLogs: [],
    expanded: false,
    // 提醒
    remindOn: false,
    subscribeText: '',
    // 本机自动抢报
    grabOn: false,
    grabMode: 'all',
    grabTitle: '',
    grabHits: 0,
    grabLast: '—',
    grabError: '',
    grabChoices: [],
    grabChoiceIndex: 0,
    // 报名面板（抢到后弹出验证码）
    signup: { show: false, sessionId: '', title: '', captcha: '', input: '', busy: false, error: '', refreshLeft: 0 },
  },

  onShow() {
    require('../../utils/theme').apply(this);
    auth.restore();
    const cfg = settings.getSettings();
    if (cfg.remind) this.setData({ remindOn: true });
    if (auth.isSignedIn()) {
      if (cfg.autoSignIn === true && !auto.isRunning()) this.startRunner();
      this.setData({ signedIn: true, autoOn: auto.isRunning() });
      this.refreshHero();
      this.loadEvents();
      this.syncGrabState();
      this.ensureGrabListener();
      this.loadGrabChoices();
      return;
    }
    this.setData({ signedIn: false, autoOn: auto.isRunning() });
    this.refreshHero();
  },

  onHide() {
    // 执行器由「二课自动签到」偏好决定，离开页面不停
    this.setData({ autoOn: auto.isRunning() });
  },

  onUnload() {
    auto.stopAutoCheckin();
    grab.stop();
    if (this._offGrab) {
      this._offGrab();
      this._offGrab = null;
    }
    this._unloaded = true;
  },

  goLogin() {
    require('../../lib/zxl/gate.js').openLogin();
  },

  // ---- 二课自动签到 ----
  toggleAutoRun() {
    runtime.tick();
    if (this.data.autoOn) {
      auto.stopAutoCheckin();
      settings.updateSettings({ autoSignIn: false });
      this.setData({ autoOn: false });
      this.refreshHero();
      runtime.toast('已停止二课自动签到');
      return;
    }
    settings.updateSettings({ autoSignIn: true });
    this.startRunner();
    runtime.toast('二课自动签到已开始');
  },

  startRunner() {
    const that = this;
    auto.resetAttempts();
    auto.onEvent((evt) => that.pushLog(evt));
    auto.startAutoCheckin({
      onPump: (rows) => {
        if (!rows || !rows.length) return;
        const ok = rows.filter((r) => r.ok).length;
        that.setData({
          checkCount: that.data.checkCount + rows.length,
          okCount: that.data.okCount + ok,
          failCount: that.data.failCount + (rows.length - ok),
        });
        that.refreshHero();
      },
    });
    this.setData({ autoOn: true });
    this.refreshHero();
  },

  // 立即跑一轮
  checkOnce() {
    const that = this;
    runtime.tick();
    auto
      .tickOnce()
      .then((rows) => {
        const ok = rows.filter((r) => r.ok).length;
        that.setData({
          checkCount: that.data.checkCount + rows.length,
          okCount: that.data.okCount + ok,
          failCount: that.data.failCount + (rows.length - ok),
        });
        that.refreshHero();
        runtime.toast(rows.length === 0 ? '当前没有可签到的活动' : '已处理 ' + rows.length + ' 个，成功 ' + ok + ' 个');
      })
      .catch((err) => runtime.toast(errMod.errorText(err, '检查失败')));
  },

  refreshHero() {
    const d = this.data;
    const stateText = d.autoOn ? '自动签到运行中' : '未开启';
    this.setData({
      hero: {
        stateText: stateText,
        live: d.autoOn,
        lastText: d.lastCheckText,
        todayText: d.checkCount + ' 次',
      },
      stateText: stateText,
      live: d.autoOn,
      lastText: d.lastCheckText,
      todayText: d.checkCount + ' 次',
    });
  },

  pushLog(evt) {
    const label = {
      'checkin-ok': '签到成功',
      'checkin-fail': '签到未确认',
      'checkin-error': '签到失败',
    }[evt.type] || evt.type;
    const stamp = time.fmtHM(time.wallClock(time.now()).minute);
    const line = stamp + ' · ' + label + (evt.title ? '：' + evt.title : '');
    this.setData({
      autoLogs: [line].concat(this.data.autoLogs).slice(0, 8),
      lastCheckText: stamp,
    });
    this.refreshHero();
  },

  // ---- 运行记录（事件流）----
  loadEvents() {
    const that = this;
    return remote
      .call('/automation/events', 'GET', {}, 20000)
      .then((raw) => {
        const list = events.decodeEvents(Array.isArray(raw) ? raw : (raw && raw.items) || []);
        that.setData({
          fullLogs: list,
          logs: events.filterEvents(list, that.data.filter).slice(0, 6),
        });
      })
      .catch(() => that.setData({ fullLogs: [], logs: [] }));
  },

  setFilter(e) {
    const key = e.currentTarget.dataset.key || 'all';
    runtime.tick();
    this.setData({
      filter: key,
      logs: events.filterEvents(this.data.fullLogs || [], key).slice(0, 6),
    });
  },

  expand() {
    runtime.tick();
    this.setData({ expanded: !this.data.expanded });
  },

  // ---- 本机自动抢报 ----
  syncGrabState() {
    const gs = grab.state();
    this.setData({
      grabOn: gs.on,
      grabMode: gs.mode,
      grabTitle: gs.title || '',
      grabHits: gs.hitCount,
      grabLast: gs.lastAt ? '刚刚' : '—',
      grabError: gs.lastErr || '',
    });
  },

  ensureGrabListener() {
    if (this._offGrab) return;
    this._offGrab = grab.onHit((item) => {
      if (this._unloaded) return;
      this.setData({ grabHits: grab.state().hitCount });
      this.beginGrabSignup(item);
    });
  },

  toggleGrabRun() {
    runtime.tick();
    if (this.data.grabOn) {
      grab.stop();
      this.syncGrabState();
      runtime.toast('已停止自动抢报');
      return;
    }
    if (this.data.grabMode === 'single' && !this.data.grabTitle) {
      runtime.toast('请先选择要抢的活动');
      return;
    }
    this.ensureGrabListener();
    grab.start({ mode: this.data.grabMode, activityId: this.data.grabActivityId || '', title: this.data.grabTitle });
    this.syncGrabState();
    runtime.toast('自动抢报已开始，发现开放中的活动会立刻弹出报名');
  },

  setGrabAll() {
    grab.stop();
    this.setData({ grabMode: 'all', grabTitle: '', grabActivityId: '' });
    this.syncGrabState();
  },

  setGrabSingle() {
    this.setData({ grabMode: 'single' });
    this.loadGrabChoices();
  },

  loadGrabChoices() {
    const that = this;
    return remote
      .listings()
      .then((rows) => {
        const list = [];
        (rows || []).forEach((raw) => {
          const r = require('../../lib/zxl/second.js').decodeListing(raw);
          if (!r || !r.ok) return;
          const item = r.value;
          const phase = require('../../lib/zxl/second.js').listingPhase(item, time.now(), false);
          if (phase === 'open' || phase === 'soon' || phase === 'full') {
            list.push({ id: item.id, title: item.title, phaseLabel: phase === 'open' ? '报名中' : phase === 'soon' ? '即将开始' : '已满员' });
          }
        });
        that.setData({ grabChoices: list });
      })
      .catch(() => that.setData({ grabChoices: [] }));
  },

  onGrabPick(e) {
    const idx = Number(e.detail.value) || 0;
    const c = this.data.grabChoices[idx];
    if (!c) return;
    grab.stop();
    this.setData({ grabMode: 'single', grabActivityId: c.id, grabTitle: c.title, grabChoiceIndex: idx, grabOn: false });
  },

  // 抢到 → 立刻申请报名会话（图片验证码由本人填写）
  beginGrabSignup(item) {
    const that = this;
    if (this.data.signup.show) return;
    runtime.toast('发现开放中的活动：' + item.title);
    remote
      .call('/automation/signup/session', 'POST', { activityId: item.id, consent: true }, 45000)
      .then((data) => that.fillSignup(data, item.title))
      .catch((err) => {
        that.setData({ grabError: errMod.errorText(err, '报名会话创建失败') });
      });
  },

  fillSignup(data, fallbackTitle) {
    const d = data || {};
    const sessionId = String(d.sessionId || '');
    const captcha = String(d.captcha || '');
    if (!/^[a-f0-9]{32}$/.test(sessionId) || captcha.indexOf('data:image/') !== 0) {
      runtime.toast('报名会话返回异常，请重试');
      return;
    }
    this.setData({
      signup: {
        show: true,
        sessionId: sessionId,
        title: String(d.title || fallbackTitle || '活动报名'),
        captcha: captcha,
        input: '',
        busy: false,
        error: '',
        refreshLeft: Number(d.refreshLeft) || 0,
      },
    });
  },

  onCaptchaInput(e) {
    this.setData({ 'signup.input': e.detail.value, 'signup.error': '' });
  },

  refreshCaptcha() {
    const sid = this.data.signup.sessionId;
    if (!sid || this.data.signup.busy) return;
    const that = this;
    this.setData({ 'signup.busy': true });
    remote
      .call('/automation/signup/' + sid + '/captcha', 'POST', { consent: true }, 45000)
      .then((data) => that.fillSignup(data, that.data.signup.title))
      .catch((err) => that.setData({ 'signup.busy': false, 'signup.error': errMod.errorText(err, '验证码刷新失败') }));
  },

  submitSignup() {
    const s = this.data.signup;
    if (!s.sessionId || s.busy) return;
    if (!/^[A-Za-z0-9]{1,12}$/.test(s.input)) {
      this.setData({ 'signup.error': '请填写图片上的验证码' });
      return;
    }
    const that = this;
    this.setData({ 'signup.busy': true, 'signup.error': '' });
    remote
      .call('/automation/signup/' + s.sessionId + '/submit', 'POST', { captcha: s.input, consent: true }, 60000)
      .then((data) => {
        const d = data || {};
        const state = String(d.state || 'uncertain');
        that.setData({ 'signup.busy': false, 'signup.show': false });
        if (state === 'success' || state === 'pending-review' || state === 'pending-draw') {
          runtime.toast(d.message || '报名已提交');
          return;
        }
        if (d.retryCaptcha === true || state === 'captcha') {
          runtime.toast('验证码不正确，请重试');
          that.setData({ 'signup.show': true });
          that.refreshCaptcha();
          return;
        }
        runtime.toast(d.message || '结果不确定，请到官方平台核对');
      })
      .catch((err) => that.setData({ 'signup.busy': false, 'signup.error': errMod.errorText(err, '报名提交失败') }));
  },

  closeSignup() {
    this.setData({ 'signup.show': false });
  },

  noop() {},

  // ---- 消息提醒 ----
  subscribe() {
    const that = this;
    auto.requestSubscribe([]).then((res) => {
      if (res.ok) settings.updateSettings({ remind: true });
      that.setData({
        remindOn: !!res.ok,
        subscribeText: res.ok
          ? '已开启 ' + res.accepted.length + ' 项提醒'
          : (res.reason === 'unsupported' ? '当前微信版本不支持订阅消息' : '未开启提醒（可稍后再试）'),
      });
    });
  },
});
