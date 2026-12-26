// 登录页：对应文档 §16.1
// 与「重理工课表」原有登录（UIS 教务）完全独立，互不影响

const auth = require('../../lib/zxl/auth.js');
const gate = require('../../lib/zxl/gate.js');
const runtime = require('../../lib/zxl/runtime.js');
const crypto = require('../../lib/zxl/crypto.js');

Page({
  data: {
    studentId: '',
    password: '',
    showPwd: false,
    idError: '',
    pwdError: '',
    formError: '',
    agreed: false,
    agreeHint: false,
    busy: false,
    stage: '',
    checking: true
  },

  onLoad(query) {
    require("../../utils/theme").apply(this);
    // 登记到 loginEntry：避免并发重复打开登录页，也保证 pending 被清掉
    require('../../utils/loginEntry').enter(this);
    auth.restore();
    this.setData({ checking: false }); // 不再显示检查态：直接出登录表单
    if (auth.isSignedIn() && query && query.relogin !== '1') {
      wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/index/index' }) });
      return;
    }
  },

  onUnload() {
    require('../../utils/loginEntry').leave(this);
  },

  onId(e) {
    this.setData({ studentId: e.detail.value, idError: '', formError: '' });
  },

  onPwd(e) {
    this.setData({ password: e.detail.value, pwdError: '', formError: '' });
  },

  togglePwd() {
    runtime.tick();
    this.setData({ showPwd: !this.data.showPwd });
  },

  toggleAgree() {
    runtime.tick();
    this.setData({ agreed: !this.data.agreed, agreeHint: false });
  },

  // 提交：整条链路在 auth.signIn 里，这里只负责界面状态
  submit() {
    if (this.data.busy) return;
    if (!this.data.agreed) {
      this.setData({ agreeHint: true });
      runtime.tick();
      return;
    }
    const that = this;
    this.setData({ busy: true, formError: '', idError: '', pwdError: '', stage: '正在验证…' });

    const slowTimer = setTimeout(() => {
      if (that.data.busy) that.setData({ stage: '正在安全验证…' });
    }, 3000);

    auth
      .signIn(this.data.studentId, this.data.password, (stage) => that.setData({ stage }))
      .then((failure) => {
        clearTimeout(slowTimer);
        if (!failure) {
          gate.exitGuest();
          that.setData({ busy: false, stage: '', password: '' });
          wx.switchTab({ url: '/pages/index/index' });
          return;
        }
        const patch = { busy: false, stage: '' };
        if (failure.field === 'id') patch.idError = failure.message;
        else if (failure.field === 'password') patch.pwdError = failure.message;
        else patch.formError = failure.message;
        that.setData(patch);
      })
      .catch((err) => {
        clearTimeout(slowTimer);
        const diag = crypto.diagnose();
        if (typeof console !== 'undefined' && console.warn) console.warn('[zxl] login failed', err && err.code, diag);
        let message = (err && err.message) || '登录失败，请稍后重试';
        if (err && err.code === 'unsupported') {
          message +=
            '\n自检：随机源=' + (diag.hasWxRandom ? (diag.weak ? '降级' : '正常') : '缺失') +
            '，池=' + diag.pool + '，公钥=' + diag.serverKeyLen + 'B';
        }
        that.setData({ busy: false, stage: '', formError: message });
      });
  },

  // 游客：只看公开内容
  browseAsGuest() {
    gate.enterGuest();
    wx.switchTab({ url: '/pages/second/second' });
  },

  // 长按标题看环境自检（排查加密/随机源问题）
  showDiagnose() {
    const diag = crypto.diagnose();
    runtime.tick();
    wx.showModal({
      title: '环境自检',
      content: JSON.stringify(diag),
      confirmText: '复制',
      success: (res) => {
        if (res.confirm) wx.setClipboardData({ data: JSON.stringify(diag) });
      }
    });
  }
});
