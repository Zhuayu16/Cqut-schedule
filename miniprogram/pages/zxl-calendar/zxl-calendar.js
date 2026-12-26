const auth = require('../../lib/zxl/auth.js');
const Cal = require('../../lib/zxl/calendar.js');
const errMod = require('../../lib/zxl/error.js');
const time = require('../../lib/zxl/time.js');

function todayDay() { return Math.floor((Date.now() + 8 * 3600000) / 86400000); }

Page({
  data: { signedIn: false, loading: false, error: '', days: [], today: '' },

  onShow() {
    require('../../utils/theme').apply(this);
    auth.restore();
    this.setData({ signedIn: auth.isSignedIn(), today: time.ymd(todayDay()) });
    if (!auth.isSignedIn()) return;
    this.load(false);
  },

  goLogin() { require('../../lib/zxl/gate.js').openLogin(); },

  onPullDownRefresh() { this.load(true).then(() => wx.stopPullDownRefresh()); },

  load(force) {
    const that = this;
    this.setData({ loading: true, error: '' });
    return Cal.refreshCalendar(force).then((days) => {
      that.setData({
        loading: false,
        days: (days || []).map((d) => ({
          date: d.date || time.ymd(d.day),
          typeText: d.type === 'off' ? '停课' : '调休补课',
          followsText: d.follows !== null && d.follows !== undefined ? time.ymd(d.follows) : '',
          note: d.note || (d.type === 'off' ? '今天停课' : '今天调休补课'),
          swap: d.type === 'swap',
        })).sort((a, b) => String(a.date).localeCompare(String(b.date))),
      });
    }).catch((e) => that.setData({ loading: false, error: errMod.errorText(e, '校历获取失败') }));
  },
});
