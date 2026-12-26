const auth = require('../../lib/zxl/auth.js');
const F = require('../../lib/zxl/fitness.js');
const errMod = require('../../lib/zxl/error.js');

Page({
  data: { signedIn: false, loading: false, error: '', tab: 'record', rows: [], regs: [], regsError: '' },

  onShow() {
    require('../../utils/theme').apply(this);
    auth.restore();
    this.setData({ signedIn: auth.isSignedIn() });
    if (!auth.isSignedIn()) return;
    this.load();
  },

  goLogin() { require('../../lib/zxl/gate.js').openLogin(); },

  onPullDownRefresh() { this.load(true).then(() => wx.stopPullDownRefresh()); },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ tab });
    if (tab === 'regs') this.loadRegs();
  },

  load(force) {
    const that = this;
    this.setData({ loading: true, error: '' });
    return Promise.all([
      F.fitnessOverview({ refresh: !!force }).catch((e) => ({ __error: errMod.errorText(e, '体测数据获取失败') })),
      F.fitnessRecord(String(new Date().getFullYear())).catch(() => null),
    ]).then((res) => {
      const data = res[0] || {};
      const rows = F.flatten(data, '', [], 0).slice(0, 60);
      if (res[1]) rows.push.apply(rows, F.flatten(res[1], '体测成绩', [], 0).slice(0, 40));
      that.setData({ loading: false, rows, error: data.__error || '' });
      if (that.data.tab === 'regs') that.loadRegs();
    }).catch((e) => that.setData({ loading: false, error: errMod.errorText(e, '加载失败') }));
  },

  loadRegs() {
    const that = this;
    this.setData({ regsError: '' });
    return F.registrations().then((items) => that.setData({ regs: items }))
      .catch((e) => that.setData({ regsError: errMod.errorText(e, '报名记录获取失败') }));
  },

  cancelReg(e) {
    const id = e.currentTarget.dataset.id;
    const title = e.currentTarget.dataset.title || '';
    const that = this;
    wx.showModal({
      title: '取消报名', content: '确定取消「' + title + '」的报名吗？',
      success(r) {
        if (!r.confirm) return;
        require('../../lib/zxl/remote.js').call('/second/cancel', 'POST', { id: id }, 30000)
          .then((d) => { wx.showToast({ title: (d && d.message) || '已取消报名', icon: 'none' }); that.loadRegs(); })
          .catch((err) => wx.showToast({ title: errMod.errorText(err, '取消失败'), icon: 'none' }));
      },
    });
  },
});
