// 门禁：D9640AD4（requireLogin）+ 9B8F51A0（游客）
// 约定：任何写操作前先过 requireLogin / requireVip，缺一不可

var auth = require('./auth.js');
var loginEntry = require('../../utils/loginEntry');

// 统一登录页（不是旧的教务同步登录页）
function openLogin() {
  if (typeof wx === 'undefined' || !wx.navigateTo) return false;
  wx.navigateTo({ url: '/pages/login/login' });
  return true;
}

// 游客态只在内存，不落盘（原程序如此：guest-mode 只删不写）
var guest = false;

function isGuest() {
  return guest;
}

function enterGuest() {
  guest = true;
}

function exitGuest() {
  guest = false;
}

function hasAccount() {
  return auth.isSignedIn();
}

function isSignedIn() {
  return auth.isSignedIn();
}

// 未登录时弹窗引导；返回是否放行
function requireLogin(message) {
  if (auth.isSignedIn()) return true;
  if (typeof wx !== 'undefined' && wx.showModal) {
    wx.showModal({
      title: '需要登录',
      content: message || '该功能需要登录后使用',
      confirmText: '去登录',
      success: function (res) {
        if (res.confirm) openLogin();
      }
    });
  }
  return false;
}

function relogin() {
  return auth.logout(false).then(function () {
    if (typeof wx !== 'undefined' && wx.navigateTo) openLogin();
  });
}

function requireAccount(feature) {
  if (auth.isSignedIn()) return true;
  if (typeof wx !== 'undefined' && wx.showModal) {
    wx.showModal({
      title: feature || '需要登录',
      content: '登录后可查看个人数据',
      confirmText: '去登录',
      success: function (res) {
        if (res.confirm) openLogin();
      }
    });
  }
  return false;
}

module.exports = {
  isGuest: isGuest,
  enterGuest: enterGuest,
  exitGuest: exitGuest,
  hasAccount: hasAccount,
  isSignedIn: isSignedIn,
  openLogin: openLogin,
  requireLogin: requireLogin,
  relogin: relogin,
  requireAccount: requireAccount
};
