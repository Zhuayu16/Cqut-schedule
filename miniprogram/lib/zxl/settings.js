// 本地设置（照抄 4214C3F1）：只存偏好，不含任何凭据
var store = require('./store.js');
var CE = require('./contract.js');

var KEY = "settings";

var DEFAULT_SETTINGS = {
  weekend: 'auto',
  remind: false,
  autoSignIn: false,
  autoGrab: false,
  autoSummary: false,
  demoInRange: true,
  tipAddDismissed: false
};

function getSettings() {
  var rec = store.sealedLoad(KEY, function (raw) { return CE.ok(raw); });
  var data = rec && rec.data;
  return Object.assign({}, DEFAULT_SETTINGS, data && typeof data === "object" ? data : {});
}

function updateSettings(patch) {
  var next = Object.assign({}, getSettings(), patch && typeof patch === "object" ? patch : {});
  store.sealedSave(KEY, next, Date.now());
  return next;
}

module.exports = {
  DEFAULT_SETTINGS: DEFAULT_SETTINGS,
  getSettings: getSettings,
  updateSettings: updateSettings
};
