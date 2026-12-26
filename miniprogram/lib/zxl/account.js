// 账号命名空间与账号卡：照抄 87A1F4F2
// 目的：同一台手机上切换账号，缓存互不污染

var CE = require('./contract.js');
var store = require('./store.js');

var KEY_ACCOUNT_KEY = 'account-key';
var KEY_ACCOUNT_CARD = 'account-card';

// 25 个缓存前缀，换号时按新旧 key 批量清理
var CACHE_PREFIXES = [
  'schedule', 'listings', 'mine-activities', 'mine-credits', 'mine-courses',
  'auto-tasks', 'auto-summary', 'auto-status', 'exams', 'academic',
  'assessment', 'evaluation', 'card-trades', 'checkin-pending', 'fitness',
  'fitness-sites', 'feedback-cases', 'feedback-form', 'directory-meta',
  'directory-seen', 'campus-events', 'vip-ticket', 'organizer',
  'organizer-access', 'organizer-tpl'
];

function accountKeyOf(id) {
  var a = CE.fnv1a('zx-acct:' + id).toString(16);
  var b = CE.fnv1a(id + ':zx-acct').toString(16);
  while (a.length < 8) a = '0' + a;
  while (b.length < 8) b = '0' + b;
  return a + b;
}

function accountKey() {
  var k = store.rawGet(KEY_ACCOUNT_KEY);
  return typeof k === 'string' && k.length === 16 ? k : null;
}

function cacheKey(name) {
  var k = accountKey();
  return 'cache:' + name + ':' + (k || 'anon');
}

function clearPrefixes(keys, prefixes) {
  keys.forEach(function (k) {
    prefixes.forEach(function (p) {
      store.sealedRemove('cache:' + p + ':' + k);
      store.rawRemove('cache:' + p + ':' + k);
    });
  });
}

function markSignedIn(id, keepOld) {
  var next = accountKeyOf(id);
  var old = accountKey();
  if (old && old !== next && !keepOld) clearPrefixes([old], CACHE_PREFIXES);
  store.rawSet(KEY_ACCOUNT_KEY, next);
  return next;
}

function markSignedOut() {
  store.rawRemove(KEY_ACCOUNT_KEY);
  store.rawRemove(KEY_ACCOUNT_CARD);
  store.sealedRemove(KEY_ACCOUNT_CARD);
}

function saveAccountCard(card) {
  var payload = {
    nickname: (card && card.nickname) || '',
    maskedId: (card && card.maskedId) || '',
    line: (card && card.line) || '',
    campus: (card && card.campus) || null,
    identity: (card && card.identity) || null,
    ownerKey: accountKey()
  };
  store.sealedSave(KEY_ACCOUNT_CARD, payload, Date.now());
  return payload;
}

function accountCard() {
  var rec = store.sealedLoad(KEY_ACCOUNT_CARD, function (raw) {
    if (!raw || typeof raw !== 'object') return CE.err('bad card');
    if (typeof raw.nickname !== 'string' || typeof raw.maskedId !== 'string') return CE.err('bad card');
    return CE.ok(raw);
  });
  return rec ? rec.data : null;
}

module.exports = {
  CACHE_PREFIXES: CACHE_PREFIXES,
  accountKeyOf: accountKeyOf,
  accountKey: accountKey,
  cacheKey: cacheKey,
  markSignedIn: markSignedIn,
  markSignedOut: markSignedOut,
  saveAccountCard: saveAccountCard,
  accountCard: accountCard
};
