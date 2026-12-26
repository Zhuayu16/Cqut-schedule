// 二课页：接后端，封面卡片流 + 分类计数筛选 + 排序 + 快捷自动化 + 玻璃详情抽屉
// 数据源：GET /activities、GET /my/activities、GET /credits
// 报名：/automation/signup/session → /captcha → /submit（图片验证码需人工填）

const auth = require('../../lib/zxl/auth.js');
const gate = require('../../lib/zxl/gate.js');
const remote = require('../../lib/zxl/remote.js');
const second = require('../../lib/zxl/second.js');
const services = require('../../lib/zxl/services.js');
const time = require('../../lib/zxl/time.js');
const runtime = require('../../lib/zxl/runtime.js');
const errMod = require('../../lib/zxl/error.js');
const zstore = require('../../lib/zxl/store.js');
const CE = require('../../lib/zxl/contract.js');

const MINE_CACHE_KEY = 'second_mine_cache_v1';

const PORTAL = 'https://2class.cqut.edu.cn/';
const OFFICIAL_APPLY = 'https://2class.cqut.edu.cn/Student/Activity/apply.html?activityID=';

function cleanIntro(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text === '打开后加载学校发布的详情' ? '' : text;
}

function fmtRange(startMs, endMs) {
  if (!startMs) return '';
  const s = time.wallClock(startMs);
  const startStr = time.fmtMonthDay(s.day) + ' ' + time.fmtHM(s.minute);
  if (!endMs) return startStr;
  const e = time.wallClock(endMs);
  if (s.day === e.day) return startStr + '–' + time.fmtHM(e.minute);
  return startStr + ' – ' + time.fmtMonthDay(e.day) + ' ' + time.fmtHM(e.minute);
}

Page({
  data: {
    tab: 'find', // find | mine
    signing: false,
    loading: false,
    error: '',
    signedIn: false,
    updated: '',
    activities: [],
    filteredActivities: [],
    categoryChips: [],
    selectedCategory: 'all',
    sortBy: 'time', // time | points
    onlyOpen: false,
    mine: [],
    mineVisible: [],
    minePreview: [],
    mineFilter: 'all',
    mineOpen: false,
    mineExpandedId: '',
    mineCursor: null,
    mineMoreLoading: false,
    mineMoreError: '',
    dueRows: [],
    dueCount: 0,
    checkinCount: 0,
    cancelCount: 0,
    cancelBusy: '',
    needRelogin: false,
    stats: { joined: '—', completed: '—', pending: '—' },
    credit: null,
    creditRadar: null,
    creditNote: '',
    transcriptOpen: false,
    expandedCategory: '',
    // 报名面板
    signup: {
      show: false,
      title: '',
      captcha: '',
      input: '',
      busy: false,
      error: '',
      refreshLeft: 0,
      sessionId: ''
    },
    detail: { show: false, item: null },
    detailLoading: false,
    detailError: ''
  },

  syncTabBarModal(open) {
    const bar = typeof this.getTabBar === 'function' && this.getTabBar();
    if (bar && typeof bar.setModalOpen === 'function') bar.setModalOpen(open);
  },

  onLoad(query) {
    if (query && query.tab === 'mine') this.setData({ tab: 'mine' });
  },

  onShow() {
    require("../../utils/theme").apply(this);
    auth.restore();
    if (auth.isSignedIn()) {
      this.setData({ signedIn: true });
      const hydrated = this.hydrateMineCache();
      if (this.data.tab === 'mine' && this.data.creditRadar) this.scheduleRadarDraw();
      this.refresh(false, this.data.tab === 'mine' && hydrated);
      this.startListWatch();
      return;
    }
    this.setData({ signedIn: false });
  },

  onHide() {
    this.stopListWatch();
    this.stopDetailWatch();
    if (this._radarTimer) {
      clearTimeout(this._radarTimer);
      this._radarTimer = null;
    }
    if (this.data.mineOpen) this.closeMine();
    if (this.data.transcriptOpen) this.closeTranscript();
    this.syncTabBarModal(false);
  },

  onUnload() {
    this.stopListWatch();
    this.stopDetailWatch();
    if (this._radarTimer) {
      clearTimeout(this._radarTimer);
      this._radarTimer = null;
    }
    this.mineRevision = (this.mineRevision || 0) + 1;
    this.syncTabBarModal(false);
  },

  // 二课会话过期且内存里没有密码：直接去登录页重登
  reloginNow() {
    runtime.tick();
    wx.navigateTo({ url: '/pages/login/login' });
  },

  onPullDownRefresh() {
    this.refresh(true).then(() => wx.stopPullDownRefresh());
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab === this.data.tab) return;
    runtime.tick();
    let hydrated = false;
    if (tab === 'mine' && !this.data.credit && !this.data.mine.length) {
      hydrated = this.hydrateMineCache();
    }
    this.setData({ tab, error: '' }, () => {
      if (tab === 'mine' && this.data.creditRadar) this.scheduleRadarDraw();
    });
    if (tab !== 'find') this.stopDetailWatch();
    if (this.data.signedIn) this.refresh(false, tab === 'mine' && (hydrated || !!(this.data.credit || this.data.mine.length)));
  },

  selectCategory(e) {
    const selectedCategory = e.currentTarget.dataset.cat || 'all';
    if (selectedCategory === this.data.selectedCategory) return;
    runtime.tick();
    this.setData({
      selectedCategory,
      filteredActivities: this.computeFiltered(this.data.activities, selectedCategory, this.data.sortBy, this.data.onlyOpen)
    });
  },

  changeSort(e) {
    const sortBy = e.currentTarget.dataset.sort === 'points' ? 'points' : 'time';
    if (sortBy === this.data.sortBy) return;
    runtime.tick();
    this.setData({
      sortBy,
      filteredActivities: this.computeFiltered(this.data.activities, this.data.selectedCategory, sortBy, this.data.onlyOpen)
    });
  },

  toggleOnlyOpen() {
    const onlyOpen = !this.data.onlyOpen;
    runtime.tick();
    this.setData({
      onlyOpen,
      filteredActivities: this.computeFiltered(this.data.activities, this.data.selectedCategory, this.data.sortBy, onlyOpen)
    });
  },

  resetFilters() {
    runtime.tick();
    this.setData({
      selectedCategory: 'all',
      onlyOpen: false,
      filteredActivities: this.computeFiltered(this.data.activities, 'all', this.data.sortBy, false)
    });
  },

  refreshNow() {
    runtime.tick();
    this.refresh(true);
  },

  buildCategoryChips(list) {
    const counts = {};
    const order = [];
    (list || []).forEach((item) => {
      const key = item.categoryShort || '其他';
      if (!counts[key]) {
        counts[key] = 0;
        order.push(key);
      }
      counts[key] += 1;
    });
    const chips = [{ key: 'all', label: '全部', count: (list || []).length }];
    order.forEach((key) => chips.push({ key, label: key, count: counts[key] }));
    return chips;
  },

  computeFiltered(list, category, sortBy, onlyOpen) {
    let out = (list || []).slice();
    if (category && category !== 'all') {
      out = out.filter((item) => item.categoryShort === category);
    }
    if (onlyOpen) {
      out = out.filter((item) => item.canApply || item.phase === 'open');
    }
    if (sortBy === 'points') {
      out.sort((a, b) => (b.points - a.points) || ((a.startMs || 0) - (b.startMs || 0)));
    } else {
      out.sort((a, b) => {
        const wa = second.PHASE_WEIGHT[a.phase] !== undefined ? second.PHASE_WEIGHT[a.phase] : 9;
        const wb = second.PHASE_WEIGHT[b.phase] !== undefined ? second.PHASE_WEIGHT[b.phase] : 9;
        return wa !== wb ? wa - wb : (a.startMs || 0) - (b.startMs || 0);
      });
    }
    return out;
  },

  refresh(force, silent) {
    if (!this.data.signedIn) return Promise.resolve();
    const request = this.refreshRequest = (this.refreshRequest || 0) + 1;
    const find = this.data.tab === 'find';
    if (!silent) this.setData({ loading: true, error: '' });
    const jobs = find
      ? [['活动列表', this.loadActivities(force)]]
      : [['报名记录', this.loadMine(force)], ['二课学分', this.loadCredits(force)]];
    return Promise.allSettled(jobs.map((job) => job[1])).then((results) => {
      if (request !== this.refreshRequest) return;
      const failed = results.flatMap((result, index) => result.status === 'rejected'
        ? [jobs[index][0] + '：' + errMod.errorText(result.reason, '暂时无法加载，请下拉重试')]
        : []);
      // 第二课堂会话过期（学校侧 cookie 失效）：用保留的密码静默重登一次再重试
      const authish = failed.some((line) => /登录已过期|登录过期|重新登录|校园卡|授权|会话/.test(line));
      if (authish && !auth.canSilentRelogin()) {
        this.setData({ loading: false, error: failed.join('\n'), needRelogin: true });
        return;
      }
      if (authish && !this._relogged && auth.canSilentRelogin()) {
        this._relogged = true;
        this.setData({ loading: false, error: '正在重新建立第二课堂会话…' });
        return auth.silentRelogin().then((ok) => {
          this._relogged = false;
          if (ok) return this.refresh(true, silent);
          this.setData({ error: failed.join('\n') });
        });
      }
      const patch = { loading: false, error: silent ? this.data.error : failed.join('\n'), needRelogin: false };
      if (!failed.length && find) patch.updated = '更新于 ' + time.fmtHM(time.wallClock(time.now()).minute);
      this.setData(patch);
    });
  },

  // 发现页静默轮询：页面可见且停在「发现活动」时，每 60 秒悄悄拉一次
  startListWatch() {
    this.stopListWatch();
    const that = this;
    this.listAt = time.now();
    this.listTimer = setInterval(() => {
      if (!that.data.signedIn || that.data.tab !== 'find') return;
      if (that.data.detail && that.data.detail.show) return; // 详情开着时只刷详情
      that.refresh(false, true);
      that.listAt = time.now();
    }, 60000);
  },

  stopListWatch() {
    if (this.listTimer) {
      clearInterval(this.listTimer);
      this.listTimer = null;
    }
  },

  loadActivities(force) {
    const that = this;
    return remote.listings().then((raw) => {
      const nowMs = time.now();
      const decoded = second.decodeListings(raw);
      const activities = decoded.list.map((item) => {
        const phase = second.listingPhase(item, nowMs);
        const categoryShort = item.moduleName || second.CATEGORY_SHORT[item.category] || '其他';
        const categoryLabel = item.moduleName || second.CATEGORY_LABEL[item.category] || '其他';
        const points = typeof item.points === 'number' ? item.points : (Number(item.hours) || 0);
        return Object.assign({}, item, {
          phase: phase,
          phaseLabel: second.PHASE_LABEL[phase],
          categoryShort,
          categoryLabel,
          points,
          hours: points,
          modeLabel: item.mode === 'review' ? '审核制' : '抢报制',
          signupRange: fmtRange(item.signupStartMs, item.signupEndMs),
          activityRange: fmtRange(item.startMs, item.endMs),
          timeText: item.startMs ? time.fmtMonthDay(time.wallClock(item.startMs).day) + ' ' + time.fmtHM(time.wallClock(item.startMs).minute) : '时间待定',
          canApply: item.canApply === true || phase === 'open',
          quotaText: item.quota > 0 ? item.enrolled + '/' + item.quota : '',
          quotaDisplay: item.quota > 0 ? item.enrolled + '/' + item.quota : '不限名额'
        });
      });
      const categoryChips = that.buildCategoryChips(activities);
      const selectedCategory = categoryChips.some((c) => c.key === that.data.selectedCategory) ? that.data.selectedCategory : 'all';
      that.setData({
        activities,
        categoryChips,
        selectedCategory,
        filteredActivities: that.computeFiltered(activities, selectedCategory, that.data.sortBy, that.data.onlyOpen)
      });
    });
  },

  mineCacheOwner() {
    const sess = typeof auth.session === 'function' ? auth.session() : null;
    if (!sess) return '';
    return String(sess.studentId || sess.userId || sess.maskedId || '');
  },

  saveMineCache(patch) {
    const owner = this.mineCacheOwner();
    if (!owner) return;
    const prev = this._mineCache || {};
    const next = Object.assign({}, prev, patch, { owner });
    this._mineCache = next;
    try {
      zstore.sealedSave(MINE_CACHE_KEY, next, time.now());
    } catch (e) {}
  },

  hydrateMineCache() {
    const owner = this.mineCacheOwner();
    if (!owner) return false;
    let rec = null;
    try {
      rec = zstore.sealedLoad(MINE_CACHE_KEY, (raw) => (raw && typeof raw === 'object' ? CE.ok(raw) : CE.err('bad mine cache')));
    } catch (e) {}
    const cached = rec && rec.data;
    if (!cached || cached.owner !== owner) return false;
    this._mineCache = cached;
    let applied = false;
    if (Array.isArray(cached.mine) && !this.data.mine.length) {
      this.setData({ mineCursor: cached.mineCursor || null });
      this.updateMine(cached.mine, this.data.mineFilter);
      applied = true;
    }
    if (cached.credit && !this.data.credit) {
      const credit = this.attachCreditActivities(cached.credit, this.data.mine);
      const creditRadar = second.buildCreditRadar(credit.rows);
      this.setData({ credit, creditRadar, creditNote: '' }, () => {
        if (creditRadar && this.data.tab === 'mine') this.scheduleRadarDraw();
      });
      applied = true;
    }
    return applied;
  },

  loadMine(force) {
    const request = this.mineRevision = (this.mineRevision || 0) + 1;
    this.setData({ mineMoreLoading: false, mineMoreError: '' });
    return remote.secondMine('activities', { refresh: !!force }).then((data) => {
      if (request !== this.mineRevision) return;
      const decoded = second.decodeMine(data, 'activities');
      const rows = decoded ? decoded.rows : remote.readRows(data, ['items', 'rows', 'activities', 'list'], '报名记录格式异常');
      const nextCursor = decoded ? decoded.nextCursor : null;
      const timeline = this.timelineRows(rows);
      this.setData({ mineCursor: nextCursor });
      this.updateMine(timeline, this.data.mineFilter);
      this.saveMineCache({ mine: timeline, mineCursor: nextCursor });
    });
  },

  timelineRows(rows) {
    const unique = new Map();
    rows.forEach((row) => {
      if (!row || row.id == null || !(row.title || row.name)) return;
      const fallback = [
        { label: '活动时间', value: String(row.timeText || row.time || '') },
        { label: '地点', value: String(row.place || '') },
        { label: '类别', value: String(row.category || '') },
        { label: '积分', value: row.points == null ? '' : String(row.points) },
        { label: '状态', value: String(row.badge || row.status || '') }
      ];
      const item = second.mineTimeline({
        id: String(row.id), title: String(row.title || row.name),
        fields: Array.isArray(row.fields) ? row.fields : fallback,
      });
      if (item.title) unique.set(item.id, item);
    });
    return Array.from(unique.values());
  },

  loadMoreMine() {
    const cursor = this.data.mineCursor;
    if (!cursor || this.data.mineMoreLoading || this.data.loading) return;
    const request = this.mineRevision;
    this.setData({ mineMoreLoading: true, mineMoreError: '' });
    return remote.secondMine('activities', { cursor }).then((data) => {
      if (request !== this.mineRevision) return;
      const decoded = second.decodeMine(data, 'activities');
      if (!decoded) throw new Error('活动记录暂时无法读取');
      const merged = new Map(this.data.mine.map((item) => [item.id, item]));
      this.timelineRows(decoded.rows).forEach((item) => merged.set(item.id, item));
      this.setData({ mineCursor: decoded.nextCursor === cursor ? null : decoded.nextCursor, mineMoreLoading: false });
      this.updateMine(Array.from(merged.values()), this.data.mineFilter);
    }).catch((error) => {
      if (request !== this.mineRevision) return;
      this.setData({ mineMoreLoading: false, mineMoreError: errMod.errorText(error, '暂时无法加载更多活动') });
    });
  },

  // 学分明细：/credits 同样是 rows+fields，五育模块名在 title
  loadCredits(force) {
    const that = this;
    return remote.secondMine('credits', { refresh: !!force }).then((data) => {
      that.creditSource = data;
      const credit = that.attachCreditActivities(second.creditModules(data), that.data.mine);
      const creditRadar = credit ? second.buildCreditRadar(credit.rows) : null;
      if (credit) that.saveMineCache({ credit });
      that.setData({
        credit,
        creditRadar,
        creditNote: !credit ? '学校返回的学分明细暂无法识别' : ''
      }, () => {
        if (creditRadar && that.data.tab === 'mine') that.scheduleRadarDraw();
      });
    });
  },

  scheduleRadarDraw(retry = 0) {
    if (this._radarTimer) clearTimeout(this._radarTimer);
    this._radarTimer = setTimeout(() => {
      this._radarTimer = null;
      this.drawCreditRadar(retry);
    }, retry === 0 ? 40 : 120);
  },

  drawCreditRadar(retry = 0) {
    const radar = this.data.creditRadar;
    if (!radar || this.data.tab !== 'mine' || typeof wx.createSelectorQuery !== 'function') return;
    const query = wx.createSelectorQuery();
    if (typeof query.in === 'function') query.in(this);
    query.select('#creditRadar').fields({ node: true, size: true }).exec((res) => {
      const target = res && res[0];
      if (!target || !target.node || !target.width || !target.height) {
        if (retry < 3) this.scheduleRadarDraw(retry + 1);
        return;
      }
      const canvas = target.node;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = (typeof wx.getWindowInfo === 'function' && wx.getWindowInfo().pixelRatio) ||
        (typeof wx.getSystemInfoSync === 'function' && wx.getSystemInfoSync().pixelRatio) || 2;
      const w = target.width;
      const h = target.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2 + 4;
      const radius = Math.min(w * 0.34, h * 0.36);
      const axes = radar.axes;
      const count = axes.length;

      // 1. 四层同心磨砂多边形网格
      for (let level = 4; level >= 1; level--) {
        const r = (radius * level) / 4;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          const x = cx + Math.cos(axes[i].angle) * r;
          const y = cy + Math.sin(axes[i].angle) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        if (level === 4) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
          ctx.fill();
        }
        ctx.strokeStyle = level === 4 ? 'rgba(255, 255, 255, 0.32)' : 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = level === 4 ? 1.2 : 1;
        ctx.stroke();
      }

      // 2. 放射轴线
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1;
      for (let i = 0; i < count; i++) {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(axes[i].angle) * radius, cy + Math.sin(axes[i].angle) * radius);
        ctx.stroke();
      }

      // 3. 发光晶体数据多边形
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const r = radius * axes[i].ratio;
        const x = cx + Math.cos(axes[i].angle) * r;
        const y = cy + Math.sin(axes[i].angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
      grad.addColorStop(0, 'rgba(146, 224, 255, 0.56)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0.24)');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.shadowColor = 'rgba(134, 218, 255, 0.78)';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // 4. 顶点微光节点
      for (let i = 0; i < count; i++) {
        const r = radius * axes[i].ratio;
        const x = cx + Math.cos(axes[i].angle) * r;
        const y = cy + Math.sin(axes[i].angle) * r;
        ctx.beginPath();
        ctx.arc(x, y, 6.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      }

      // 5. 外围维度名与分值标注
      const labelRadius = radius + 24;
      ctx.textBaseline = 'middle';
      for (let i = 0; i < count; i++) {
        const cos = Math.cos(axes[i].angle);
        const sin = Math.sin(axes[i].angle);
        const lx = cx + cos * labelRadius;
        const ly = cy + sin * labelRadius;
        const align = Math.abs(cos) < 0.22 ? 'center' : cos > 0 ? 'left' : 'right';
        ctx.textAlign = align;
        const titleY = sin < -0.5 ? ly - 7 : sin > 0.5 ? ly - 5 : ly - 7;
        const valY = titleY + 15;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
        ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.fillText(axes[i].label, lx, titleY);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.fillText(String(axes[i].value) + '分', lx, valY);
      }
    });
  },

  attachCreditActivities(credit, mine) {
    if (!credit || !Array.isArray(credit.rows)) return credit;
    const list = Array.isArray(mine) ? mine : [];
    return Object.assign({}, credit, {
      rows: credit.rows.map((cat) => {
        const label = String(cat.label || '').trim();
        const matched = label
          ? list.filter((item) => item && (item.category === label || (item.caption && item.caption.indexOf(label) >= 0)))
          : [];
        return Object.assign({}, cat, { activities: matched });
      })
    });
  },

  updateMine(mine, filter) {
    const due = mine.filter((row) => row.dueSummary);
    const checkin = mine.filter((row) => row.pendingCheckin);
    const cancelled = mine.filter((row) => row.cancelled);
    const completed = mine.filter((row) => row.completed).length;
    const joinedLabel = this.data.mineCursor ? `${mine.length}+` : String(mine.length);
    const patch = {
      mine,
      mineFilter: filter,
      mineVisible: filter === 'summary' ? due : filter === 'checkin' ? checkin : filter === 'cancelled' ? cancelled : mine,
      minePreview: mine.slice(0, 3),
      dueRows: due.slice(0, 3).map((item) => ({ ...item, label: /退回/.test(item.badge) ? '已退回' : '未提交' })),
      dueCount: due.length,
      checkinCount: checkin.length,
      cancelCount: cancelled.length,
      stats: {
        joined: joinedLabel,
        completed,
        pending: due.length
      }
    };
    if (this.data.credit) patch.credit = this.attachCreditActivities(this.data.credit, mine);
    this.setData(patch);
  },

  selectMineFilter(e) {
    const filter = e.currentTarget.dataset.filter;
    if (!['all', 'summary', 'checkin', 'cancelled'].includes(filter)) return;
    this.updateMine(this.data.mine, filter);
    this.syncTabBarModal(true);
    this.setData({ mineOpen: true, mineExpandedId: '' });
  },

  toggleMineActivity(e) {
    const id = e.currentTarget.dataset.id;
    if (!this.data.mineOpen) {
      this.updateMine(this.data.mine, 'all');
      this.syncTabBarModal(true);
      this.setData({ mineOpen: true, mineExpandedId: id });
      return;
    }
    this.setData({ mineExpandedId: this.data.mineExpandedId === id ? '' : id });
  },

  closeMine() {
    this.setData({ mineOpen: false, mineExpandedId: '' });
    this.syncTabBarModal(false);
  },

  openTranscript(e) {
    if (!this.data.credit) return;
    const key = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.key) || '';
    this.syncTabBarModal(true);
    this.setData({ transcriptOpen: true, expandedCategory: key });
  },

  toggleCategory(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ expandedCategory: this.data.expandedCategory === key ? '' : key });
  },

  closeTranscript() {
    this.setData({ transcriptOpen: false, expandedCategory: '' });
    this.syncTabBarModal(false);
  },

  // 取消报名：照抄 3C3AA2A5.cancelRegistration（POST /second/cancel）
  cancelMine(e) {
    const id = e.currentTarget.dataset.id;
    const title = e.currentTarget.dataset.title || '';
    const that = this;
    wx.showModal({
      title: '取消报名',
      content: '确定取消「' + title + '」的报名吗？取消后需要重新报名。',
      confirmText: '确定取消',
      confirmColor: '#c0392b',
      success(res) {
        if (!res.confirm) return;
        runtime.tick();
        that.setData({ cancelBusy: id });
        services
          .cancelRegistration(id, title)
          .then((r) => {
            runtime.toast(r && r.message ? r.message : '已取消报名');
            return that.refresh(true, true);
          })
          .catch((err) => {
            runtime.toast(errMod.errorText(err, '取消失败，请稍后重试'));
          })
          .then(() => that.setData({ cancelBusy: '' }));
      }
    });
  },

  openDetail(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.data.activities.find((a) => a.id === id);
    if (!item) return;
    runtime.tick();
    this.syncTabBarModal(true);
    this.detailRequest = (this.detailRequest || 0) + 1;
    const intro = cleanIntro(item.intro);
    this.setData({ detail: { show: true, item: { ...item, intro } }, detailLoading: false, detailError: '', detailNeedVerify: false });
    this.startDetailWatch();
    if (!item.detailsLoaded || !intro || this.detailStale(item)) return this.loadDetail();
  },

  // 照抄原程序 detailStale：只在报名窗口内、且详情超过 60 秒才重取
  detailStale(item) {
    if (!item || !item.detailsLoaded) return false;
    const nowMs = time.now();
    const from = Number(item.signupStartMs) || 0;
    const to = Number(item.signupEndMs) || 0;
    if (!(from <= nowMs && nowMs <= to)) return false;
    const at = (this.detailAt || {})[item.id] || 0;
    return nowMs - at > 60000;
  },

  // 详情打开期间每 15 秒检查一次，过期就静默刷新（不闪 loading）
  startDetailWatch() {
    this.stopDetailWatch();
    const that = this;
    this.detailTimer = setInterval(() => {
      const detail = that.data.detail;
      if (!detail.show || !detail.item) return that.stopDetailWatch();
      if (that.detailStale(detail.item)) that.loadDetail(true);
    }, 15000);
  },

  stopDetailWatch() {
    if (this.detailTimer) {
      clearInterval(this.detailTimer);
      this.detailTimer = null;
    }
  },

  loadDetail(silent) {
    const { detail, detailLoading } = this.data;
    if (!detail.show || !detail.item || (detailLoading && !silent)) return;
    const request = this.detailRequest = (this.detailRequest || 0) + 1;
    const active = () => this.detailRequest === request && this.data.detail.show;
    const item = detail.item;
    if (!silent) this.setData({ detailLoading: true, detailError: '' });
    return remote.listingDetail(item.id).then((data) => {
      if (!active()) return;
      const intro = cleanIntro(data.intro) || cleanIntro(data.description) || item.intro;
      const place = typeof data.place === 'string' ? data.place.trim() : '';
      const organizer = typeof data.organizer === 'string' ? data.organizer.trim() : '';
      this.detailAt = Object.assign({}, this.detailAt, { [item.id]: time.now() });
      this.setData({
        'detail.item': {
          ...item,
          intro,
          place: place || item.place,
          organizer: organizer || item.organizer,
          enrolled: data.enrolled !== undefined ? data.enrolled : item.enrolled,
          quota: data.quota !== undefined ? data.quota : item.quota,
          detailsLoaded: true
        },
        detailLoading: false,
      });
    }).catch((error) => {
      if (!active()) return;
      const code = error && error.code;
      const needVerify = code === 'verification';
      const rateLimited = code === 'rate-limited';
      // 列表里已经带了简介就用它，不再把服务端错误当介绍显示
      const fallbackIntro = cleanIntro(item.intro);
      this.setData({
        detailLoading: false,
        'detail.item': fallbackIntro ? { ...item, intro: fallbackIntro } : item,
        detailError: needVerify
          ? '完整介绍需要学校再验证一次，可先在官方页面查看'
          : rateLimited
            ? '学校限流了，稍后会恢复'
            : errMod.errorText(error, '活动介绍暂时无法加载'),
        detailNeedVerify: needVerify
      });
    });
  },

  closeDetail() {
    this.detailRequest = (this.detailRequest || 0) + 1;
    this.stopDetailWatch();
    this.setData({ detail: { show: false, item: null }, detailLoading: false, detailError: '' });
    if (!this.data.signup.show) this.syncTabBarModal(false);
  },

  // ---- 报名：三步（会话 → 验证码 → 提交）----
  startSignup(e) {
    const id = e.currentTarget.dataset.id;
    if (!this.data.signedIn) {
      gate.requireLogin('报名需要先登录');
      return;
    }
    const that = this;
    this.setData({ signing: true, 'detail.show': false });
    remote
      .call('/automation/signup/session', 'POST', { activityId: id, consent: true }, 45000)
      .then((data) => {
        that.fillSignup(data);
      })
      .catch((err) => {
        that.setData({ signing: false });
        that.syncTabBarModal(false);
        if (err && err.code === 'unsupported') {
          that.handOff(id);
          return;
        }
        runtime.toast(errMod.errorText(err, '报名会话创建失败'));
      });
  },

  fillSignup(data) {
    const d = data || {};
    const sessionId = String(d.sessionId || '');
    const captcha = String(d.captcha || '');
    if (!/^[a-f0-9]{32}$/.test(sessionId) || captcha.indexOf('data:image/') !== 0) {
      this.setData({ signing: false });
      this.syncTabBarModal(false);
      runtime.toast('报名会话返回异常，请重试');
      return;
    }
    this.syncTabBarModal(true);
    this.setData({
      signing: false,
      signup: {
        show: true,
        sessionId: sessionId,
        title: String(d.title || '活动报名'),
        captcha: captcha,
        input: '',
        busy: false,
        error: '',
        refreshLeft: Number(d.refreshLeft) || 0
      }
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
      .then((data) => {
        that.fillSignup(data);
      })
      .catch((err) => {
        that.setData({ 'signup.busy': false, 'signup.error': errMod.errorText(err, '验证码刷新失败') });
      });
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
        const message = String(d.message || '');
        that.setData({ 'signup.busy': false, signup: Object.assign({}, that.data.signup, { show: false }) });
        that.syncTabBarModal(false);
        if (state === 'success' || state === 'pending-review' || state === 'pending-draw') {
          runtime.toast(message || '报名已提交');
          that.refresh(true);
          return;
        }
        if (d.retryCaptcha === true || state === 'captcha') {
          runtime.toast('验证码不正确，请重试');
          that.refreshCaptcha();
          return;
        }
        if (state === 'full' || message.indexOf('名额') >= 0) {
          runtime.toast(message || '名额已满');
          that.refresh(true);
          return;
        }
        runtime.confirm('结果不确定', message || '学校未返回明确结果，请到官方平台核对').then(() => {
          that.refresh(true);
        });
      })
      .catch((err) => {
        that.setData({ 'signup.busy': false, 'signup.error': errMod.errorText(err, '报名提交失败') });
      });
  },

  closeSignup() {
    this.setData({ 'signup.show': false });
    if (!this.data.detail.show) this.syncTabBarModal(false);
  },

  // 详情取不到时：复制/打开学校官方活动页
  openOfficialApply() {
    const item = (this.data.detail && this.data.detail.item) || null;
    if (!item || !item.id) {
      wx.navigateTo({ url: '/pages/zxl-services/zxl-services' });
      return;
    }
    return this.handOff({ currentTarget: { dataset: { id: item.id } } });
  },

  handOff(e) {
    const id = typeof e === 'string' ? e : (e && e.currentTarget && e.currentTarget.dataset.id) || '';
    const url = OFFICIAL_APPLY + encodeURIComponent(id);
    wx.setClipboardData({
      data: url,
      success: () => {
        wx.showModal({
          title: '请到官方平台报名',
          content: '已复制官方报名链接，请在浏览器中粘贴打开。',
          showCancel: false
        });
      }
    });
  },

  copyPortal() {
    wx.setClipboardData({ data: PORTAL, success: () => runtime.toast('已复制，请在浏览器粘贴打开') });
  },

  goLogin() {
    require('../../lib/zxl/gate.js').openLogin();
  },

  openAuto() {
    wx.navigateTo({ url: '/pages/zxl-tasks/zxl-tasks' });
  },

  noop() {}
});
