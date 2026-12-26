// 校园服务集合页：图书馆 / 自习室 / 健身 / 签到 / 流水
// 每个 tab 都是真实接口，状态与文案按逆向出的枚举映射

const auth = require('../../lib/zxl/auth.js');
const gate = require('../../lib/zxl/gate.js');
const services = require('../../lib/zxl/services.js');
const zstore = require('../../lib/zxl/store.js');
const CE = require('../../lib/zxl/contract.js');

const ROOMS_CACHE = 'rooms-cache';
const remote = require('../../lib/zxl/remote.js');
const auto = require('../../lib/zxl/auto.js');
const card = require('../../lib/zxl/card.js');
const time = require('../../lib/zxl/time.js');
const runtime = require('../../lib/zxl/runtime.js');
const errMod = require('../../lib/zxl/error.js');

Page({
  data: {
    tab: 'library',
    signedIn: false,
    loading: false,
    error: '',
    // 图书馆
    lib: null,
    libDate: '',
    libKind: 'single',
    libSlot: null,
    libPicked: [],
    libPhone: '',
    // 自习室
    rooms: null,
    roomCampus: '03',
    // 健身
    fitness: { sites: [], slots: [], date: '' },
    fitSiteId: '',
    // 签到
    checkin: { items: [], coordOk: false },
    // 流水
    trades: [],
    tradesMonth: '',
    // 自动抢座
    grabbing: false,
    grabText: '',
    // 校园情报
    intel: [],
    intelText: ''
  },

  onLoad(query) {
    if (query && query.tab) this.setData({ tab: query.tab });
  },

  onShow() {
    require("../../utils/theme").apply(this);
    auth.restore();
    if (auth.isSignedIn()) {
      this.setData({ signedIn: true });
      this.load();
      return;
    }
    this.setData({ signedIn: false });
  },

  onPullDownRefresh() {
    this.load(true).then(() => wx.stopPullDownRefresh());
  },

  retryLoad() {
    runtime.tick();
    this.load(true);
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab === this.data.tab) return;
    runtime.tick();
    this.setData({ tab, error: '' });
    this.load();
  },

  load(force) {
    const that = this;
    if (!this.data.signedIn) return Promise.resolve();
    this.setData({ loading: true, error: '' });
    const job = {
      library: () => that.loadLibrary(force),
      rooms: () => that.loadRooms(force),
      fitness: () => that.loadFitness(force),
      checkin: () => that.loadCheckin(force),
      trades: () => that.loadTrades(force),
      intel: () => that.loadIntel(force)
    }[this.data.tab];
    return Promise.resolve(job ? job() : null)
      .catch((err) => that.setData({ error: errMod.errorText(err, '数据暂时取不到') }))
      .then(() => that.setData({ loading: false }));
  },

  // ---------------- 图书馆 ----------------
  loadLibrary(force) {
    const that = this;
    return services.libraryOverview(this.data.libDate || undefined).then((lib) => {
      that.setData({ lib, libPhone: lib.phone || '' });
    });
  },

  pickLibKind(e) {
    this.setData({ libKind: e.currentTarget.dataset.kind, libSlot: null, libPicked: [] });
  },

  pickLibSlot(e) {
    const key = e.currentTarget.dataset.key;
    const state = e.currentTarget.dataset.state;
    if (state !== 'free' && state !== 'queue') {
      runtime.toast(state === 'mine' ? '你已约了这个时段' : state === 'queue' ? '已在该时段的候补队列' : '该时段已被占用');
      return;
    }
    this.setData({ libSlot: key });
  },

  toggleLibRoom(e) {
    const id = e.currentTarget.dataset.id;
    const picked = this.data.libPicked.slice();
    const idx = picked.indexOf(id);
    if (idx >= 0) picked.splice(idx, 1);
    else {
      if (picked.length >= 3) {
        runtime.toast('最多选 3 间（1 首选 + 2 备选）');
        return;
      }
      picked.push(id);
    }
    this.setData({ libPicked: picked });
  },

  bookLibrary() {
    const that = this;
    if (!this.data.libSlot) {
      runtime.toast('请先选择一个空闲时段');
      return;
    }
    services
      .libraryBook({ slot: that.data.libSlot, rooms: that.data.libPicked, kind: that.data.libKind })
      .then((res) => {
        const r = res || {};
        runtime.toast(r.booked ? '预约成功' + (r.room ? '：' + r.room : '') : r.queued ? '已进入候补队列' : '已提交');
        that.loadLibrary(true);
      })
      .catch((err) => runtime.toast(errMod.errorText(err, '预约失败')));
  },

  // 自动抢座：开放瞬间自动提交（付费功能，已开放）
  toggleGrab() {
    if (this.data.grabbing) {
      auto.stopLibraryGrab();
      this.setData({ grabbing: false });
      runtime.toast('已停止自动抢座');
      return;
    }
    if (!this.data.libSlot && !this.data.libPicked.length) {
      runtime.toast('先选一个时段或房间作为目标');
      return;
    }
    const that = this;
    auto.onEvent((evt) => {
      if (evt.type === 'grab-wait') that.setData({ grabText: '等待开放…已检查 ' + evt.tries + ' 次' });
      if (evt.type === 'booking') {
        that.setData({ grabbing: false, grabText: '已提交预约' });
        that.loadLibrary(true);
      }
    });
    auto.startLibraryGrab({ slot: this.data.libSlot, rooms: this.data.libPicked, kind: this.data.libKind }, 3000);
    this.setData({ grabbing: true, grabText: '每 3 秒检查一次开放状态' });
    runtime.toast('自动抢座已开启');
  },

  onLibPhone(e) {
    this.setData({ libPhone: e.detail.value });
  },

  saveLibPhone() {
    const phone = String(this.data.libPhone || '').trim();
    if (!/^\d{11}$/.test(phone)) {
      runtime.toast('请输入 11 位手机号');
      return;
    }
    const that = this;
    services
      .librarySavePhone(phone)
      .then(() => runtime.toast('已保存'))
      .catch((err) => runtime.toast(errMod.errorText(err, '保存失败')));
  },

  // ---------------- 自习室 ----------------
  // 服务端有额度限制（need-vip）时不弹红条，按空态处理
  needVipSoft(err) {
    const code = err && err.code;
    return code === 'need-vip' || /会员|额度|试用/.test((err && err.message) || '');
  },

  loadRooms(force) {
    const that = this;
    return services.roomsDay(this.data.roomCampus, 0).then((rooms) => that.setData({ rooms }));
  },

  pickCampus(e) {
    const campus = e.currentTarget.dataset.campus;
    this.setData({ roomCampus: campus });
    this.loadRooms(true);
  },

  watchRoom(e) {
    const that = this;
    const ds = e.currentTarget.dataset;
    services
      .roomWatch({ campus: that.data.roomCampus, day: 1, roomId: ds.id, first: Number(ds.first), last: Number(ds.first) })
      .then(() => {
        runtime.toast('已加入蹲座提醒');
        that.loadRooms(true);
      })
      .catch((err) => runtime.toast(errMod.errorText(err, '蹲座失败')));
  },

  // ---------------- 健身 ----------------
  loadFitness(force) {
    const that = this;
    return services.fitnessSites().then((res) => {
      const siteId = that.data.fitSiteId || (res.sites[0] && res.sites[0].id) || '';
      that.setData({ fitness: Object.assign({}, that.data.fitness, { sites: res.sites, plan: res.plan }), fitSiteId: siteId });
      if (siteId) return that.loadFitnessSlots(siteId);
    });
  },

  loadFitnessSlots(siteId) {
    const that = this;
    return services.fitnessSlots(siteId).then((res) => {
      that.setData({ fitness: Object.assign({}, that.data.fitness, { slots: res.slots, date: res.date, dates: res.dates }) });
    });
  },

  pickSite(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ fitSiteId: id });
    this.loadFitnessSlots(id);
  },

  bookFitness(e) {
    const that = this;
    const ds = e.currentTarget.dataset;
    services
      .fitnessBook({ siteId: that.data.fitSiteId, classId: ds.classid, date: that.data.fitness.date, testTime: ds.time })
      .then((res) => {
        runtime.toast((res && res.message) || '已提交预约');
        that.loadFitnessSlots(that.data.fitSiteId);
      })
      .catch((err) => runtime.toast(errMod.errorText(err, '预约失败')));
  },

  // ---------------- 签到 ----------------
  loadCheckin(force) {
    const that = this;
    return services.checkinPending(false).then((res) => {
      that.setData({ checkin: { items: res.items, coordOk: res.coordVerified, protocolOk: res.protocolOk } });
    });
  },

  doCheckin(e) {
    const that = this;
    const ds = e.currentTarget.dataset;
    services
      .submitCheckin(ds.id, ds.title, 'wgs84', false)
      .then((res) => {
        if (res.result === 'confirmed') runtime.toast('签到成功');
        else if (res.result === 'already') runtime.toast('已签到过');
        else if (res.tooFar) runtime.toast('不在签到范围内（约 ' + (res.distanceM || 0) + ' 米）');
        else runtime.toast(res.message || '签到未确认，请稍后刷新');
        that.loadCheckin(true);
      })
      .catch((err) => {
        if (err && err.code === 'denied') {
          wx.openSetting({});
          return;
        }
        runtime.toast((err && err.message) || '定位失败');
      });
  },

  // ---------------- 流水 ----------------
  loadTrades(force) {
    const that = this;
    const clock = time.wallClock(time.now());
    const y = time.ymdOf(clock.day);
    const from = new Date(Date.UTC(y.y, y.m - 1, 1)).toISOString().slice(0, 10);
    const to = time.ymd(clock.day);
    return remote
      .call('/card/trades', 'POST', { from: from, to: to }, 60000)
      .then((data) => {
        const list = Array.isArray(data) ? data : data && Array.isArray(data.trades) ? data.trades : [];
        const rows = card.decodeTrades(list);
        const vm = card.monthVM(rows, y.y, y.m, 'all');
        that.setData({
          trades: rows,
          tradesMonth: y.y + ' 年 ' + y.m + ' 月 · 支出 ' + vm.spent + ' / 收入 ' + vm.income,
          tradeDays: vm.days
        });
      });
  },

  goLogin() {
    require('../../lib/zxl/gate.js').openLogin();
  },

  onHide() {
    auto.stopLibraryGrab();
    this.setData({ grabbing: false });
  },

  // ---------------- 校园情报 ----------------
  loadIntel(force) {
    const that = this;
    return remote
      .call('/campus-events', 'GET', {}, 45000)
      .then((data) => {
        const list = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : [];
        that.setData({
          intel: list.slice(0, 60).map((it) => ({
            id: String((it && (it.id || it.eventId)) || Math.random()),
            title: String((it && (it.title || it.name)) || '校园动态'),
            time: String((it && (it.timeText || it.date)) || ''),
            place: String((it && (it.place || it.location)) || ''),
            body: String((it && (it.summary || it.desc || it.content)) || '')
          }))
        });
      })
      .catch((err) => {
        that.setData({ intelText: errMod.errorText(err, '情报暂时取不到') });
      });
  },

  noop() {}
});
