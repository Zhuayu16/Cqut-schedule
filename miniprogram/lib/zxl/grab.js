// 本机自动抢报（轮询 /activities，发现目标活动「报名中」就立刻拉起报名会话）
// 说明：原程序的服务端「自动预约」依赖云函数 vip 签发的 X-Vip-Ticket，本工程没有该云函数；
//       这里用本机轮询实现同样的目标：开放瞬间就打开报名（图片验证码需要本人输入）。
var remote = require('./remote.js');
var second = require('./second.js');
var time = require('./time.js');

var INTERVAL = 4000;

var listeners = [];
var st = {
  on: false,
  mode: 'all',
  activityId: '',
  title: '',
  timer: null,
  checking: false,
  hits: {},
  hitCount: 0,
  lastAt: 0,
  lastErr: '',
};

function onHit(fn) {
  if (typeof fn !== 'function') return function () {};
  listeners.push(fn);
  return function () {
    listeners = listeners.filter(function (f) { return f !== fn; });
  };
}

function emit(item) {
  listeners.slice().forEach(function (fn) {
    try { fn(item); } catch (e) {}
  });
}

function decodeAll(rows) {
  var out = [];
  (rows || []).forEach(function (raw) {
    var r = second.decodeListing(raw);
    if (r && r.ok) out.push(r.value);
  });
  return out;
}

// 立即检查一轮：返回命中的数量
function check() {
  if (!st.on || st.checking) return Promise.resolve(0);
  st.checking = true;
  return remote.listings()
    .then(decodeAll)
    .then(function (list) {
      var now = time.now();
      var hit = 0;
      list.forEach(function (item) {
        var phase = second.listingPhase(item, now, false);
        if (phase !== 'open') return;
        if (st.mode === 'single' && String(item.id) !== String(st.activityId)) return;
        if (st.hits[item.id]) return;
        st.hits[item.id] = now;
        hit += 1;
        emit(item);
      });
      st.hitCount += hit;
      st.lastAt = now;
      st.lastErr = '';
      return hit;
    })
    .catch(function (e) {
      st.lastErr = (e && e.message) || '检查失败';
      return 0;
    })
    .then(function (n) {
      st.checking = false;
      return n;
    });
}

function loop() {
  if (st.timer) { clearTimeout(st.timer); st.timer = null; }
  if (!st.on) return;
  st.timer = setTimeout(function () {
    st.timer = null;
    check().then(function () { loop(); });
  }, INTERVAL);
}

function start(opts) {
  var o = opts || {};
  st.mode = o.mode === 'single' ? 'single' : 'all';
  st.activityId = o.activityId || '';
  st.title = o.title || '';
  st.on = true;
  st.hits = {};
  st.hitCount = 0;
  st.lastErr = '';
  check();
  loop();
}

function stop() {
  st.on = false;
  if (st.timer) { clearTimeout(st.timer); st.timer = null; }
}

function resetHits() { st.hits = {}; }

function state() {
  return {
    on: st.on,
    mode: st.mode,
    activityId: st.activityId,
    title: st.title,
    hitCount: st.hitCount,
    lastAt: st.lastAt,
    lastErr: st.lastErr,
  };
}

module.exports = {
  onHit: onHit,
  check: check,
  start: start,
  stop: stop,
  state: state,
  resetHits: resetHits,
};
