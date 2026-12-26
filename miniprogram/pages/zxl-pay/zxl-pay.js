// 校园码（付款码）：对应文档 §16.3 + §12.2
// 状态机 payStep 驱动，页面只做渲染与取码

const card = require('../../lib/zxl/card.js');
const auth = require('../../lib/zxl/auth.js');
const account = require('../../lib/zxl/account.js');
const api = require('../../lib/zxl/api.js');
const time = require('../../lib/zxl/time.js');
const runtime = require('../../lib/zxl/runtime.js');
const errMod = require('../../lib/zxl/error.js');
const appStore = require('../../utils/store');

Page({
  data: {
    tag: 'hidden',
    display: '',
    secondsText: '',
    timerPercent: 0,
    errorText: '',
    slow: false,
    needsLogin: false,
    authFailed: false,
    renewing: false,
    member: false,
    balanceText: '',
    balanceHidden: true
  },

  onLoad() {
    this.state = card.PAY_INITIAL;
    this.timer = null;
    this.slowTimer = null;
    this.drawTimer = null;
  },

  onShow() {
    require("../../utils/theme").apply(this);
    auth.restore();
    if (!auth.isSignedIn()) {
      this.setData({ needsLogin: true, tag: 'error', errorText: '登录后可展示校园码' });
      return;
    }
    this.startPaySession();
  },

  startPaySession() {
    this._autoRelogged = false;
    this.setData({ needsLogin: false, authFailed: false, renewing: false, balanceText: '' });
    this.boostBrightness();
    this.dispatch({ type: 'SHOW' });
    this.startTimer();
  },

  boostBrightness() {
    if (typeof wx.getScreenBrightness !== 'function' || typeof wx.setScreenBrightness !== 'function') return;
    wx.getScreenBrightness({
      success: (res) => {
        if (typeof res.value === 'number') {
          this._origBrightness = res.value;
          if (res.value < 0.85) {
            wx.setScreenBrightness({ value: 0.85 });
          }
        }
      }
    });
  },

  restoreBrightness() {
    if (typeof this._origBrightness === 'number' && typeof wx.setScreenBrightness === 'function') {
      const value = this._origBrightness;
      this._origBrightness = null;
      wx.setScreenBrightness({ value });
    }
  },

  onHide() {
    this.teardown();
  },

  onUnload() {
    this.teardown();
  },

  teardown() {
    this.restoreBrightness();
    if (this.timer) clearInterval(this.timer);
    if (this.slowTimer) clearTimeout(this.slowTimer);
    if (this.drawTimer) clearTimeout(this.drawTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.watchdog) clearTimeout(this.watchdog);
    this.retryTimer = null;
    this.watchdog = null;
    this.timer = null;
    this.slowTimer = null;
    this.drawTimer = null;
    if (this.state && this.state.view && this.state.view.tag !== 'hidden') {
      this.state = card.payStep(this.state, { type: 'HIDE' }).state;
    }
    card.dropPrimed();
  },

  startTimer() {
    const that = this;
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      that.dispatch({ type: 'TICK', now: time.now() });
      that.sync();
    }, 1000);
  },

  // 状态机入口：effect 触发取码
  dispatch(event) {
    const before = this.state;
    const result = card.payStep(before, event);
    this.state = result.state;
    if (result.effect && result.effect.kind === 'fetch') {
      this.fetch(result.effect.seq);
    }
    this.sync();
  },

  fetch(seq) {
    const that = this;
    if (this.watchdog) clearTimeout(this.watchdog);
    // 看门狗：25 秒仍未落地就按失败处理（否则会一直转圈）
    this.watchdog = setTimeout(() => {
      if (that.state.seq !== seq) return;
      if (that.state.view && that.state.view.tag !== 'loading') return;
      that.handlePayFailure(seq, api.ApiError('timeout', '取码超时，请重试'));
    }, 25000);
    if (this.slowTimer) clearTimeout(this.slowTimer);
    this.slowTimer = setTimeout(() => {
      if (that.state.view.tag === 'loading') that.setData({ slow: true });
    }, 3000);

    card
      .takePayCode()
      .then((code) => {
        if (seq !== that.state.seq) return;
        clearTimeout(that.slowTimer);
        if (that.watchdog) clearTimeout(that.watchdog);
        that.setData({ slow: false });
        that._retryCount = 0;
        that.dispatch({ type: 'LOADED', seq: seq, code: code, now: time.now() });
      })
      .catch((err) => {
        if (seq !== that.state.seq) return;
        clearTimeout(that.slowTimer);
        if (that.watchdog) clearTimeout(that.watchdog);
        // 校园卡「授权/会话未通过校验」这类拒绝，先静默重登一次再取码；仍失败才让用户手动登录
        const reason = errMod.errorText(err, '取码失败，请稍后重试');
        const looksAuth =
          (err && (err.code === 'unauthorized' || err.code === 'expired')) ||
          /校园卡|授权|会话.{0,8}(失效|过期|未通过)/.test(reason);
        if (looksAuth && !that._silentTried && that.canSilentRenew()) {
          that._silentTried = true;
          that.silentRenewAndFetch(seq);
          return;
        }
        that.handlePayFailure(seq, err);
      });
  },

  handlePayFailure(seq, error, renewalFailed = false) {
    if (seq !== this.state.seq) return;
    const reason = errMod.errorText(error, '取码失败，请稍后重试');
    const authFailed = renewalFailed || (error && error.code === 'unauthorized') ||
      /重新登录|授权.{0,8}(拒绝|失败|校验)|会话.{0,8}(失效|过期|未通过校验)/.test(reason);
    this.setData({
      slow: false,
      renewing: false,
      authFailed,
      needsLogin: authFailed,
      ...(authFailed ? { balanceText: '' } : {}),
    });
    this.dispatch({ type: 'FAILED', seq, reason, now: time.now(), retryable: !authFailed });
    // 会话类失败：自动重试（含静默重登），不需要用户手动点
    const needVerify = !!(error && error.code === 'verification');
    const cardAuth = !needVerify && /校园卡|重新登录|授权|会话/.test(reason);
    this.setData({ cardAuthIssue: cardAuth, needVerify: needVerify });
    // verification 是学校要求人工验证一次，重试没有意义，不排自动重试
    if ((authFailed || cardAuth) && !needVerify) this.scheduleRetry();
  },

  // 自动重试：10s → 20s → 40s，最多 4 次；每次先尝试静默重登
  scheduleRetry() {
    const that = this;
    const tries = this._retryCount || 0;
    if (tries >= 4) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const wait = 10000 * Math.pow(2, tries);
    this._retryCount = tries + 1;
    this.setData({ retryHint: Math.round(wait / 1000) + ' 秒后自动重试' });
    this.retryTimer = setTimeout(() => {
      that.retryTimer = null;
      that.retryNow();
    }, wait);
  },

  // 立即重试（先尝试静默重登，再重新取码）
  retryNow() {
    const that = this;
    if (!auth.isSignedIn() && !auth.canSilentRelogin()) {
      this.setData({ retryHint: '' });
      return;
    }
    this.setData({ retryHint: '正在重试…' });
    const relogin = auth.canSilentRelogin() ? auth.silentRelogin() : Promise.resolve(true);
    relogin
      .then((ok) => {
        if (!ok) throw api.ApiError('unauthorized', '需要重新登录');
        card.forgetCardCredential();
        card.dropPrimed();
        that._silentTried = false;
        that.state = card.PAY_INITIAL;
        that.setData({ tag: 'loading', errorText: '', authFailed: false, needsLogin: false, retryHint: '' });
        that.boostBrightness();
        that.dispatch({ type: 'SHOW' });
        that.startTimer();
      })
      .catch(() => {
        that.setData({ retryHint: '' });
        that.scheduleRetry();
      });
  },

  canSilentRenew() {
    // 用本模块内存里保留的凭据（登录时 hold 30 分钟），不再依赖原课表工程的 store
    return typeof auth.canSilentRelogin === 'function' && auth.canSilentRelogin();
  },

  silentRenewAndFetch(seq) {
    const that = this;
    if (!this.canSilentRenew()) {
      this.handlePayFailure(seq, api.ApiError('unauthorized', '登录已过期，请重新登录'));
      return;
    }
    this.setData({ renewing: true, slow: false });
    auth
      .silentRelogin()
      .then((ok) => {
        if (seq !== that.state.seq) return null;
        if (!ok) throw api.ApiError('unauthorized', '校园卡会话已过期，请重新登录');
        // 换号/重登后旧卡凭证一律作废
        card.forgetCardCredential();
        card.dropPrimed();
        return card.takePayCode();
      })
      .then((code) => {
        if (seq !== that.state.seq) return;
        that.setData({ renewing: false, authFailed: false });
        that.dispatch({ type: 'LOADED', seq: seq, code: code, now: time.now() });
      })
      .catch((err) => that.handlePayFailure(seq, err, !auth.isSignedIn()));
  },

  // 把状态机 view 映射成界面
  sync() {
    const view = this.state.view;
    const nowMs = time.now();
    const patch = { tag: view.tag };

    if (view.tag === 'ready') {
      const code = card.visibleCode(this.state, nowMs);
      const left = card.secondsLeft(this.state, nowMs);
      patch.display = code ? code.display : '';
      patch.secondsText = left + ' 秒后自动刷新';
      patch.timerPercent = Math.max(0, Math.min(100, Math.round((left / 60) * 100)));
      patch.errorText = '';
      if (code) {
        patch.balanceText = code.balanceCents === null || code.balanceCents === undefined ? '' : '¥ ' + (code.balanceCents / 100).toFixed(2);
        this.drawMatrix(code.matrix);
      } else {
        patch.display = '';
      }
    } else if (view.tag === 'error') {
      const wait = view.retryAt ? Math.max(0, Math.ceil((view.retryAt - nowMs) / 1000)) : 0;
      patch.errorText = view.reason + (view.retryable !== false && wait > 0 ? '（' + wait + ' 秒后重试）' : '');
      patch.cardAuthIssue = /校园卡|重新登录|授权|会话/.test(view.reason);
      patch.display = '';
      patch.secondsText = '';
    } else if (view.tag === 'loading') {
      patch.errorText = '';
      patch.display = '';
      patch.secondsText = '';
    }
    runtime.setChanged(this, patch);
  },

  // 画矩阵：n×n 布尔点，留 4 格静区
  drawMatrix(matrix) {
    if (!matrix || !matrix.length) return;
    const that = this;
    this.pendingMatrix = matrix;
    if (this.drawTimer) return;
    this.drawTimer = setTimeout(() => {
      that.drawTimer = null;
      const grid = that.pendingMatrix;
      if (!grid) return;
      wx.createSelectorQuery()
        .in(that)
        .select('#code')
        .fields({ node: true, size: true })
        .exec((res) => {
          const info = res && res[0];
          if (!info || !info.node) return;
          const canvas = info.node;
          const ctx = canvas.getContext('2d');
          const dpr = (wx.getWindowInfo && wx.getWindowInfo().pixelRatio) || 2;
          const n = grid.length;
          const box = Math.min(info.width, info.height);
          canvas.width = box * dpr;
          canvas.height = box * dpr;
          ctx.scale(dpr, dpr);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, box, box);
          const cell = box / (n + 8);
          const offset = cell * 4;
          ctx.fillStyle = '#0d1411';
          for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) {
              if (!grid[y][x]) continue;
              ctx.fillRect(offset + x * cell, offset + y * cell, cell + 0.5, cell + 0.5);
            }
          }
        });
    }, 60);
  },

  refresh() {
    if (this.data.needsLogin || this.data.authFailed) {
      this.goLogin();
      return;
    }
    this._autoRelogged = false;
    runtime.tick();
    this.dispatch({ type: 'REFRESH', now: time.now() });
  },

  toggleBalance() {
    runtime.tick();
    this.setData({ balanceHidden: !this.data.balanceHidden });
  },

  // 取码链路诊断：复制结果发给开发者，一眼看出卡在哪一步
  // 学校要求验证：复制官方入口，去登一次再回来
  openSchoolPortal() {
    const url = 'https://uis.cqut.edu.cn/';
    wx.setClipboardData({
      data: url,
      success: () => wx.showModal({
        title: '去学校平台验证一次',
        content: '已复制统一身份认证地址。用浏览器打开、完成验证（可能有验证码/短信），再回来点「再试一次」。',
        showCancel: false
      })
    });
  },

  runDiagnose() {
    const that = this;
    runtime.toast('正在诊断…');
    card.diagnoseCard().then((report) => {
      const text = report.steps
        .map((s2) => (s2.ok ? '✔ ' : '✘ ') + s2.step + ' ' + JSON.stringify(s2.detail))
        .join('\n');
      that.setData({ diagText: text });
      wx.setClipboardData({
        data: '校园码诊断 ' + new Date(report.at).toLocaleString() + '\n' + text,
        success: () => runtime.toast('诊断结果已复制，可直接粘贴发我')
      });
    });
  },

  goLogin() {
    require('../../lib/zxl/gate.js').openLogin();
  },

  openTrades() {
    wx.navigateTo({ url: '/pages/zxl-services/zxl-services?tab=trades' });
  },

  openServices() {
    wx.navigateTo({ url: '/pages/zxl-services/zxl-services' });
  }
});
