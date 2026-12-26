// 体测 + 我的报名记录（对照 3C3AA2A5）
// GET /fitness?year=&refresh=1 · GET /fitness/record?yearNum= · POST /fitness/cancel
// GET /second/registrations
var api = require('./api.js');

function dataOf(res) { return res && res.data !== undefined ? res.data : res; }
function cut(s, n) { return typeof s === 'string' ? s.slice(0, n) : ''; }

function fitnessOverview(opts) {
  var data = {};
  if (opts && opts.year) data.year = opts.year;
  if (opts && opts.refresh) data.refresh = '1';
  return api.requestOperation('/fitness', 'GET', { data: data, budgetMs: 90000 }).then(dataOf);
}

function fitnessRecord(yearNum) {
  return api.requestOperation('/fitness/record', 'GET', { data: { yearNum: yearNum }, budgetMs: 90000 }).then(dataOf);
}

// body: { classId, date:'YYYY-MM-DD HH:mm' , testTime:'HH:mm', appointId }
function cancelFitness(row) {
  return api.requestOperation('/fitness/cancel', 'POST', {
    data: {
      classId: row.classId,
      date: String(row.date || '').slice(0, 10),
      testTime: row.time || row.testTime || '',
      appointId: row.appointId,
    },
    budgetMs: 90000,
  }).then(dataOf);
}

function registrations() {
  return api.requestOperation('/second/registrations', 'GET', { budgetMs: 60000 }).then(dataOf).then(function (data) {
    var items = data && Array.isArray(data.items) ? data.items : [];
    return items.map(function (e) {
      return {
        id: cut(e.id, 16),
        title: cut(e.title, 80),
        state: cut(e.state, 10),
        cancellable: e.cancellable === true,
        closed: e.closed === true,
        details: Array.isArray(e.details) ? e.details.filter(function (x) { return typeof x === 'string'; }) : [],
      };
    });
  });
}

// 把结构未知的体测/成绩数据摊平成 label/value 行，供页面直接展示
function flatten(obj, prefix, out, depth) {
  prefix = prefix || '';
  out = out || [];
  depth = depth || 0;
  if (out.length > 80 || obj === null || obj === undefined) return out;
  if (Array.isArray(obj)) {
    obj.slice(0, 30).forEach(function (v) {
      if (v === null || typeof v !== 'object') out.push({ label: prefix || '项', value: String(v) });
      else flatten(v, '', out, depth + 1);
    });
    return out;
  }
  if (typeof obj !== 'object') { out.push({ label: prefix || '值', value: String(obj) }); return out; }
  Object.keys(obj).slice(0, 30).forEach(function (k) {
    var v = obj[k];
    if (v === null || v === undefined || v === '') return;
    var label = prefix ? prefix + ' · ' + k : k;
    if (typeof v === 'object') flatten(v, label, out, depth + 1);
    else out.push({ label: label, value: String(v) });
  });
  return out;
}

module.exports = {
  fitnessOverview: fitnessOverview,
  fitnessRecord: fitnessRecord,
  cancelFitness: cancelFitness,
  registrations: registrations,
  flatten: flatten,
};
