const auth = require('../../lib/zxl/auth.js');
const N = require('../../lib/zxl/notices.js');
const errMod = require('../../lib/zxl/error.js');

Page({
  data: { signedIn: false, loading: false, error: '', list: [] },

  onShow() {
    require('../../utils/theme').apply(this);
    auth.restore();
    this.setData({ signedIn: auth.isSignedIn() });
    if (!auth.isSignedIn()) return;
    this.show(N.cachedNotices());
    this.load(false);
  },

  goLogin() { require('../../lib/zxl/gate.js').openLogin(); },

  onPullDownRefresh() { this.load(true).then(() => wx.stopPullDownRefresh()); },

  show(list) {
    this.setData({
      list: (list || []).map((n) => ({
        id: n.id, title: n.title, content: n.content, pinned: n.pinned,
        read: N.isRead(n.id),
      })),
    });
  },

  load(force) {
    const that = this;
    this.setData({ loading: true, error: '' });
    return N.refreshNotices(force).then((list) => {
      that.setData({ loading: false });
      that.show(list);
    }).catch((e) => that.setData({ loading: false, error: errMod.errorText(e, '通知获取失败') }));
  },

  open(e) {
    const id = e.currentTarget.dataset.id;
    const hit = (this.data.list || []).find((n) => n.id === id);
    if (!hit) return;
    if (!hit.read) N.markRead(id);
    this.show(this.data.list.map((n) => n.id === id ? Object.assign({}, n, { read: true }) : n));
    this.setData({ opened: hit });
  },

  close() { this.setData({ opened: null }); },
  noop() {},
});
