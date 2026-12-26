// 页面运行时小工具：照抄 8B280146 的语义（toast / confirm / copy / tick）
// 只做 UI 副作用，不含业务判断

function toast(title, icon) {
  if (typeof wx === 'undefined' || !wx.showToast) return;
  wx.showToast({ title: String(title || ''), icon: icon || 'none', duration: 1800 });
}

function confirm(title, content, confirmText) {
  return new Promise(function (resolve) {
    if (typeof wx === 'undefined' || !wx.showModal) {
      resolve(false);
      return;
    }
    wx.showModal({
      title: title || '确认',
      content: content || '',
      confirmText: confirmText || '好的',
      confirmColor: '#A16207',
      success: function (res) {
        resolve(res.confirm === true);
      },
      fail: function () {
        resolve(false);
      }
    });
  });
}

function copy(data, tip) {
  if (typeof wx === 'undefined' || !wx.setClipboardData) return;
  wx.setClipboardData({
    data: String(data || ''),
    success: function () {
      toast(tip || '已复制');
    }
  });
}

// 点击反馈：轻震动（原程序在 tap 钩子里统一做）
function tick() {
  try {
    if (typeof wx !== 'undefined' && wx.vibrateShort) wx.vibrateShort({ type: 'light' });
  } catch (e) {}
}

// 只 setData 真正变化的键，减少渲染抖动
function setChanged(page, patch, cb) {
  var next = {};
  var dirty = false;
  Object.keys(patch).forEach(function (k) {
    var before = page.data ? page.data[k] : undefined;
    if (JSON.stringify(before) !== JSON.stringify(patch[k])) {
      next[k] = patch[k];
      dirty = true;
    }
  });
  if (dirty) page.setData(next, cb);
  else if (typeof cb === 'function') cb();
}

function goLogin() {
  if (typeof wx !== 'undefined' && wx.navigateTo) require('../../lib/zxl/gate.js').openLogin();
}

module.exports = {
  toast: toast,
  confirm: confirm,
  copy: copy,
  tick: tick,
  setChanged: setChanged,
  goLogin: goLogin
};
