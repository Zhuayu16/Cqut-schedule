// 通知公告（对照 2924D9C7）：GET /notices、POST /notices/receipt
var api = require('./api.js');
var CE = require('./contract.js');

var CACHE_KEY = 'zxl-notices:cache:v1';
var READ_KEY = 'zxl-notices:read:v1';
var memo = null;

function cut(s, n) { return typeof s === 'string' ? s.slice(0, n) : ''; }

function decodeNotices(raw) {
  var arr = Array.isArray(raw) ? raw : (CE.isRecord(raw) && Array.isArray(raw.items) ? raw.items : (CE.isRecord(raw) && Array.isArray(raw.notices) ? raw.notices : []));
  var out = [];
  arr.forEach(function (it, i) {
    if (!CE.isRecord(it)) return;
    var id = String(it.id || it.noticeId || ('n' + i));
    out.push({
      id: id,
      title: cut(it.title, 80) || '通知',
      content: cut(it.content || it.body || it.summary || '', 800),
      time: it.publishAt || it.time || it.createdAt || it.publishedAt || 0,
      url: /^https?:\/\//.test(cut(it.url, 200)) ? cut(it.url, 200) : '',
      pinned: it.pinned === true || it.top === true,
    });
  });
  return out;
}

function readSet() {
  try { var e = wx.getStorageSync(READ_KEY); return Array.isArray(e) ? e : []; } catch (err) { return []; }
}

function loadCache() {
  if (memo) return memo;
  try { var c = wx.getStorageSync(CACHE_KEY); if (c && typeof c.at === 'number') memo = { at: c.at, list: c.list || [] }; } catch (e) {}
  return memo;
}

function cachedNotices() { var c = loadCache(); return c ? c.list : []; }

function refreshNotices(force) {
  var c = loadCache();
  if (!force && c && Date.now() - c.at < 25000) return Promise.resolve(c.list);
  var req = api.request('/notices', 'GET', undefined, false, 6000).catch(function (e) {
    if (e && (e.code === 'unauthorized' || e.code === 'expired')) return api.request('/notices', 'GET', undefined, true, 6000);
    throw e;
  });
  return req.then(function (raw) {
    var list = decodeNotices(raw);
    memo = { at: Date.now(), list: list };
    try { wx.setStorageSync(CACHE_KEY, memo); } catch (e) {}
    return list;
  }).catch(function () { return c ? c.list : []; });
}

function markRead(id) {
  var read = readSet();
  var key = String(id);
  if (read.indexOf(key) < 0) read.push(key);
  try { wx.setStorageSync(READ_KEY, read.slice(-500)); } catch (e) {}
  return api.request('/notices/receipt', 'POST', { id: key, event: 'read' }, false, 6000)
    .then(function (d) { return d && (d.recorded === true || d.gone === true); })
    .catch(function () { return false; });
}

function unreadCount() {
  var read = readSet();
  return cachedNotices().filter(function (n) { return read.indexOf(String(n.id)) < 0; }).length;
}

function isRead(id) { return readSet().indexOf(String(id)) >= 0; }

module.exports = {
  decodeNotices: decodeNotices,
  cachedNotices: cachedNotices,
  refreshNotices: refreshNotices,
  markRead: markRead,
  unreadCount: unreadCount,
  isRead: isRead,
};
