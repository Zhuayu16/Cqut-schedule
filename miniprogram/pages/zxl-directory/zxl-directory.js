// 查人：GET /directory/suggest、/directory/person、/directory/meta
// 查询权限由校园服务返回。

const auth = require('../../lib/zxl/auth.js');
const gate = require('../../lib/zxl/gate.js');
const services = require('../../lib/zxl/services.js');
const runtime = require('../../lib/zxl/runtime.js');
const errMod = require('../../lib/zxl/error.js');

Page({
  data: {
    signedIn: false,
    q: '',
    hits: [],
    searching: false,
    meta: null,
    person: null,
    locked: false,
    error: ''
  },

  onShow() {
    require("../../utils/theme").apply(this);
    auth.restore();
    const signedIn = auth.isSignedIn();
    this.setData({ signedIn });
    if (signedIn && !this.data.meta) this.loadMeta();
  },

  loadMeta() {
    const that = this;
    services
      .directoryMeta()
      .then((meta) => that.setData({ meta }))
      .catch(() => {});
  },

  onInput(e) {
    const q = e.detail.value;
    const seq = (this.seq = (this.seq || 0) + 1);
    this.setData({ q, error: '', locked: false });
    if (this.timer) clearTimeout(this.timer);
    if (!q.trim()) {
      this.setData({ hits: [], searching: false });
      return;
    }
    this.timer = setTimeout(() => {
      this.setData({ searching: true });
      services
        .suggest(q.trim().slice(0, 20))
        .then((res) => {
          if (seq !== this.seq) return;
          this.setData({ hits: res.items, searching: false });
        })
        .catch((err) => {
          if (seq !== this.seq) return;
          this.setData({ searching: false, error: errMod.errorText(err, '暂时查不到，请稍后再试') });
        });
    }, 250);
  },

  open(e) {
    const key = e.currentTarget.dataset.key;
    if (!key) return;
    runtime.tick();
    const that = this;
    services
      .person(key)
      .then((res) => {
        if (res.locked) {
          that.setData({ locked: true, person: null });
          return;
        }
        if (!res.person) {
          runtime.toast('没有找到这位，请重新搜索');
          return;
        }
        that.setData({ person: res.person, locked: false });
      })
      .catch((err) => that.setData({ error: errMod.errorText(err, '详情读取失败') }));
  },

  close() {
    this.setData({ person: null, locked: false });
  },

  goLogin() {
    require('../../lib/zxl/gate.js').openLogin();
  },

  noop() {}
});
