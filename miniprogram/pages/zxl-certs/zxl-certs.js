const auth = require('../../lib/zxl/auth.js');
const Cert = require('../../lib/zxl/certs.js');
const errMod = require('../../lib/zxl/error.js');

Page({
  data: { signedIn: false, loading: false, error: '', items: [], detail: null, today: '' },

  onShow() {
    require('../../utils/theme').apply(this);
    auth.restore();
    this.setData({ signedIn: auth.isSignedIn(), today: Cert.todayIso() });
    if (!auth.isSignedIn()) return;
    this.load(false);
  },

  goLogin() { require('../../lib/zxl/gate.js').openLogin(); },

  onPullDownRefresh() { this.load(true).then(() => wx.stopPullDownRefresh()); },

  load(force) {
    const that = this;
    this.setData({ loading: true, error: '' });
    return Cert.refreshCerts(force).then((cat) => {
      if (!cat) { that.setData({ loading: false }); return; }
      const rel = Cert.relevanceFor('', '');
      const followed = Cert.followed();
      const today = Cert.todayIso();
      const items = Cert.ranked(cat.exams, rel, followed, today).slice(0, 80).map((e) => {
        const d = Cert.daysUntil(e.date, today);
        return {
          id: e.id, short: e.short, name: e.name, date: e.date || '时间待定',
          countdown: d === null ? '' : d < 0 ? '已结束' : d === 0 ? '就是今天' : '还有 ' + d + ' 天',
          followed: !!followed[e.id], ended: e.ended, category: cat.categories[e.category] || '',
        };
      });
      that.setData({ loading: false, items });
    }).catch((e) => that.setData({ loading: false, error: errMod.errorText(e, '证书数据获取失败') }));
  },

  toggleFollow(e) {
    const id = e.currentTarget.dataset.id;
    const on = Cert.toggleFollow(id);
    const items = this.data.items.map((it) => it.id === id ? Object.assign({}, it, { followed: on }) : it);
    this.setData({ items });
    wx.showToast({ title: on ? '已关注' : '已取消关注', icon: 'none' });
  },

  openDetail(e) {
    const that = this;
    const id = e.currentTarget.dataset.id;
    wx.showLoading({ title: '加载中' });
    Cert.loadCertDetail(id).then((d) => {
      wx.hideLoading();
      that.setData({ detail: d ? Object.assign({ _id: id }, d) : { _id: id, definition: '详情暂时取不到' } });
    }).catch(() => wx.hideLoading());
  },

  closeDetail() { this.setData({ detail: null }); },

  copyLink(e) {
    const url = e.currentTarget.dataset.url;
    if (url) wx.setClipboardData({ data: url });
  },

  noop() {},
});
