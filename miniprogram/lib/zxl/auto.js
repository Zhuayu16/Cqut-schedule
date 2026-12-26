// 自动任务执行器：把「付费功能」真正跑起来（不做任何支付/订阅判断）
// 1) 自动签到：轮询 /checkin/pending，对 open 的活动自动提交，单活动 3 次 + 指数退避
// 2) 自动写总结：生成草稿（activity.draftSummary），可直接复制或提交
// 3) 图书馆自动抢座：轮询 /library，开放瞬间提交预约

var services = require('./services.js');
var activity = require('./activity.js');
var remote = require('./remote.js');
var time = require('./time.js');

// ---------------------------------------------------------------- 自动签到
var runner = null;
var attempts = {}; // activityId -> { n, lastAt }
var listeners = [];

function emit(event) {
  listeners.slice().forEach(function (fn) {
    try {
      fn(event);
    } catch (e) {}
  });
}

function onEvent(fn) {
  listeners.push(fn);
  return function () {
    listeners = listeners.filter(function (f) {
      return f !== fn;
    });
  };
}

/**
 * 跑一轮：返回本轮处理结果数组
 * 每个活动独立计数，超次数或退避未到就跳过（沿用 activity.autoBackoffMs）
 */
function tickOnce() {
  var nowMs = time.now();
  return services.checkinPending(false).then(function (res) {
    var actions = res.items.filter(function (it) {
      if (!it.actionable) return false;
      var rec = attempts[it.activityId] || { n: 0, lastAt: null };
      if (rec.n >= activity.AUTO_MAX_ATTEMPTS) return false;
      if (rec.lastAt !== null && nowMs - rec.lastAt < activity.autoBackoffMs(rec.n)) return false;
      return true;
    });

    return Promise.all(
      actions.map(function (it) {
        var rec = attempts[it.activityId] || { n: 0, lastAt: null };
        attempts[it.activityId] = { n: rec.n + 1, lastAt: nowMs };
        return services
          .submitCheckin(it.activityId, it.title, 'wgs84', true)
          .then(function (r) {
            var ok = r.result === 'confirmed' || r.result === 'already';
            if (ok) delete attempts[it.activityId];
            emit({ type: ok ? 'checkin-ok' : 'checkin-fail', title: it.title, result: r });
            return { activityId: it.activityId, title: it.title, result: r.result, ok: ok };
          })
          .catch(function (err) {
            emit({ type: 'checkin-error', title: it.title, error: (err && err.message) || '' });
            return { activityId: it.activityId, title: it.title, ok: false, error: err };
          });
      })
    );
  });
}

// 常驻轮询：照抄原程序页面的节奏 —— 5 秒一跳，命中阈值才真正拉一次
// 阈值：任务在跑 10s，空闲 20s；同一账号不会重复并发
var TICK_MS = 5000;
var POLL_RUNNING_MS = 10000;
var POLL_IDLE_MS = 20000;

function startAutoCheckin(options) {
  if (runner) return runner;
  var opts = options || {};
  var onPump = typeof opts.onPump === 'function' ? opts.onPump : null;
  var stopped = false;
  var lastPoll = 0;
  runner = {
    stop: function () {
      stopped = true;
      if (runner && runner.timer) clearTimeout(runner.timer);
      runner = null;
    }
  };
  function loop() {
    if (stopped) return;
    var nowMs = time.now();
    var busy = 0;
    try {
      var state = require('./automation.js').snapshot();
      busy = (state && state.running) || 0;
    } catch (e) {
      busy = 0;
    }
    if (nowMs - lastPoll < (busy > 0 ? POLL_RUNNING_MS : POLL_IDLE_MS)) {
      runner.timer = setTimeout(loop, TICK_MS);
      return;
    }
    lastPoll = nowMs;
    tickOnce()
      .then(function (rows) {
        if (onPump && rows && rows.length) onPump(rows);
      })
      .catch(function () {})
      .then(function () {
        if (stopped) return;
        runner.timer = setTimeout(loop, TICK_MS);
      });
  }
  loop();
  return runner;
}

function stopAutoCheckin() {
  if (runner) {
    if (runner.timer) clearTimeout(runner.timer);
    runner = null;
  }
  attempts = {};
}

function isRunning() {
  return !!runner;
}

function resetAttempts() {
  attempts = {};
}

// ---------------------------------------------------------------- 自动写总结
// 生成草稿：不依赖服务端，字数控在 ≥200（学校要求）
function draftFor(row) {
  return activity.draftSummary({
    id: row && row.id,
    title: row && row.title,
    category: (row && row.category) || 'practice',
    hours: (row && row.hours) || 0,
    dateLabel: (row && row.time) || '',
    organizer: (row && row.organizer) || '学校',
    place: (row && row.place) || ''
  });
}

// 找需要写总结的活动（我的二课里 badge 命中「未提交总结」）
function dueSummaries() {
  return remote.secondMine('activities', {}).then(function (data) {
    var decoded = require('./second.js').decodeMine(data);
    return decoded.rows.filter(function (r) {
      return r.dueSummary;
    });
  });
}

// ---------------------------------------------------------------- 图书馆自动抢座
var grabber = null;

/**
 * 开放瞬间自动预约：
 * @param {{slot:string, rooms:string[], kind:string}} payload 预约参数
 * @param {number} intervalMs 轮询间隔，默认 3000
 */
function startLibraryGrab(payload, intervalMs) {
  if (grabber) return grabber;
  var gap = intervalMs || 3000;
  var stopped = false;
  var tries = 0;
  var g = {
    stop: function () {
      stopped = true;
      if (g.timer) clearTimeout(g.timer);
      grabber = null;
    }
  };
  function loop() {
    if (stopped) return;
    services
      .libraryOverview()
      .then(function (lib) {
        if (stopped) return;
        if (lib.open === true) {
          return services.libraryBook(payload).then(function (res) {
            emit({ type: 'booking', result: res });
            stopped = true;
            grabber = null;
            return;
          });
        }
        tries += 1;
        emit({ type: 'grab-wait', tries: tries, openAt: lib.openAt });
      })
      .catch(function () {})
      .then(function () {
        if (stopped) return;
        g.timer = setTimeout(loop, gap);
      });
  }
  loop();
  grabber = g;
  return g;
}

function stopLibraryGrab() {
  if (grabber) {
    if (grabber.timer) clearTimeout(grabber.timer);
    grabber = null;
  }
}

// ---------------------------------------------------------------- 消息提醒
// 订阅一次性消息：模板 id 由 config 里给，最多 3 个
function requestSubscribe(tmplIds) {
  var CONFIG = require('./config.js').CONFIG;
  var ids = (tmplIds && tmplIds.length ? tmplIds : [
    CONFIG.SUBSCRIBE_TEMPLATE_ID,
    CONFIG.CHECKIN_SIGN_TEMPLATE_ID,
    CONFIG.CHECKIN_VIP_TEMPLATE_ID
  ]).slice(0, 3);
  return new Promise(function (resolve) {
    if (typeof wx === 'undefined' || !wx.requestSubscribeMessage) {
      resolve({ ok: false, reason: 'unsupported' });
      return;
    }
    wx.requestSubscribeMessage({
      tmplIds: ids,
      success: function (res) {
        var accepted = ids.filter(function (id) {
          return res[id] === 'accept';
        });
        resolve({ ok: accepted.length > 0, accepted: accepted, raw: res });
      },
      fail: function (err) {
        resolve({ ok: false, reason: (err && err.errMsg) || 'fail' });
      }
    });
  });
}

module.exports = {
  onEvent: onEvent,
  tickOnce: tickOnce,
  startAutoCheckin: startAutoCheckin,
  stopAutoCheckin: stopAutoCheckin,
  isRunning: isRunning,
  resetAttempts: resetAttempts,
  draftFor: draftFor,
  dueSummaries: dueSummaries,
  startLibraryGrab: startLibraryGrab,
  stopLibraryGrab: stopLibraryGrab,
  requestSubscribe: requestSubscribe
};
