// 证书 / 考试日历（对照 0B2F0B00 + C8F73313）
var CE = require('./contract.js');
var api = require('./api.js');

var KEY = 'zxl-certs:cache:v1';
var DETAIL_KEY = 'zxl-certs:detail:v1';
var memo = null;

function cut(s, n) { return typeof s === 'string' ? s.slice(0, n) : ''; }
var DATE = /^\d{4}-\d{2}-\d{2}$/;

function decodeCatalog(raw) {
  if (!CE.isRecord(raw) || !Array.isArray(raw.exams)) return null;
  var exams = [];
  raw.exams.forEach(function (d) {
    if (!CE.isRecord(d) || !/^[a-z0-9-]{1,60}$/.test(cut(d.id, 60))) return;
    var date = cut(d.date, 10);
    var web = CE.isRecord(d.web) ? cut(d.web.date, 10) : '';
    exams.push({
      id: cut(d.id, 60),
      name: cut(d.name, 60),
      short: cut(d.short, 20) || cut(d.name, 8),
      date: DATE.test(date) ? date : '',
      confirmed: d.confirmed === true,
      category: cut(d.category, 20),
      url: /^https:\/\//.test(cut(d.url, 200)) ? cut(d.url, 200) : '',
      source: d.source === 'web' || d.source === 'none' ? d.source : '9exam',
      usual: cut(d.usual, 40),
      official: /^https:\/\//.test(cut(d.official, 200)) ? cut(d.official, 200) : '',
      webDate: DATE.test(web) ? web : '',
      ended: d.ended === true,
      announce: typeof d.announce === 'number' ? d.announce : 0,
      frequent: d.frequent === true,
    });
  });
  var cats = {};
  if (CE.isRecord(raw.categories)) {
    Object.keys(raw.categories).forEach(function (k) {
      if (typeof raw.categories[k] === 'string') cats[k] = raw.categories[k].slice(0, 12);
    });
  }
  return { updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0, categories: cats, exams: exams, attribution: cut(raw.attribution, 160) };
}

function decodeDetail(raw) {
  if (!CE.isRecord(raw) || typeof raw.id !== 'string') return null;
  var steps = Array.isArray(raw.steps) ? raw.steps.filter(CE.isRecord).map(function (s) {
    return { title: cut(s.title, 40), timing: cut(s.timing, 80), desc: cut(s.desc, 240) };
  }).filter(function (s) { return s.title; }) : [];
  var links = Array.isArray(raw.links) ? raw.links.filter(CE.isRecord).map(function (l) {
    return { label: cut(l.label, 40), url: cut(l.url, 200) };
  }).filter(function (l) { return /^https?:\/\//.test(l.url); }) : [];
  return { id: raw.id, organizer: cut(raw.organizer, 40), frequency: cut(raw.frequency, 40), definition: cut(raw.definition, 300), verified: cut(raw.verified, 10), url: cut(raw.url, 200), steps: steps, links: links };
}

function cached() {
  if (memo) return memo;
  try {
    var c = wx.getStorageSync(KEY);
    if (c && typeof c.at === 'number') memo = { at: c.at, catalog: decodeCatalog(c.raw) };
  } catch (e) {}
  return memo;
}

function cachedCerts() { var c = cached(); return c ? c.catalog : null; }

function refreshCerts(force) {
  var c = cached();
  if (!force && c && Date.now() - c.at < 6 * 3600 * 1000) return Promise.resolve(c.catalog);
  return api.request('/certs', 'GET', undefined, true, 8000).then(function (raw) {
    var cat = decodeCatalog(raw);
    if (!cat) throw api.ApiError('invalid-response', '证书目录格式异常');
    memo = { at: Date.now(), catalog: cat };
    try { wx.setStorageSync(KEY, { at: memo.at, raw: raw }); } catch (e) {}
    return cat;
  }).catch(function () { return c ? c.catalog : null; });
}

function loadCertDetail(id) {
  if (!/^[a-z0-9-]{1,60}$/.test(id || '')) return Promise.resolve(null);
  var last = null;
  try { var all = wx.getStorageSync(DETAIL_KEY) || {}; if (all[id] && all[id].raw) last = decodeDetail(all[id].raw); } catch (e) {}
  return api.request('/certs/' + id, 'GET', undefined, true, 12000).then(function (raw) {
    var d = decodeDetail(raw);
    if (d) {
      try { all = all || {}; all[id] = { at: Date.now(), raw: raw }; wx.setStorageSync(DETAIL_KEY, all); } catch (e) {}
    }
    return d || last;
  }).catch(function () { return last; });
}

// 专业/学院 → 相关考试 id & 分类（简化版相关性规则）
var RULES = [
  { re: /计算机|软件|网络|信息|数据|人工智能|智能科学|物联网|通信|电子信息/, ids: ['ncre', 'x-ruankao', 'pmp'], cats: ['it'] },
  { re: /会计|财务|审计/, ids: ['chuji-kuaiji', 'zhongji-kuaiji', 'cpa', 'acca', 'shenjishi'], cats: ['finance'] },
  { re: /金融|经济|投资|保险|财政|国际贸易|国贸/, ids: ['x-zhengquan', 'x-yinhang', 'x-jijin', 'cfa'], cats: ['finance'] },
  { re: /英语|翻译|外语|外国语|商务英语/, ids: ['tem-4', 'tem-8', 'catti', 'bec', 'toefl', 'toeic'], cats: ['language'] },
  { re: /土木|建筑|工程管理|工程造价|测绘|城乡|规划|给排水|道路|桥梁|环境工程/, ids: ['erji-jianzaoshi', 'zhuce-jianzhushi', 'jianli-gongchengshi', 'zhuce-cehuishi'], cats: ['construction'] },
  { re: /管理|人力|市场营销|物流|电子商务|工商/, ids: ['pmp', 'tongjishi', 'chuji-kuaiji'], cats: [] },
  { re: /统计|数学|应用数学/, ids: ['tongjishi', 'x-ruankao'], cats: [] },
];

var CORE = ['cet-4', 'cet-6', 'ncre', 'kaoyan', 'jiaoshi-zige', 'guokao'];

function relevanceFor(major, college) {
  var text = String(major || '') + ' ' + String(college || '');
  var ids = {}, cats = {};
  RULES.forEach(function (r) {
    if (r.re.test(text)) {
      r.ids.forEach(function (i) { ids[i] = true; });
      r.cats.forEach(function (c) { cats[c] = true; });
    }
  });
  return { ids: ids, cats: cats, label: (major || college || '').trim() };
}

function tierOf(exam, rel, followed) {
  if (followed && followed[exam.id]) return 0;
  if (rel.ids[exam.id]) return 1;
  if (CORE.indexOf(exam.id) >= 0) return 2;
  if (rel.cats[exam.category]) return 3;
  return 4;
}

function todayIso() { return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10); }

function ranked(exams, rel, followed, today) {
  var seen = {};
  return (exams || [])
    .filter(function (e) { return !e.date || e.date >= today; })
    .slice()
    .sort(function (a, b) { return (a.date || '9999').localeCompare(b.date || '9999'); })
    .filter(function (e) { if (seen[e.id]) return false; seen[e.id] = true; return true; })
    .map(function (e) { return Object.assign({}, e, { tier: tierOf(e, rel, followed) }); })
    .sort(function (a, b) {
      return a.tier - b.tier || Number(!a.date) - Number(!b.date) || (a.date || '9999').localeCompare(b.date || '9999');
    });
}

function daysUntil(date, today) {
  if (!date) return null;
  var a = new Date(date + 'T00:00:00+08:00').getTime();
  var b = new Date((today || todayIso()) + 'T00:00:00+08:00').getTime();
  return Math.round((a - b) / 86400000);
}

function followed() {
  try {
    var e = wx.getStorageSync('zxl-certs:follow:v1');
    var out = {};
    (Array.isArray(e) ? e : []).forEach(function (id) { if (typeof id === 'string') out[id] = true; });
    return out;
  } catch (err) { return {}; }
}

function toggleFollow(id) {
  var f = followed();
  var on = !f[id];
  if (on) f[id] = true; else delete f[id];
  try { wx.setStorageSync('zxl-certs:follow:v1', Object.keys(f)); } catch (e) {}
  return on;
}

module.exports = {
  decodeCatalog: decodeCatalog,
  decodeDetail: decodeDetail,
  cachedCerts: cachedCerts,
  refreshCerts: refreshCerts,
  loadCertDetail: loadCertDetail,
  relevanceFor: relevanceFor,
  ranked: ranked,
  daysUntil: daysUntil,
  todayIso: todayIso,
  followed: followed,
  toggleFollow: toggleFollow,
};
