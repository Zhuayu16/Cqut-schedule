// 二课域：活动模型 / 阶段判定 / 状态色调 / 学分聚合
// 照抄 E2DC3360 + 4EC50F13 + 5A3E7A15 的判定顺序与文案

var CE = require('./contract.js');

var CREDIT_SCHEMA_VERSION = 2;
var MINE_FRESH_MS = 600000;
var MINE_PREVIEW = 3;

var CATEGORY_LABEL = {
  ideology: '思想政治与道德素养',
  practice: '社会实践与志愿服务',
  innovation: '学术科技与创新创业',
  culture: '文体艺术与身心发展',
  organization: '社团活动与社会工作',
  skill: '技能培训及其他'
};

var CATEGORY_SHORT = {
  ideology: '思政',
  practice: '实践',
  innovation: '科创',
  culture: '文体',
  organization: '社团',
  skill: '技能'
};

// 阶段：closed → ended → live → waiting → upcoming → enrolling（顺序敏感）
function stageOf(item, nowMs) {
  var applyStart = Number(item.applyStart) || 0;
  var applyEnd = Number(item.applyEnd) || 0;
  var start = Number(item.start) || 0;
  var end = Number(item.end) || 0;
  if (item.closed === true) return 'closed';
  if (end && nowMs >= end) return 'ended';
  if (start && nowMs >= start) return 'live';
  if (applyEnd && nowMs >= applyEnd) return 'waiting';
  if (applyStart && nowMs < applyStart) return 'upcoming';
  return 'enrolling';
}

var STAGE_LABEL = {
  closed: '已取消',
  upcoming: '报名未开始',
  enrolling: '报名中',
  waiting: '待开始',
  live: '进行中',
  ended: '已结束'
};

var STAGE_TONE = {
  closed: 'danger',
  upcoming: 'neutral',
  enrolling: 'accent',
  waiting: 'accent',
  live: 'ok',
  ended: 'neutral'
};

// 报名状态文案 → 色调（先判危险态，再判成功态，否则「未完成」会被判成 ok）
function toneOfStatus(status) {
  var s = String(status || '');
  if (!s) return 'neutral';
  if (/未|缺|取消|驳回|失败|不通过|退回/.test(s)) return 'danger';
  if (/签退|完成|完结|通过|已获|已发放/.test(s)) return 'ok';
  if (/签到/.test(s)) return 'accent';
  return 'neutral';
}

// 是否需要写总结
function needsSummary(row) {
  return /未提交总结|总结被退回|重新提交总结/.test(String((row && row.badge) || ''));
}

function cut(v, max) {
  return typeof v === 'string' ? (v.length > max ? v.slice(0, max) : v) : '';
}

/**
 * 活动解码：字段名兼容服务端可能的下划线/驼峰两种风格
 * 返回 null 表示这条数据不可用（应丢弃而不是整批失败）
 */
function decodeActivity(raw) {
  if (!CE.isRecord(raw)) return null;
  var id = raw.id !== undefined ? raw.id : raw.activityId;
  var title = raw.title || raw.name;
  if (!CE.isNonEmptyString(String(id || '')) || !CE.isNonEmptyString(String(title || ''))) return null;
  var category = raw.category || raw.module || '';
  var startMs = Number(raw.startMs || raw.start || raw.startTime) || 0;
  var endMs = Number(raw.endMs || raw.end || raw.endTime) || 0;
  return {
    id: String(id),
    title: cut(String(title), 80),
    organizer: cut(String(raw.organizer || raw.host || ''), 60),
    place: cut(String(raw.place || raw.location || ''), 60),
    category: CATEGORY_LABEL[category] ? category : '',
    categoryLabel: CATEGORY_LABEL[category] || '其他',
    categoryShort: CATEGORY_SHORT[category] || '其他',
    hours: CE.isFiniteNumber(Number(raw.hours)) ? Number(raw.hours) : 0,
    start: startMs,
    end: endMs,
    startMs: startMs,
    endMs: endMs,
    applyStart: Number(raw.applyStart || raw.signupStart) || 0,
    applyEnd: Number(raw.applyEnd || raw.signupEnd) || 0,
    quota: Number(raw.quota || raw.limit) || 0,
    enrolled: Number(raw.enrolled || raw.joined) || 0,
    closed: raw.closed === true,
    mode: Number(raw.mode) >= 0 && Number(raw.mode) <= 2 ? Number(raw.mode) : 0,
    config: raw.config || null,
    initial: raw.initial || null
  };
}

// ---------------------------------------------------------------- 活动列表（照抄 D83B72C5）

function isCategory(v) {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(CATEGORY_LABEL, v);
}

// 封面重写：2class 原图地址 → 主图目录
function normalizeCover(url) {
  if (typeof url !== 'string') return '';
  var m = /^https:\/\/2class\.cqut\.edu\.cn\/Student\/Activity\/([A-Za-z0-9][A-Za-z0-9_.-]*\.(?:jpe?g|png|gif|webp|bmp))$/i.exec(url);
  return m ? 'https://2class.cqut.edu.cn/upload/activityImgs/main/' + m[1] : url;
}

/**
 * 单条活动校验（Result）。任何字段不合规都返回 err，不抛错。
 * 必填：id/title/category/organizer/place(intro 必须为字符串)/points(0..10)/mode(review|signup)/四个时间
 */
function decodeListing(raw) {
  if (!CE.isRecord(raw)) return CE.err('活动应为对象');
  var id = raw.id;
  var title = raw.title;
  var category = raw.category;
  var organizer = raw.organizer;
  var place = raw.place;
  var cover = raw.cover;
  var points = raw.points;
  var mode = raw.mode;
  var t0 = raw.signupStartMs;
  var t1 = raw.signupEndMs;
  var t2 = raw.startMs;
  var t3 = raw.endMs;
  var quota = raw.quota;
  var enrolled = raw.enrolled;
  var intro = raw.intro;

  if (!CE.isNonEmptyString(id) || !CE.isNonEmptyString(title)) return CE.err('活动缺少 id 或标题');
  if (!isCategory(category) && !(typeof category === 'string' && /^module:[A-Za-z0-9_-]+$/.test(category))) {
    return CE.err('活动 ' + id + ' 模块非法');
  }
  if (!CE.isNonEmptyString(organizer)) return CE.err('活动 ' + id + ' 缺少主办方');
  if (typeof place !== 'string' || typeof intro !== 'string') return CE.err('活动 ' + id + ' 地点或简介非法');
  if (cover !== null && cover !== undefined && typeof cover !== 'string') return CE.err('活动 ' + id + ' 封面非法');
  if (!CE.isFiniteNumber(points) || points < 0 || points > 10) return CE.err('活动 ' + id + ' 积分非法');
  if (mode !== 'review' && mode !== 'signup') return CE.err('活动 ' + id + ' 报名方式非法');
  var times = [t0, t1, t2, t3];
  for (var i = 0; i < times.length; i++) {
    if (!CE.isFiniteNumber(times[i])) return CE.err('活动 ' + id + ' 时间非法');
  }
  if (!(times[0] < times[1] && times[0] < times[3] && times[2] < times[3])) return CE.err('活动 ' + id + ' 时间顺序非法');
  if (!CE.isInt(quota) || quota < 0 || !CE.isInt(enrolled) || enrolled < 0) return CE.err('活动 ' + id + ' 名额非法');

  var out = { id: id, title: title, category: category };
  if (typeof raw.moduleName === 'string') out.moduleName = raw.moduleName;
  if (typeof raw.canApply === 'boolean') out.canApply = raw.canApply;
  if (raw.special === true) out.special = true;
  if (typeof raw.quotaKnown === 'boolean') out.quotaKnown = raw.quotaKnown;
  if (typeof raw.enrolledKnown === 'boolean') out.enrolledKnown = raw.enrolledKnown;
  if (typeof raw.detailsLoaded === 'boolean') out.detailsLoaded = raw.detailsLoaded;
  if (typeof raw.sourceStatus === 'string') out.sourceStatus = raw.sourceStatus;
  if (typeof raw.typeId === 'string') out.typeId = raw.typeId;
  if (Array.isArray(raw.detailFields)) {
    out.detailFields = raw.detailFields.filter(function (f) {
      return CE.isRecord(f) && typeof f.label === 'string' && typeof f.value === 'string';
    });
  }
  if (Array.isArray(raw.descriptionImages)) {
    out.descriptionImages = raw.descriptionImages.filter(function (u) {
      return typeof u === 'string' && /^https:\/\/2class\.cqut\.edu\.cn\//.test(u);
    });
  }
  out.organizer = organizer;
  out.place = place;
  out.cover = normalizeCover(typeof cover === 'string' ? cover : '');
  out.points = points;
  out.mode = mode;
  out.signupStartMs = times[0];
  out.signupEndMs = times[1];
  out.startMs = times[2];
  out.endMs = times[3];
  out.quota = quota;
  out.enrolled = enrolled;
  out.intro = intro;
  return CE.ok(out);
}

// 批量：按 id 去重，返回 { list, skipped }
function decodeListings(list) {
  if (!Array.isArray(list)) return { list: [], skipped: 0 };
  var out = [];
  var skipped = 0;
  var seen = {};
  list.forEach(function (raw) {
    var r = decodeListing(raw);
    if (r.ok && !seen[r.value.id]) {
      seen[r.value.id] = true;
      out.push(r.value);
    } else {
      skipped += 1;
    }
  });
  return { list: out, skipped: skipped };
}

// 阶段：applied / closed / soon / full / open
function listingPhase(item, nowMs, applied) {
  if (applied) return 'applied';
  if (nowMs >= item.signupEndMs || nowMs >= item.endMs) return 'closed';
  if (nowMs < item.signupStartMs) return 'soon';
  if (item.quota > 0 && item.enrolled >= item.quota) return 'full';
  return 'open';
}

function isOpenPhase(phase) {
  return phase === 'soon' || phase === 'open' || phase === 'full';
}

var LISTING_PHASE_WEIGHT = { open: 0, soon: 1, full: 2, applied: 3, closed: 4 };
var PHASE_LABEL = { open: '报名中', soon: '即将开始', full: '已满员', applied: '已报名', closed: '已结束' };

function sortListings(list, nowMs) {
  return list.slice().sort(function (a, b) {
    var wa = LISTING_PHASE_WEIGHT[listingPhase(a, nowMs)];
    var wb = LISTING_PHASE_WEIGHT[listingPhase(b, nowMs)];
    if (wa !== wb) return wa - wb;
    return (a.startMs || 0) - (b.startMs || 0);
  });
}

// 学分聚合：照抄 5A3E7A15.creditSummary
// 入参 rows: [{ category, earned, required }]
// 出参 rows: [{ key, label, value:"1.5 / 2", percent, done }]，空数组直接抛契约错误
function creditSummary(rows) {
  CE.pre(rows.length > 0, 'creditSummary: empty');
  var earned = 0;
  var required = 0;
  var cap = 0;
  var weakest = null;
  rows.forEach(function (row) {
    CE.pre(CE.isFiniteNumber(row.earned) && row.earned >= 0, 'earned >= 0');
    CE.pre(CE.isFiniteNumber(row.required) && row.required > 0, 'required > 0');
    earned += row.earned;
    required += row.required;
    cap += Math.min(row.earned, row.required);
    var rate = row.earned / row.required;
    if (rate < 1 && (weakest === null || rate < weakest.earned / weakest.required)) weakest = row;
  });
  var round1 = function (v) {
    return Math.round(v * 10) / 10;
  };
  var out = rows.map(function (row) {
    return {
      key: row.category,
      label: CATEGORY_LABEL[row.category],
      value: Math.round(row.earned * 10) / 10 + ' / ' + Math.round(row.required * 10) / 10,
      percent: Math.min(100, Math.round((row.earned / row.required) * 100)),
      done: row.earned >= row.required
    };
  });
  return {
    earned: round1(earned),
    required: round1(required),
    percent: Math.min(100, Math.round((cap / required) * 100)),
    gap: Math.round((required - cap) * 10) / 10,
    weakest: weakest ? CATEGORY_LABEL[weakest.category] : '',
    rows: out
  };
}

// 学分分段进度条：每段填充百分比
function creditSegments(earned, required, maxSegments) {
  var n = Math.min(maxSegments || 20, Math.max(1, Math.ceil(required || 1)));
  var w = (required || 1) / n;
  var out = [];
  for (var i = 0; i < n; i++) {
    var v = Math.round(((earned - i * w) / w) * 100);
    out.push(Math.max(0, Math.min(100, v)));
  }
  return out;
}

// 我的二课：一行记录的归一化
function decodeMineRow(raw) {
  if (!CE.isRecord(raw)) return null;
  var id = raw.id || raw.activityId;
  var title = raw.title || raw.name;
  if (!CE.isNonEmptyString(String(id || '')) || !CE.isNonEmptyString(String(title || ''))) return null;
  var status = String(raw.badge || raw.state || raw.status || '');
  var category = raw.category || raw.categoryKey || raw.module;
  return {
    id: String(id),
    title: cut(String(title), 80),
    badge: cut(status, 20),
    tone: toneOfStatus(status),
    time: cut(String(raw.timeText || ''), 40),
    place: cut(String(raw.place || ''), 40),
    hours: Number(raw.hours) || 0,
    dueSummary: raw.dueSummary === true || needsSummary({ badge: status }),
    pendingCheckin: raw.pendingCheckin === true || status === '待签到',
    completed: raw.completed === true || status === '已完成',
    category: typeof category === 'string' ? category.trim() : '',
    points: CE.isFiniteNumber(raw.points) && raw.points >= 0 ? raw.points : null
  };
}

// 从 fields 数组里取「积分/学分」类数值（原程序 mine 行就是 {id, fields:[{label,value}]}）
function pickFieldNumber(row, pattern) {
  if (!Array.isArray(row.fields)) return null;
  for (var i = 0; i < row.fields.length; i++) {
    var f = row.fields[i];
    if (!CE.isRecord(f) || typeof f.label !== 'string' || typeof f.value !== 'string') continue;
    if (!pattern.test(f.label)) continue;
    var m = /-?\d+(?:\.\d+)?/.exec(f.value);
    if (m) return Number(m[0]);
  }
  return null;
}

// "1.5 / 2" 这类文本拆出 earned/required
function splitPair(text) {
  if (typeof text !== 'string') return null;
  var m = /^\s*(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  return m ? { earned: Number(m[1]), required: Number(m[2]) } : null;
}

/**
 * 学分明细：尽量宽容地解析 /credits 的各种返回形态。
 * 支持：{category|key|label|name} + {earned|points|score} + {required|total|need}，
 *       以及 mine 行的 fields 数组、以及 "1.5 / 2" 文本。
 */
// ---------------------------------------------------------------- 我的二课（照抄 E2DC3360）
// 真实结构：{ section, rows:[{id,title,fields:[{label,value}]}], facts:[], nextCursor, note }
var MODULE_RE = /^(德育|智育|体育|美育|劳育|其他|其它|创新创业|社会实践|思想成长|实践实习|志愿公益|文体活动|工作履历|技能特长)$/;
var NAME_LABEL_RE = /活动名称|活动主题|活动标题|项目名称|活动名|名称|主题|标题|活动/;
var NOISE_LABEL_RE = /时间|日期|状态|模块|类别|类型|积分|分值|学分|地点|主办|组织|单位|签到|签退|总结|审核|报名|学年|学期/;
var NUM_RE = /^-?\d+(?:\.\d+)?$/;

function numOf(text) {
  var t = String(text == null ? '' : text).trim();
  return NUM_RE.test(t) ? Number(t) : null;
}

// 取第一个 label 命中、且值非空的字段值
function mineField(row, labels) {
  if (!row || !Array.isArray(row.fields)) return '';
  for (var i = 0; i < row.fields.length; i++) {
    var f = row.fields[i];
    if (!CE.isRecord(f) || typeof f.label !== 'string' || typeof f.value !== 'string') continue;
    for (var k = 0; k < labels.length; k++) {
      if (f.label.indexOf(labels[k]) >= 0 && f.value.trim()) return f.value.trim();
    }
  }
  return '';
}

// title 是模块名（德育/智育…）时，真实活动名在 fields 里
function mineTitle(row) {
  var title = typeof row.title === 'string' ? row.title.trim() : '';
  if (!MODULE_RE.test(title)) return title;
  if (Array.isArray(row.fields)) {
    for (var i = 0; i < row.fields.length; i++) {
      var f = row.fields[i];
      if (!CE.isRecord(f) || typeof f.label !== 'string' || typeof f.value !== 'string') continue;
      var v = f.value.trim();
      if (NAME_LABEL_RE.test(f.label) && !NOISE_LABEL_RE.test(f.label) && v && !MODULE_RE.test(v)) return v;
    }
  }
  return title;
}

function mineTime(row) {
  var t = mineField(row, ['开始', '时间', '日期']);
  var m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}:\d{2}))?/.exec(t);
  if (!m) return t;
  var tail = Number(m[2]) + '/' + Number(m[3]);
  return m[4] ? tail + ' ' + m[4] : tail;
}

function mineTimeline(row) {
  var vm = mineRow(row, 'activities');
  var date = mineField(row, ['活动开始', '活动时间', '活动日期']) || mineField(row, ['开始', '日期', '时间']);
  var match = /^(?:(?:\d{4}[-/.年]))?(\d{1,2})[-/.月](\d{1,2})日?(?:[ T\s]+(\d{1,2}:\d{2}))?/.exec(date);
  var month = match && Number(match[1]);
  var day = match && Number(match[2]);
  var validDate = month >= 1 && month <= 12 && day >= 1 && day <= 31;
  var category = mineField(row, ['类别', '分类', '模块', '育人']);
  if (!category && MODULE_RE.test(row.title)) category = row.title;
  var points = numOf(mineField(row, ['分值', '积分', '学分']).replace(/\s*分$/, ''));
  var badge = vm.badge;
  var tone = toneOfStatus(badge);
  var dueSummary = DUE_RE.test(badge);
  return Object.assign({}, vm, {
    day: validDate ? day : '',
    month: validDate ? month + '月' : '',
    time: date,
    place: mineField(row, ['地点', '场地']),
    category: category,
    points: points,
    caption: [validDate ? match[3] : date, category, points === null ? '' : points + ' 分'].filter(Boolean).join(' · '),
    tone: tone,
    dueSummary: dueSummary,
    pendingCheckin: /待签到|未签到/.test(badge),
    cancelled: /已取消|取消报名/.test(badge),
    canCancel: /报名中|已报名|已提交|待审核/.test(badge),
    completed: !dueSummary && tone === 'ok'
  });
}

/**
 * 单行视图（照抄 w()）：
 *  activities → {id,title,meta,badge:状态}
 *  courses    → {id,title,meta,badge:成绩}
 *  credits    → {id,title,meta,badge:已获}
 */
function mineRow(row, section) {
  if (section === 'activities') {
    var t = mineTime(row);
    var p = mineField(row, ['积分', '分值', '学分']);
    return {
      id: row.id,
      title: mineTitle(row),
      meta: [t, p ? p + ' 分' : ''].filter(Boolean).join(' · '),
      badge: mineField(row, ['状态'])
    };
  }
  if (section === 'courses') {
    return {
      id: row.id,
      title: row.title,
      meta: [mineField(row, ['学期', '学年']), mineField(row, ['学分'])].filter(Boolean).join(' · '),
      badge: mineField(row, ['成绩', '分数', '总评'])
    };
  }
  var earned = mineField(row, ['已获', '获得', '积分', '学分']);
  var meta = (Array.isArray(row.fields) ? row.fields : [])
    .filter(function (f) {
      return CE.isRecord(f) && typeof f.value === 'string' && f.value.trim() && f.value.trim() !== earned;
    })
    .slice(0, 2)
    .map(function (f) {
      return f.label + ' ' + f.value;
    })
    .join(' · ');
  return { id: row.id, title: row.title, meta: meta, badge: earned };
}

// 严格解码：section 不匹配、rows/facts 缺失或字段非法 → null（原程序会整批丢弃）
function decodeMine(raw, section) {
  if (!CE.isRecord(raw)) return null;
  if (section && raw.section !== section) return null;
  if (!Array.isArray(raw.rows) || !Array.isArray(raw.facts)) return null;
  var rows = [];
  for (var i = 0; i < raw.rows.length; i++) {
    var r = raw.rows[i];
    if (!CE.isRecord(r)) return null;
    if (typeof r.id !== 'string' || !r.id || r.id.length > 160) return null;
    if (typeof r.title !== 'string' || !r.title || r.title.length > 700) return null;
    if (!Array.isArray(r.fields)) return null;
    var fields = [];
    for (var j = 0; j < r.fields.length; j++) {
      var f = r.fields[j];
      if (!CE.isRecord(f) || typeof f.label !== 'string' || typeof f.value !== 'string') return null;
      fields.push({ label: f.label.slice(0, 120), value: f.value.slice(0, 700) });
    }
    rows.push({ id: r.id, title: r.title, fields: fields });
  }
  for (var k = 0; k < raw.facts.length; k++) {
    if (typeof raw.facts[k] !== 'string' || raw.facts[k].length > 700) return null;
  }
  var next = raw.nextCursor;
  if (!(next === null || next === undefined || (typeof next === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(next)))) return null;
  return {
    section: section || raw.section,
    schemaVersion: CE.isInt(raw.schemaVersion) ? raw.schemaVersion : undefined,
    rows: rows,
    facts: raw.facts,
    nextCursor: next === undefined ? null : next,
    note: typeof raw.note === 'string' ? raw.note.slice(0, 300) : ''
  };
}

/**
 * 学分明细：学校汇总用于总分，分类行用于明细。
 */
function creditModules(raw) {
  var decoded = decodeMine(raw, 'credits') || (CE.isRecord(raw) && Array.isArray(raw.rows) ? { rows: raw.rows } : null);
  if (!decoded) return null;
  var schoolTotal = null;
  var rows = decoded.rows.map(function (row) {
    if (!CE.isRecord(row) || typeof row.title !== 'string' || !row.title.trim()) return null;
    var title = row.title.trim();
    var earned = numOf(mineField(row, ['已获', '获得', '积分', '学分']));
    if (earned === null || earned < 0) return null;
    if (/^(?:学校\s*)?(?:汇总|总计|合计|累计积分|总积分)$/.test(title)) {
      schoolTotal = earned;
      return null;
    }
    var required = numOf(mineField(row, ['应得', '要求', '上限', '满分']));
    if (required !== null && required <= 0) required = null;
    return {
      key: title,
      label: title,
      earned: Math.round(earned * 10) / 10,
      required: required,
      percent: required === null ? null : Math.min(100, Math.round((earned / required) * 100))
    };
  });
  var list = rows.filter(Boolean);
  if (!list.length && schoolTotal === null) return null;
  var total = schoolTotal !== null ? schoolTotal : list.reduce(function (s, r) {
    return s + r.earned;
  }, 0);
  return { earned: Math.round(total * 10) / 10, rows: list };
}

/**
 * 二课五育雷达图数据模型（纯函数，便于 Canvas 2D 渲染与单测验证）。
 * 默认展示五育维度；若「其他」> 0 则自动并入作为第 6 轴；少于 3 轴时不展示雷达图。
 */
function buildCreditRadar(rows) {
  var list = Array.isArray(rows) ? rows : [];
  var axes = list.filter(function (item) {
    if (!item || !item.label) return false;
    if (/^(?:其他|其它)$/.test(String(item.label).trim()) && !(Number(item.earned) > 0)) return false;
    return true;
  });
  if (axes.length < 3) return null;
  var maxEarned = 0;
  var topAxis = axes[0];
  axes.forEach(function (item) {
    var v = Math.max(0, Number(item.earned) || 0);
    if (v > maxEarned) {
      maxEarned = v;
      topAxis = item;
    }
  });
  var step = maxEarned <= 5 ? 1 : maxEarned <= 12 ? 2 : maxEarned <= 25 ? 5 : 10;
  var maxScale = Math.max(4, Math.ceil((maxEarned || 4) / step) * step);
  var points = axes.map(function (item, index) {
    var value = Math.max(0, Number(item.earned) || 0);
    var angle = -Math.PI / 2 + (index * Math.PI * 2) / axes.length;
    var ratio = value > 0 ? Math.max(0.12, Math.min(1, value / maxScale)) : 0.04;
    return {
      key: item.key || item.label,
      label: item.label,
      value: Math.round(value * 10) / 10,
      angle: angle,
      ratio: ratio
    };
  });
  return {
    axes: points,
    maxScale: maxScale,
    topLabel: maxEarned > 0 && topAxis ? topAxis.label : ''
  };
}


// ---------------------------------------------------------------- 待提交总结（照抄 summaryDueList）
// 只在「状态」命中 未提交总结/总结被退回/重新提交总结 时进列表
var DUE_RE = /未提交总结|总结被退回|重新提交总结/;

function summaryDueList(rows, year) {
  var list = Array.isArray(rows) ? rows : [];
  return list
    .filter(function (row) {
      return DUE_RE.test(mineField(row, ['状态']));
    })
    .map(function (row) {
      var when = '';
      var t = mineTime(row);
      var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(mineField(row, ['开始', '时间', '日期']));
      if (m) when = Number(m[2]) + '月' + Number(m[3]) + '日';
      var badge = mineField(row, ['状态']);
      return {
        id: row.id,
        title: mineTitle(row),
        when: when,
        label: /退回|重新/.test(badge) ? '已退回' : '未提交'
      };
    });
}

// 统计卡（照抄 creditBreakdown 的 stats 口径）
function creditStats(rows, activitiesRows, coursesRows) {
  var activities = Array.isArray(activitiesRows) ? activitiesRows : [];
  var courses = Array.isArray(coursesRows) ? coursesRows : [];
  var finished = activities.filter(function (row) {
    return toneOfStatus(mineField(row, ['状态'])) === 'ok';
  }).length;
  return [
    { key: 'joined', value: activities.length ? String(activities.length) : '—', label: '参与活动' },
    { key: 'finished', value: activities.length ? String(finished) : '—', label: '已完成' },
    { key: 'courses', value: courses.length ? String(courses.length) : '—', label: '课程成绩' }
  ];
}

// 汇总事实（facts 里「累计/总计/合计 + 分」那条作为总分）
function creditTotal(facts) {
  var list = Array.isArray(facts) ? facts : [];
  var total = '—';
  var dropped = -1;
  for (var i = 0; i < list.length; i++) {
    var f = String(list[i] || '');
    if (/累计|总计|合计|汇总/.test(f) && /分/.test(f)) {
      var m = /(-?\d+(?:\.\d+)?)/.exec(f);
      if (m) {
        total = m[1];
        dropped = i;
        break;
      }
    }
  }
  var caption = list
    .filter(function (_, i2) {
      return i2 !== dropped;
    })
    .map(function (s) {
      return String(s).trim();
    })
    .filter(Boolean)
    .join(' · ');
  return { total: total, caption: caption };
}
module.exports = {
  CREDIT_SCHEMA_VERSION: CREDIT_SCHEMA_VERSION,
  MINE_FRESH_MS: MINE_FRESH_MS,
  MINE_PREVIEW: MINE_PREVIEW,
  CATEGORY_LABEL: CATEGORY_LABEL,
  CATEGORY_SHORT: CATEGORY_SHORT,
  STAGE_LABEL: STAGE_LABEL,
  STAGE_TONE: STAGE_TONE,
  PHASE_LABEL: PHASE_LABEL,
  PHASE_WEIGHT: LISTING_PHASE_WEIGHT,
  LISTING_PHASE_WEIGHT: LISTING_PHASE_WEIGHT,
  decodeListing: decodeListing,
  decodeListings: decodeListings,
  isOpenPhase: isOpenPhase,
  isCategory: isCategory,
  normalizeCover: normalizeCover,
  stageOf: stageOf,
  toneOfStatus: toneOfStatus,
  needsSummary: needsSummary,
  decodeActivity: decodeActivity,
  listingPhase: listingPhase,
  sortListings: sortListings,
  creditSummary: creditSummary,
  mineField: mineField,
  mineRow: mineRow,
  mineTimeline: mineTimeline,
  mineTitle: mineTitle,
  creditModules: creditModules,
  summaryDueList: summaryDueList,
  creditStats: creditStats,
  creditTotal: creditTotal,
  MODULE_RE: MODULE_RE,
  creditSegments: creditSegments,
  buildCreditRadar: buildCreditRadar,
  decodeMine: decodeMine
};
