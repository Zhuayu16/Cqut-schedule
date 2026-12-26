const auth = require('../../lib/zxl/auth.js');
const Ev = require('../../lib/zxl/evaluation.js');
const errMod = require('../../lib/zxl/error.js');

Page({
  data: {
    signedIn: false,
    loading: false,
    error: '',
    available: false,
    statusRows: [],
    history: [],
    scanRows: [],
    scanCount: 0,
    result: '',
    academicRows: [],
    planRows: [],
    busy: false,
  },

  onShow() {
    require('../../utils/theme').apply(this);
    auth.restore();
    if (!auth.isSignedIn()) { this.setData({ signedIn: false }); return; }
    this.setData({ signedIn: true });
    this.loadStatus();
  },

  goLogin() { require('../../lib/zxl/gate.js').openLogin(); },

  loadStatus() {
    const that = this;
    this.setData({ loading: true, error: '' });
    return Ev.evalStatus().then((st) => {
      that.setData({
        loading: false,
        available: st && st.available !== false,
        statusRows: Ev.flatten(st).filter((r) => r.label.indexOf('history') < 0).slice(0, 20),
        history: st && Array.isArray(st.history) ? st.history.slice(-10) : [],
      });
    }).catch((e) => that.setData({ loading: false, error: errMod.errorText(e, '评教状态获取失败') }));
  },

  scan() {
    const that = this;
    this.setData({ busy: true, error: '', result: '' });
    return Ev.evalScan().then((data) => {
      const items = data && Array.isArray(data.items) ? data.items : Array.isArray(data) ? data : [];
      that.setData({ busy: false, scanCount: items.length, scanRows: Ev.flatten(items).slice(0, 40), _items: items });
      return items;
    }).catch((e) => that.setData({ busy: false, error: errMod.errorText(e, '扫描失败') }));
  },

  submit() {
    const that = this;
    const items = this.data._items || [];
    if (!items.length) return this.scan();
    this.setData({ busy: true, error: '', result: '' });
    return Ev.evalSubmit(items).then((data) => {
      that.setData({ busy: false, result: JSON.stringify(data).slice(0, 300) });
    }).catch((e) => that.setData({ busy: false, error: errMod.errorText(e, '评教提交失败') }));
  },

  loadAcademic() {
    const that = this;
    this.setData({ busy: true, error: '' });
    return Ev.academic(true).then((data) => that.setData({ busy: false, academicRows: Ev.flatten(data).slice(0, 80) }))
      .catch((e) => that.setData({ busy: false, error: errMod.errorText(e, '学业数据获取失败') }));
  },

  loadPlan() {
    const that = this;
    this.setData({ busy: true, error: '' });
    return Ev.assessmentPlan(0, true).then((data) => that.setData({ busy: false, planRows: Ev.flatten(data).slice(0, 60) }))
      .catch((e) => that.setData({ busy: false, error: errMod.errorText(e, '培养方案获取失败') }));
  },
});
