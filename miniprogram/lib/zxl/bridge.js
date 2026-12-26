// 课表桥接：zxl /schedule → 课表页(旧)数据格式
// 只在「课表页没有任何课程」或登录成功后调用，不覆盖用户手动粘贴导入的数据
var remote = require('./remote.js');
var schedule = require('./schedule.js');
var time = require('./time.js');
var auth = require('./auth.js');

// 同步成功后的通知：页面即使已经显示失败，也能被这次成功唤醒
var syncedListeners = [];

function onSynced(fn) {
  if (typeof fn !== 'function') return function () {};
  syncedListeners.push(fn);
  return function () {
    syncedListeners = syncedListeners.filter(function (f) {
      return f !== fn;
    });
  };
}

function emitSynced(result) {
  syncedListeners.slice().forEach(function (fn) {
    try {
      fn(result);
    } catch (e) {}
  });
}

var legacyStore = null;
try {
  legacyStore = require('../../utils/store.js');
} catch (e) {
  legacyStore = null;
}

// 周次数组 → 压缩文本（1-8,10）
function weeksLabel(weeks) {
  var list = (weeks || []).slice().sort(function (a, b) {
    return a - b;
  });
  if (!list.length) return '';
  var parts = [];
  var start = list[0];
  var prev = list[0];
  for (var i = 1; i <= list.length; i++) {
    var cur = list[i];
    if (cur === prev + 1) {
      prev = cur;
      continue;
    }
    parts.push(start === prev ? String(start) : start + '-' + prev);
    start = cur;
    prev = cur;
  }
  return parts.join(',') + ' 周';
}

// zxl session → 旧课程对象（name/teacher/place/day/start/count/weeks/weeksLabel）
function toLegacyCourse(s) {
  // 地点拼接：教学楼 + 房间；若房间已包含楼名（如 location 本身是 A101）就不重复拼
  var place = '';
  if (s.room && s.building && s.room.indexOf(s.building) === 0) place = s.room;
  else place = [s.building, s.room].filter(Boolean).join('');
  return {
    name: s.course,
    teacher: s.teacher || '',
    place: place || s.room || '',
    day: s.weekday,
    start: s.from,
    count: Math.max(1, (s.to || s.from) - s.from + 1),
    weeks: (s.weeks || []).slice(),
    weeksLabel: weeksLabel(s.weeks)
  };
}

// 服务端学期名 → 本地学期标签（课表页按这个 key 读课程）
function localTermOf(semester, settings) {
  var name = (semester && semester.name) || '';
  var ym = /(\d{4})\s*[-–—]\s*(\d{4})/.exec(name);
  var isFirst = /第一学期|上学期|秋季/.test(name);
  var isSecond = /第二学期|下学期|春季/.test(name);
  if (ym && (isFirst || isSecond)) {
    var xnm = ym[1];
    return { xnm: xnm, xqm: isFirst ? '3' : '12', label: xnm + '-' + ym[2] + '-' + (isFirst ? 1 : 2) };
  }
  if (settings && settings.term && settings.term.label) return settings.term;
  try {
    return require('../../utils/schedule.js').currentTerm();
  } catch (e) {
    return { xnm: '', xqm: '', label: name };
  }
}

// 学期起点（第一周周一）→ YYYY-MM-DD，供旧课表算周次
function termStartISO(semester) {
  if (!semester || !semester.firstMonday) return '';
  return time.ymd(semester.firstMonday);
}

/**
 * 从 zxl 拉课表写入旧存储。
 * options.force  true = 即使已有课程也覆盖（登录成功时用）
 * 返回 { courses, termLabel } 或 null
 */
// 单次拉取：force=false 走缓存接口，force=true 让服务端刷新
function pullOnce(forceMode, stage) {
  // 首次登录时服务端可能还没建立学校会话：这里不抛错，交给上层做强制重试
  return pullOnceInner(forceMode, stage).catch(function () {
    return null;
  });
}

function pullOnceInner(forceMode, stage) {
  return remote.schedule(forceMode).then(function (res) {
    stage('正在解析课表', 55);
    var decoded = schedule.decodeSchedule(res.sessions, res.semester);
    if (!decoded.ok) return null;
    var sessions = decoded.value;
    if (!sessions.length) return null;
    return { res: res, sessions: sessions };
  });
}

function syncTimetableFromZxl(options) {
  var opts = options || {};
  var stage = typeof opts.onStage === 'function' ? opts.onStage : function () {};
  if (!legacyStore || !auth.isSignedIn()) {
    stage('未登录', 0);
    return Promise.resolve(null);
  }
  stage('正在向学校请求课表', 15);
  var first = pullOnce(opts.force === true, stage);
  return first
    .then(function (hit) {
      if (hit) return hit;
      // 学校还没准备好（空课表）：让服务端刷新一次再取
      stage('学校课表未就绪，正在刷新', 35);
      return pullOnce(true, stage).then(function (again) {
        return again;
      });
    })
    .then(function (hit) {
      if (!hit) {
        stage('学校正在整理课表，请稍候', 40);
        return { pending: true, courses: [], termLabel: '' };
      }
      var res = hit.res;
      var sessions = hit.sessions;
      var settings0 = legacyStore.getSettings() || {};
      var localTerm = localTermOf(res.semester, settings0);
      var termLabel = localTerm.label || '';
      var courses = sessions.map(toLegacyCourse);
      stage('正在写入本地课表', 80);
      var settings = settings0;
      settings.term = localTerm;
      if (res.semester && res.semester.totalWeeks) settings.weekTotal = res.semester.totalWeeks;
      var startISO = termStartISO(res.semester);
      if (startISO) settings.termStart = startISO;
      legacyStore.saveSettings(settings);
      legacyStore.setCourses(courses, termLabel);
      legacyStore.setLastSync({ at: Date.now(), via: 'zxl', termLabel: termLabel, accountType: 'STUDENT' });
      stage('课表同步完成', 100);
      var out = { courses: courses, termLabel: termLabel };
      emitSynced(out);
      return out;
    })
    .catch(function () {
      stage('学校正在整理课表，请稍候', 40);
      return { pending: true, courses: [], termLabel: '' };
    });
}

module.exports = {
  syncTimetableFromZxl: syncTimetableFromZxl,
  onSynced: onSynced,
  localTermOf: localTermOf,
  toLegacyCourse: toLegacyCourse,
  weeksLabel: weeksLabel,
  termStartISO: termStartISO
};
