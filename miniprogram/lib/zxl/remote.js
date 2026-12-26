// 远端 API 封装：照抄 D866D813（RemoteApi）
// 只做「取数 + 契约校验 + 归一化」，不做缓存（缓存归各业务模块）

var CE = require('./contract.js');
var api = require('./api.js');

function normalizeSemester(raw) {
  if (!CE.isRecord(raw)) throw api.ApiError('invalid-response', '学期数据异常');
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string') throw api.ApiError('invalid-response', '学期数据异常');
  if (!CE.isInt(raw.firstMonday)) throw api.ApiError('invalid-response', '学期数据异常');
  var totalWeeks = Number(raw.totalWeeks);
  if (!CE.isInt(totalWeeks) || totalWeeks < 1 || totalWeeks > 30) throw api.ApiError('invalid-response', '学期数据异常');
  return { id: raw.id, name: raw.name, firstMonday: raw.firstMonday, totalWeeks: totalWeeks };
}

var pending = null;
var revision = -1;
var payRevision = 0;

// 课表：强制刷新走 POST /schedule/refresh，普通走 GET /schedule
function schedule(force) {
  var epoch = api.apiIdentity();
  if (revision !== epoch) {
    pending = null;
    revision = epoch;
  }
  if (pending) return pending;

  var p = api.request(force ? '/schedule/refresh' : '/schedule', force ? 'POST' : 'GET').then(function (data) {
    if (!CE.isRecord(data) || !CE.isRecord(data.semester) || !Array.isArray(data.sessions)) {
      throw api.ApiError('invalid-response', '课表响应格式异常');
    }
    return {
      semester: normalizeSemester(data.semester),
      sessions: data.sessions,
      coverage: data.coverage || null,
      identity: data.identity || null,
      campusPlaces: Array.isArray(data.campusPlaces) ? data.campusPlaces : []
    };
  });

  pending = p;
  var clear = function () {
    if (pending === p) pending = null;
  };
  p.then(clear, clear);
  return p;
}

function cancelPayCode() {
  payRevision += 1;
}

// 付款码：契约见文档 §12.3，ttl 要减去传输耗时
function payCode() {
  var rev = payRevision;
  return api
    .requestOperation('/card/pay-code', 'POST', {
      budgetMs: 35000,
      isActive: function () {
        return rev === payRevision;
      }
    })
    .then(function (res) {
      var data = res.data;
      var transportMs = res.transportMs || 0;
      if (!CE.isRecord(data)) throw api.ApiError('invalid-response', '付款码数据异常');
      if (typeof data.payload !== 'string' || typeof data.display !== 'string') throw api.ApiError('invalid-response', '付款码数据异常');
      if (!CE.isFiniteNumber(data.ttlMs) || !Array.isArray(data.matrix)) throw api.ApiError('invalid-response', '付款码数据异常');
      var n = data.matrix.length;
      if (n < 29 || n > 185) throw api.ApiError('invalid-response', '付款二维码格式异常');
      for (var i = 0; i < n; i++) {
        var row = data.matrix[i];
        if (!Array.isArray(row) || row.length !== n) throw api.ApiError('invalid-response', '付款二维码格式异常');
      }
      var ttl = data.ttlMs - transportMs;
      if (!isFinite(ttl) || ttl <= 0 || ttl > 60000) throw api.ApiError('rejected', '付款码加载时间过长，请重新获取');
      var balance = CE.isFiniteNumber(data.balanceCents) && Math.floor(data.balanceCents) === data.balanceCents ? data.balanceCents : null;
      return { payload: data.payload, display: data.display, ttlMs: ttl, matrix: data.matrix, balanceCents: balance };
    });
}

// 二课「我的」三类数据
function secondMine(kind, options) {
  var opts = options || {};
  var path = { activities: '/my/activities', credits: '/credits', courses: '/grades' }[kind];
  if (!path) return Promise.reject(api.ApiError('rejected', '未知的数据类型'));
  return api.requestOperation(path, 'GET', { data: Object.assign({}, opts), budgetMs: 60000 }).then(function (res) {
    return res.data;
  });
}

function listings() {
  return api.requestOperation('/activities', 'GET', { budgetMs: 45000 }).then(function (res) {
    return readRows(res.data, ['items', 'activities', 'rows', 'list'], '活动数据格式异常');
  });
}

function readRows(data, keys, message) {
  if (Array.isArray(data)) return data;
  if (CE.isRecord(data)) {
    for (var i = 0; i < keys.length; i++) {
      if (Array.isArray(data[keys[i]])) return data[keys[i]];
    }
  }
  throw api.ApiError('invalid-response', message);
}

function listingDetail(id, warm) {
  return api
    .requestOperation('/activities/' + encodeURIComponent(id) + (warm ? '/warm' : ''), 'GET', { budgetMs: 60000 })
    .then(function (result) {
      var data = result.data;
      if (!CE.isRecord(data)) throw api.ApiError('invalid-response', '活动详情格式异常');
      return CE.isRecord(data.activity) ? data.activity : CE.isRecord(data.item) ? data.item : data;
    });
}

// 通用取数：给尚未封装的端点用（成绩、考试、图书馆…）
function call(path, method, data, budgetMs) {
  return api.requestOperation(path, method || 'GET', { data: data, budgetMs: budgetMs || 45000 }).then(function (res) {
    return res.data;
  });
}

module.exports = {
  schedule: schedule,
  semester: function () {
    return schedule().then(function (r) {
      return r.semester;
    });
  },
  sessions: function () {
    return schedule().then(function (r) {
      return r.sessions;
    });
  },
  payCode: payCode,
  cancelPayCode: cancelPayCode,
  secondMine: secondMine,
  listings: listings,
  readRows: readRows,
  listingDetail: listingDetail,
  call: call
};
