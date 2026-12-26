// 存储层：vault（主密钥 + 密文条目）+ 明文兜底 envelope
// 照抄 6F544EE7 / E4705463：写优先加密，读失败才回落明文，命中明文就地迁移

var crypto = require('./crypto.js');
var CONFIG = require('./config.js').CONFIG;

var VAULT_KEY_STORAGE = 'secure:vault-key'; // base64(32B)
var PREFIX = 'secure:';
var cachedVaultKey = null;

function rawGet(key) {
  try {
    if (typeof wx !== 'undefined' && wx.getStorageSync) return wx.getStorageSync(key);
  } catch (e) {}
  return null;
}

function rawSet(key, value) {
  try {
    if (typeof wx !== 'undefined' && wx.setStorageSync) {
      wx.setStorageSync(key, value);
      return true;
    }
  } catch (e) {}
  return false;
}

function rawRemove(key) {
  try {
    if (typeof wx !== 'undefined' && wx.removeStorageSync) wx.removeStorageSync(key);
  } catch (e) {}
}

function vaultKey() {
  if (cachedVaultKey) return cachedVaultKey;
  var stored = rawGet(VAULT_KEY_STORAGE);
  var bytes = typeof stored === 'string' ? crypto.fromBase64(stored) : null;
  if (!bytes || bytes.length !== 32) {
    bytes = crypto.randomBytes(32);
    rawSet(VAULT_KEY_STORAGE, crypto.toBase64(bytes));
  }
  cachedVaultKey = bytes;
  return bytes;
}

function vaultSave(key, value) {
  try {
    rawSet(PREFIX + key, crypto.localSeal(vaultKey(), value));
    return true;
  } catch (e) {
    return false;
  }
}

function vaultLoad(key) {
  var raw = rawGet(PREFIX + key);
  if (typeof raw !== 'string') return null;
  try {
    return crypto.localOpen(vaultKey(), raw);
  } catch (e) {
    // 旧版本/损坏的密文：当作没有，绝不阻断启动或登录
    return null;
  }
}

function vaultRemove(key) {
  rawRemove(PREFIX + key);
  rawRemove(key);
}

function envelope(value, savedAt) {
  return { v: CONFIG.STORAGE_VERSION, savedAt: savedAt, data: value };
}

function openEnvelope(raw, decode) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.v !== CONFIG.STORAGE_VERSION) return null;
  if (typeof decode !== 'function') return raw;
  var result = decode(raw.data);
  if (!result || result.ok !== true) return null;
  return { savedAt: raw.savedAt, data: result.value };
}

// 加密写，失败回落明文
function sealedSave(key, data, savedAt) {
  var at = typeof savedAt === 'number' ? savedAt : Date.now();
  var body = envelope(data, at);
  if (vaultSave(key, body)) {
    rawRemove(key);
    return true;
  }
  rawSet(key, body);
  return true;
}

// 先读密文，再读明文；明文命中则迁移
function sealedLoad(key, decode) {
  var sealed = vaultLoad(key);
  var hit = sealed ? openEnvelope(sealed, decode) : null;
  if (hit) return hit;
  var plain = rawGet(key);
  if (!plain) return null;
  if (typeof plain === 'string') {
    try {
      plain = JSON.parse(plain);
    } catch (e) {
      return null;
    }
  }
  var opened = openEnvelope(plain, decode);
  if (opened) {
    vaultSave(key, plain);
    rawRemove(key);
    return opened;
  }
  return null;
}

function sealedRemove(key) {
  vaultRemove(key);
}

module.exports = {
  vaultKey: vaultKey,
  vaultSave: vaultSave,
  vaultLoad: vaultLoad,
  vaultRemove: vaultRemove,
  envelope: envelope,
  openEnvelope: openEnvelope,
  sealedSave: sealedSave,
  sealedLoad: sealedLoad,
  sealedRemove: sealedRemove,
  rawGet: rawGet,
  rawSet: rawSet,
  rawRemove: rawRemove
};
