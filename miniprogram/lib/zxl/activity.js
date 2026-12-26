// 活动签到状态机 + 自动动作 + 总结草稿：照抄 84838FD2
// step 是纯函数；autoAction 决定「这一拍要不要自动提交」

var CE = require('./contract.js');

var AUTO_MAX_ATTEMPTS = 3;
var AUTO_BASE_BACKOFF_MS = 5000;
var DRAFT_MIN_CHARS = 200;

// 签到窗口配置自检：顺序 + 半径 + 总结字数
function validateConfig(config) {
  if (!config || !config.window) return CE.err('配置缺失');
  var w = config.window;
  var nums = [w.checkinOpen, w.checkinClose, w.checkoutOpen, w.checkoutClose, config.radiusM, config.minSummaryChars];
  for (var i = 0; i < nums.length; i++) {
    if (!CE.isFiniteNumber(nums[i])) return CE.err('配置含非数字');
  }
  if (!(w.checkinOpen < w.checkinClose)) return CE.err('签到开放时间应早于签到截止');
  if (!(w.checkinClose <= w.checkoutOpen)) return CE.err('签到截止应不晚于签退开放');
  if (!(w.checkoutOpen < w.checkoutClose)) return CE.err('签退开放时间应早于签退截止');
  if (!(config.radiusM > 0)) return CE.err('签到半径应大于 0');
  if (!(config.minSummaryChars >= 0)) return CE.err('总结最少字数不能为负');
  return CE.ok(config);
}

function isTerminal(state) {
  return state.tag === 'done' || state.tag === 'missed';
}

// 字数按码点算，且忽略空白
function countChars(text) {
  return Array.from(String(text || '').replace(/\s+/g, '')).length;
}

function stay(state) {
  return { state: state, effect: null, accepted: false };
}

function go(state, effect) {
  return { state: state, effect: effect || null, accepted: true };
}

// 距离校验：null=没定位；超半径=too-far
function distanceIssue(distanceM, radiusM) {
  if (distanceM === null || distanceM === undefined || !CE.isFiniteNumber(distanceM) || distanceM < 0) return { code: 'no-location' };
  if (distanceM > radiusM) return { code: 'too-far', distanceM: distanceM };
  return null;
}

/**
 * 事件：TICK / CHECKIN / CHECKIN_OK / CHECKIN_FAIL / CHECKOUT / CHECKOUT_OK / CHECKOUT_FAIL / SUBMIT / SUBMIT_OK / SUBMIT_FAIL
 * 状态：waiting → checkin-open → checking-in → checked-in → checkout-open → checking-out → summary → submitting → done，另有 missed
 */
function step(state, event, config) {
  if (isTerminal(state)) return stay(state);
  var e = event || {};
  var radius = (config && config.radiusM) || 0;

  switch (e.type) {
    case 'TICK': {
      if (!CE.isFiniteNumber(e.now)) return stay(state);
      var now = e.now;
      var win = (config && config.window) || {};
      if (state.tag === 'waiting') {
        if (now >= win.checkinClose) return go({ tag: 'missed', phase: 'checkin' });
        if (now >= win.checkinOpen) return go({ tag: 'checkin-open', error: null });
        return stay(state);
      }
      if (state.tag === 'checkin-open') {
        return now >= win.checkinClose ? go({ tag: 'missed', phase: 'checkin' }) : stay(state);
      }
      if (state.tag === 'checked-in') {
        if (now >= win.checkoutClose) return go({ tag: 'missed', phase: 'checkout' });
        if (now >= win.checkoutOpen) return go({ tag: 'checkout-open', inAt: state.inAt, error: null });
        return stay(state);
      }
      if (state.tag === 'checkout-open') {
        return now >= win.checkoutClose ? go({ tag: 'missed', phase: 'checkout' }) : stay(state);
      }
      return stay(state);
    }

    case 'CHECKIN': {
      if (state.tag !== 'checkin-open') return stay(state);
      var issue = distanceIssue(e.distanceM, radius);
      if (issue) return go({ tag: 'checkin-open', error: issue });
      return go({ tag: 'checking-in' }, { kind: 'request-checkin' });
    }

    case 'CHECKIN_OK':
      if (state.tag !== 'checking-in' || !CE.isFiniteNumber(e.at)) return stay(state);
      return go({ tag: 'checked-in', inAt: e.at });

    case 'CHECKIN_FAIL':
      if (state.tag !== 'checking-in') return stay(state);
      return go({ tag: 'checkin-open', error: e.error });

    case 'CHECKOUT': {
      if (state.tag !== 'checkout-open') return stay(state);
      var issue2 = distanceIssue(e.distanceM, radius);
      if (issue2) return go({ tag: 'checkout-open', inAt: state.inAt, error: issue2 });
      return go({ tag: 'checking-out', inAt: state.inAt }, { kind: 'request-checkout' });
    }

    case 'CHECKOUT_OK':
      if (state.tag !== 'checking-out' || !CE.isFiniteNumber(e.at)) return stay(state);
      return go({ tag: 'summary', inAt: state.inAt, outAt: Math.max(e.at, state.inAt), error: null });

    case 'CHECKOUT_FAIL':
      if (state.tag !== 'checking-out') return stay(state);
      return go({ tag: 'checkout-open', inAt: state.inAt, error: e.error });

    case 'SUBMIT': {
      if (state.tag !== 'summary') return stay(state);
      var chars = countChars(e.text);
      var min = (config && config.minSummaryChars) || 0;
      if (chars < min) {
        return go({ tag: 'summary', inAt: state.inAt, outAt: state.outAt, error: { code: 'too-short', chars: chars, need: min } });
      }
      return go({ tag: 'submitting', inAt: state.inAt, outAt: state.outAt }, { kind: 'request-submit', text: String(e.text).trim() });
    }

    case 'SUBMIT_OK':
      if (state.tag !== 'submitting' || !CE.isFiniteNumber(e.at)) return stay(state);
      return go({ tag: 'done', inAt: state.inAt, outAt: state.outAt, submittedAt: Math.max(e.at, state.outAt) });

    case 'SUBMIT_FAIL':
      if (state.tag !== 'submitting') return stay(state);
      return go({ tag: 'summary', inAt: state.inAt, outAt: state.outAt, error: e.error });

    default:
      return stay(state);
  }
}

function autoBackoffMs(attempts) {
  CE.pre(attempts >= 0, 'attempts >= 0');
  return attempts === 0 ? 0 : AUTO_BASE_BACKOFF_MS * Math.pow(2, attempts - 1);
}

// 这一拍是否该自动签到/签退；返回事件或 null
function autoAction(state, ctx, config) {
  var c = ctx || {};
  if (!c.enabled) return null;
  if (state.tag !== 'checkin-open' && state.tag !== 'checkout-open') return null;
  if (state.error && state.error.code === 'rejected') return null;
  if (c.distanceM === null || c.distanceM === undefined) return null;
  if (!CE.isFiniteNumber(c.distanceM) || c.distanceM < 0) return null;
  if (c.distanceM > ((config && config.radiusM) || 0)) return null;
  if (c.attempts >= AUTO_MAX_ATTEMPTS) return null;
  if (c.lastAttemptAt !== null && c.lastAttemptAt !== undefined && c.now - c.lastAttemptAt < autoBackoffMs(c.attempts)) return null;
  return state.tag === 'checkin-open'
    ? { type: 'CHECKIN', distanceM: c.distanceM }
    : { type: 'CHECKOUT', distanceM: c.distanceM };
}

// ---- 总结草稿语料：按分类挑句子，保证 ≥200 字 ----
var POOL = {
  ideology: [
    '活动通过专题讲解与案例分享，让我对新时代青年的责任与担当有了更具体的认识。理论学习不应停留在笔记本上，而要落实到日常的学习态度、集体生活和待人接物中。',
    '在聆听与讨论中，我重新梳理了个人成长与国家发展之间的联系。宏大的叙事背后，是一个个普通人认真做好本职工作的坚持，这让我对“知行合一”有了更切身的理解。'
  ],
  practice: [
    '活动中我承担了具体的服务岗位，从前期培训到现场协调，体会到一项看似简单的工作背后需要细致的分工与沟通。面对突发情况时，保持耐心、及时反馈比单纯的热情更重要。',
    '走出教室参与实践，让我看到了课本之外真实的社会需求。与队友协作完成任务的过程，也锻炼了我的沟通能力和责任意识，让我更愿意把所学用在帮助他人上。'
  ],
  innovation: [
    '主讲人结合前沿进展与具体项目，介绍了问题从提出到解决的完整过程。我印象最深的是对数据质量与问题定义的强调——好的方法往往始于对问题本身的准确理解。',
    '活动拓宽了我的学术视野，也让我意识到创新并非遥不可及：持续追问、动手验证、及时复盘，是每个人都能养成的习惯。我计划把这种思路用到课程项目中去。'
  ],
  culture: [
    '参与活动的过程让我在紧张的学习之余得到了放松，也感受到集体协作带来的凝聚力。排练与准备中的反复打磨，让我明白任何成果都离不开投入与坚持。',
    '活动丰富了我的课余生活，也让我结识了不同专业的同学。在交流中我学会了欣赏他人的长处，也更懂得如何在团队中找准自己的位置。'
  ],
  organization: [
    '在组织与参与的过程中，我体会到一项活动从策划、宣传到落地执行的完整链条。及时沟通、明确分工、提前预案，是保证活动顺利进行的关键。',
    '这次经历提升了我的组织协调能力，也让我理解了服务同学的意义。看到大家积极参与，我更加愿意为集体多做一些实实在在的事情。'
  ],
  skill: [
    '培训内容实用性强，讲解循序渐进，配合现场练习让我很快掌握了关键要点。我意识到技能的提升需要持续练习，课后我也会继续巩固。',
    '通过这次学习，我补上了自己在相关技能上的短板，也找到了后续自学的方向。把学到的方法用到实际中去，才能真正内化为自己的能力。'
  ]
};

var GENERIC = [
  '回顾整个过程，我有三点体会：一是要带着问题去参与，收获才会更具体；二是要主动交流，很多启发来自与他人的讨论；三是要及时记录和复盘，把零散的感受沉淀为可以落实的行动。',
  '这次经历让我意识到，参与本身只是开始：认真倾听、积极投入、事后反思，才能让一次活动真正对自己有所触动。与同学们的交流也让我看到了不同的思考角度，拓宽了自己的视野。'
];

var CLOSING = [
  '今后我将把这次活动的收获转化为行动，在专业学习中保持主动思考，在集体生活中积极承担，努力做一名全面发展的理工学子。',
  '接下来，我会继续关注相关领域，积极参加类似活动，把收获落实到学习和生活的细节中，以更饱满的状态投入到每一天。'
];

/**
 * 生成总结草稿：同一活动永远是同一篇（fnv1a 分桶）
 * 结构照抄原程序：`…活动（地点：X，时长约 N 小时）。` + 三段语料；末尾 post 校验 ≥200 字
 */
function draftSummary(activity) {
  var a = activity || {};
  var h = CE.fnv1a(String(a.id || '') + String(a.title || ''));
  var pool = POOL[a.category] || POOL.culture;
  var hoursText = a.hours > 0 ? '，时长约 ' + Math.round(a.hours * 10) / 10 + ' 小时' : '';
  var head =
    String(a.dateLabel || '') +
    '，我参加了由' + String(a.organizer || '主办方') + '组织的“' + String(a.title || '活动') + '”活动（地点：' +
    String(a.place || '') + hoursText + '）。';
  var second = pool[h % pool.length];
  var third = GENERIC[(h >>> 4) % GENERIC.length];
  var fourth = CLOSING[(h >>> 8) % CLOSING.length];
  var text = head + '\n\n' + second + '\n\n' + third + '\n\n' + fourth;
  CE.post(countChars(text) >= DRAFT_MIN_CHARS, 'draftSummary: 草稿仅 ' + countChars(text) + ' 字');
  return text;
}

module.exports = {
  AUTO_MAX_ATTEMPTS: AUTO_MAX_ATTEMPTS,
  AUTO_BASE_BACKOFF_MS: AUTO_BASE_BACKOFF_MS,
  DRAFT_MIN_CHARS: DRAFT_MIN_CHARS,
  validateConfig: validateConfig,
  isTerminal: isTerminal,
  countChars: countChars,
  step: step,
  autoAction: autoAction,
  autoBackoffMs: autoBackoffMs,
  draftSummary: draftSummary
};
