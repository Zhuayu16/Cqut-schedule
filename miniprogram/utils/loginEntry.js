const LOGIN = "/pages/login/login";        // 默认：统一账号登录
const LOGIN_LEGACY = "/pages/login/login";          // 旧：教务同步登录（仅课表/我的页显式调用）
let pending = null;
let activePage = null;

function open(campusOnly = false, replace = false) {
  return go(LOGIN, campusOnly, replace);
}

function openLegacy(campusOnly = false, replace = false) {
  return go(LOGIN_LEGACY, campusOnly, replace);
}

function go(url, campusOnly = false, replace = false) {
  const pages = typeof getCurrentPages === "function" ? getCurrentPages() : [];
  if (pending || activePage || pages.some((page) => "/" + page.route === LOGIN)) return false;
  const attempt = {};
  pending = attempt;
  wx[replace ? "redirectTo" : "navigateTo"]({
    url: url + (campusOnly ? "?mode=campus" : ""),
    fail: () => {
      if (pending === attempt) pending = null;
      if (replace) wx.switchTab({ url: "/pages/index/index" });
    },
  });
  return true;
}

function enter(page) {
  if (activePage && activePage !== page) return false;
  activePage = page;
  pending = null;
  return true;
}

function leave(page) {
  if (activePage === page) activePage = null;
}

module.exports = { open, openLegacy, enter, leave };
