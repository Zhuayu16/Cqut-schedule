// 一键评教 + 学业评估（对照 EA26F170）
// 接口：/evaluation/status GET、/evaluation/scan POST、/evaluation/submit POST {items,consent}
//       /assessment GET|POST、/assessment/refresh POST、/assessment/plan GET ?last&has
var api = require('./api.js');
var CE = require('./contract.js');

function dataOf(res) { return res && res.data !== undefined ? res.data : res; }

function evalStatus() {
  return api.request('/evaluation/status').then(dataOf).catch(function (e) {
    if (e && e.code === 'verification') return { available: false, history: [], message: '学校要求进一步验证，请先到学校官方平台处理' };
    throw e;
  });
}

function evalScan() {
  return api.requestOperation('/evaluation/scan', 'POST', { data: {}, budgetMs: 150000 }).then(dataOf);
}

function evalSubmit(items) {
  return api.requestOperation('/evaluation/submit', 'POST', { data: { items: items || [], consent: true }, budgetMs: 300000 }).then(dataOf);
}

function assessment(force) {
  return api.requestOperation(force ? '/assessment/refresh' : '/assessment', force ? 'POST' : 'GET', { budgetMs: 150000 }).then(dataOf);
}

function assessmentPlan(last, has) {
  return api.request('/assessment/plan', 'GET', { last: last || 0, has: has ? '1' : '0' }).catch(function () { return null; });
}

function academic(force) {
  return api.requestOperation(force ? '/academic/refresh' : '/academic', force ? 'POST' : 'GET', { budgetMs: 90000 }).then(dataOf);
}

// 把后端返回的树状/表状数据统一摊平成 {label,value} 行
function flatten(obj, depth, prefix, out) {
  depth = depth || 0;
  prefix = prefix || '';
  out = out || [];
  if (out.length > 120 || obj === null || obj === undefined) return out;
  if (Array.isArray(obj)) {
    obj.slice(0, 60).forEach(function (v, i) {
      if (v === null || typeof v !== 'object') out.push({ label: prefix + ' #' + (i + 1), value: String(v) });
      else flatten(v, depth + 1, prefix, out);
    });
    return out;
  }
  if (typeof obj !== 'object') { out.push({ label: prefix || '值', value: String(obj) }); return out; }
  Object.keys(obj).slice(0, 40).forEach(function (k) {
    var v = obj[k];
    var label = prefix ? prefix + ' · ' + k : k;
    if (v === null || v === undefined) return;
    if (typeof v === 'object') flatten(v, depth + 1, label, out);
    else out.push({ label: label, value: String(v) });
  });
  return out;
}

module.exports = {
  evalStatus: evalStatus,
  evalScan: evalScan,
  evalSubmit: evalSubmit,
  assessment: assessment,
  assessmentPlan: assessmentPlan,
  academic: academic,
  flatten: flatten,
};
