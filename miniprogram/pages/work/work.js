// 工作台：学业、考试与评教、校园工具。

const auth = require('../../lib/zxl/auth.js');
const account = require('../../lib/zxl/account.js');
const remote = require('../../lib/zxl/remote.js');
const academic = require('../../lib/zxl/academic.js');
const time = require('../../lib/zxl/time.js');
const runtime = require('../../lib/zxl/runtime.js');
const errMod = require('../../lib/zxl/error.js');
const store = require('../../utils/store');
const zstore = require('../../lib/zxl/store.js');
const CE = require('../../lib/zxl/contract.js');
const schedule = require('../../utils/schedule');
const aiqa = require('../../utils/aiqa');

const QUICK_SERVICES = [
  { id: 'fitness', icon: '/assets/icons/activity.svg', title: '体育体测', sub: '成绩与预约', url: '/pages/zxl-services/zxl-services?tab=fitness' },
  { id: 'intel', icon: '/assets/icons/radio.svg', title: '校园情报', sub: '动态与竞赛', url: '/pages/zxl-services/zxl-services?tab=intel' },
  { id: 'directory', icon: '/assets/icons/users.svg', title: '信息查询', sub: '师生信息', url: '/pages/zxl-directory/zxl-directory' },
  { id: 'rooms', icon: '/assets/icons/building.svg', title: '空教室', sub: '查空闲教室', url: '/pages/zxl-services/zxl-services?tab=rooms' },
  { id: 'library', icon: '/assets/icons/book.svg', title: '座位预约', sub: '图书馆自习', url: '/pages/zxl-services/zxl-services?tab=library' }
];

const TOOLS = [
  { id: 'custom', url: '/pages/custom/custom', zh: '课程与考试', en: 'Classes and exams' },
  { id: 'changes', url: '/pages/changes/changes', zh: '课表变动', en: 'Timetable changes' },
  { id: 'calendar', url: '/pages/calendar/calendar', zh: '手机日历', en: 'Phone calendar' },
  { id: 'zxl-home', url: '/pages/zxl-home/zxl-home', zh: '校园服务总览', en: 'Campus overview' }
];

function greetingForHour(hour) {
  if (hour < 6) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function buildTermMeta(now) {
  const settings = store.getSettings();
  const term = settings.term || schedule.currentTerm(now);
  const weekTotal = settings.weekTotal || 21;
  const termStart = settings.termStart || schedule.DEFAULT_TERM_START;
  const rawWeek = schedule.weekNumber(termStart, now);
  const week = Math.max(1, Math.min(weekTotal, rawWeek));
  const termPercent = Math.max(0, Math.min(100, Math.round((week / weekTotal) * 100)));
  const termLabel = (term && term.label) ? term.label : '当前学期';
  return {
    campus: settings.campus === 'huaxi' ? 'huaxi' : 'liangjiang',
    termSummary: `${termLabel} · 第 ${week} 周 / 共 ${weekTotal} 周`,
    termPercent
  };
}

Page({
  data: {
    section: 'academic',
    signedIn: false,
    loading: false,
    error: '',
    greeting: '你好',
    displayName: '重理工同学',
    termSummary: '',
    termPercent: 0,
    campus: 'liangjiang',
    campusLabels: ['两江校区', '花溪校区'],
    quickServices: QUICK_SERVICES,
    grades: [],
    filteredGrades: [],
    visibleGrades: [],
    gradesExpanded: false,
    gradeTerms: ['全部'],
    selectedTerm: '全部',
    gpa: null,
    gpaPct: 0,
    creditRows: [],
    statLine: '',
    statCards: [],
    examList: [],
    nextExamLabel: '—',
    eval: null,
    evalPendingCount: 0,
    evalBusy: false,
    tools: TOOLS
  },

  onShow() {
    require("../../utils/theme").apply(this);
    auth.restore();
    const signedIn = auth.isSignedIn();
    const now = new Date();
    const meta = buildTermMeta(now);
    const card = account.accountCard();
    const cred = store.getCredentials();
    const displayName = (card && card.nickname) || (card && card.maskedId) || (cred && cred.yhm) || '重理工同学';
    this.setData({
      signedIn,
      greeting: greetingForHour(now.getHours()),
      displayName,
      termSummary: meta.termSummary,
      termPercent: meta.termPercent,
      campus: meta.campus
    });
    // 小理的「查看考试与评教」跳转：switchTab 不能带参，用待处理标记切分区。
    const pendingSection = aiqa.consumeWorkSection();
    if (pendingSection && ['academic', 'agenda', 'services'].includes(pendingSection) && pendingSection !== this.data.section) {
      this.setData({ section: pendingSection });
    }
    if (signedIn) {
      this.reload(false);
    }
  },

  onPullDownRefresh() {
    if (!this.data.signedIn) {
      wx.stopPullDownRefresh();
      return;
    }
    this.reload(true).then(() => wx.stopPullDownRefresh());
  },

  selectSection(e) {
    const section = e.currentTarget.dataset.section;
    if (section === this.data.section || !['academic', 'agenda', 'services'].includes(section)) return;
    runtime.tick();
    this.setData({ section });
  },

  selectTerm(e) {
    const selectedTerm = e.currentTarget.dataset.term || '全部';
    if (selectedTerm === this.data.selectedTerm) return;
    runtime.tick();
    const filteredGrades = selectedTerm === '全部'
      ? this.data.grades
      : this.data.grades.filter((g) => g.term === selectedTerm);
    this.setData({
      selectedTerm,
      filteredGrades,
      visibleGrades: this.data.gradesExpanded ? filteredGrades : filteredGrades.slice(0, 6)
    });
  },

  toggleGradesExpand() {
    const gradesExpanded = !this.data.gradesExpanded;
    runtime.tick();
    this.setData({
      gradesExpanded,
      visibleGrades: gradesExpanded ? this.data.filteredGrades : this.data.filteredGrades.slice(0, 6)
    });
  },

  onCampusChange(e) {
    const campus = Number(e.detail.value) === 1 ? 'huaxi' : 'liangjiang';
    if (campus === this.data.campus) return;
    runtime.tick();
    store.saveSettings(Object.assign({}, store.getSettings(), { campus }));
    this.setData({ campus });
    runtime.toast(campus === 'huaxi' ? '已切换至花溪校区作息' : '已切换至两江校区作息');
  },

  reload(force) {
    const that = this;
    this.setData({ loading: true, error: '' });
    return Promise.all([
      that.loadGrades(force),
      that.loadExams(force),
      that.loadEval()
    ])
      .catch((err) => {
        const text = errMod.errorText(err, '教务数据暂时取不到');
        // 学校会话失效（校园卡/授权/会话未通过校验）先静默重登一次再重试
        const authish = (err && (err.code === 'unauthorized' || err.code === 'expired')) ||
          /校园卡|授权|会话.{0,8}(失效|过期|未通过)|重新登录/.test(text);
        if (authish && !that._relogged && typeof auth.canSilentRelogin === 'function' && auth.canSilentRelogin()) {
          that._relogged = true;
          that.setData({ error: '正在重新建立学校会话…' });
          return auth.silentRelogin().then((ok) => {
            that._relogged = false;
            if (ok) return that.reload(true);
            that.applyCache(text);
            that.setData({ error: text });
          });
        }
        that.applyCache(text);
        that.setData({ error: text });
      })
      .then(() => that.setData({ loading: false }));
  },

  // 缓存兜底：拉不到就用上次成功的数据，并标注时间
  applyCache(reason) {
    if (this.data.grades && this.data.grades.length) return;
    const rec = zstore.sealedLoad(ACADEMIC_CACHE_KEY, (raw) => (raw && raw.decoded ? CE.ok(raw) : CE.err('bad cache')));
    const data = rec && rec.data;
    if (!data || !data.decoded) {
      if (reason) this.setData({ staleReason: reason });
      return;
    }
    const flat = academic.academicRows(data.decoded);
    const terms = ['全部'];
    flat.rows.forEach((r) => {
      if (r.term && terms.indexOf(r.term) === -1) terms.push(r.term);
    });
    const selectedTerm = terms.indexOf(this.data.selectedTerm) >= 0 ? this.data.selectedTerm : '全部';
    const filteredGrades = selectedTerm === '全部' ? flat.rows : flat.rows.filter((g) => g.term === selectedTerm);
    this.setData({
      grades: flat.rows,
      filteredGrades,
      visibleGrades: this.data.gradesExpanded ? filteredGrades : filteredGrades.slice(0, 6),
      gradeTerms: terms,
      selectedTerm,
      creditRows: flat.credits,
      gpa: data.decoded.gpa,
      gpaPct: data.decoded.gpa === null ? 0 : Math.round((Math.min(4, data.decoded.gpa) / 4) * 100),
      cacheNote: '缓存于 ' + (data.at ? time.fmtHM(time.wallClock(data.at).minute) : '更早'),
      fromCache: true
    });
  },

  loadGrades(force) {
    const that = this;
    return remote
      .call(force ? '/academic/refresh' : '/academic', force ? 'POST' : 'GET', {}, 90000)
      .then((data) => {
        const decoded = academic.decodeAcademic(data);
        if (!decoded) {
          that.setData({
            grades: [], filteredGrades: [], visibleGrades: [], gradeTerms: ['全部'], selectedTerm: '全部',
            creditRows: [], gpa: null, gpaPct: 0, statLine: '', statCards: []
          });
          return;
        }
        const flat = academic.academicRows(decoded);
        const terms = ['全部'];
        flat.rows.forEach((r) => {
          if (r.term && terms.indexOf(r.term) === -1) terms.push(r.term);
        });
        const selectedTerm = terms.indexOf(that.data.selectedTerm) >= 0 ? that.data.selectedTerm : '全部';
        const filteredGrades = selectedTerm === '全部' ? flat.rows : flat.rows.filter((g) => g.term === selectedTerm);
        that.setData({
          grades: flat.rows,
          filteredGrades,
          visibleGrades: that.data.gradesExpanded ? filteredGrades : filteredGrades.slice(0, 6),
          gradeTerms: terms,
          selectedTerm,
          creditRows: flat.credits,
          gpa: decoded.gpa,
          gpaPct: decoded.gpa === null ? 0 : Math.round((Math.min(4, decoded.gpa) / 4) * 100),
          statCards: [
            { label: '已修课程', value: decoded.passedCount === null ? '—' : decoded.passedCount },
            { label: '在修课程', value: decoded.studying === null ? '—' : decoded.studying },
            { label: '未过课程', value: decoded.failed === null ? '—' : decoded.failed }
          ],
          statLine:
            '已修 ' + (decoded.passedCount === null ? '—' : decoded.passedCount) +
            ' · 在修 ' + (decoded.studying === null ? '—' : decoded.studying) +
            ' · 未过 ' + (decoded.failed === null ? '—' : decoded.failed),
          fromCache: false,
          cacheNote: ''
        });
        // 成功后落一份缓存，下次拉不到就顶上
        try {
          zstore.sealedSave(ACADEMIC_CACHE_KEY, { decoded: decoded, at: time.now() }, time.now());
        } catch (e) {}
      });
  },

  loadExams(force) {
    const that = this;
    return remote
      .call(force ? '/exams/refresh' : '/exams', force ? 'POST' : 'GET', {}, 60000)
      .then((data) => {
        const decoded = academic.decodeExams(data);
        if (!decoded) {
          that.setData({ examList: [], nextExamLabel: '—' });
          return;
        }
        const examList = academic.examsVM(decoded.exams, time.now());
        const upcoming = examList.filter((item) => !item.past)[0];
        that.setData({
          examList,
          nextExamLabel: upcoming ? upcoming.left : '—'
        });
      });
  },

  loadEval() {
    const that = this;
    return remote
      .call('/evaluation/status', 'GET')
      .then((data) => {
        const vm = academic.evalStatusVM(data);
        that.setData({
          eval: vm,
          evalPendingCount: vm && vm.available && Array.isArray(vm.topics) ? vm.topics.length : 0
        });
      })
      .catch(() => {
        that.setData({ eval: null, evalPendingCount: 0 });
      });
  },

  submitEval() {
    const that = this;
    const evalData = this.data.eval;
    if (!evalData || !evalData.available || !evalData.topics.length) {
      runtime.toast('暂无可评教的课程');
      return;
    }
    runtime
      .confirm('提交评教', '将以本人名义提交 ' + evalData.topics.length + ' 项评价，确认继续？')
      .then((yes) => {
        if (!yes) return;
        that.setData({ evalBusy: true });
        const items = evalData.topics.map((t) => ({ index: t.index, topic: t.topic, score: 5 }));
        remote
          .call('/evaluation/submit', 'POST', { items: items, consent: true }, 300000)
          .then((res) => {
            that.setData({ evalBusy: false });
            const okCount = res && res.results ? res.results.filter((r) => r && r.ok === true).length : items.length;
            runtime.toast('评教已提交 ' + okCount + ' 项');
            that.loadEval();
          })
          .catch((err) => {
            that.setData({ evalBusy: false });
            runtime.toast(errMod.errorText(err, '评教提交失败'));
          });
      });
  },

  openUrl(e) {
    const url = e.currentTarget.dataset.url;
    if (!url) return;
    runtime.tick();
    wx.navigateTo({ url });
  },

  openTool(e) {
    const id = e.currentTarget.dataset.id;
    const item = TOOLS.filter((t) => t.id === id)[0];
    if (item) {
      runtime.tick();
      wx.navigateTo({ url: item.url });
    }
  },

  goLogin() {
    require('../../lib/zxl/gate.js').openLogin();
  }
});
