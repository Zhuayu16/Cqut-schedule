// ⚠️ 已停用：课表通道与服务通道改为完全独立，页面不再调用本模块。
// 保留文件只为兼容历史引用；如需恢复「一次登录两边通」，重新在服务页接入 ensureSignedIn 即可。
/**
 * 统一会话桥接：将本机已保存的统一身份凭证与校园服务会话（付款/二课/工作/服务）打通。
 * - 全局单飞去重，切换多个 tab 不会并发重复登录；
 * - 显式退出登录或清除凭证后会标记暂停自动桥接，直到用户再次主动登录；
 * - 同一组凭证若静默登录失败一次，本次运行不再反复重试，避免触发风控锁号。
 */

const store = require("./store");
const auth = require("../lib/zxl/auth");
const gate = require("../lib/zxl/gate");

let inflight = null;
let blockedKey = "";
let pausedByLogout = false;

function credSignature(cred) {
  if (!cred || !cred.yhm || !cred.password) return "";
  return `${String(cred.yhm).trim()}|${cred.password.length}`;
}

function resetBridge() {
  inflight = null;
  blockedKey = "";
  pausedByLogout = false;
}

function pauseAutoBridge() {
  inflight = null;
  pausedByLogout = true;
}

/**
 * 确保校园服务已登录：
 * - 已登录直接返回 true；
 * - 未登录但本机已记住统一身份凭证时，静默登录一次；
 * - 无凭证或登录失败返回 false。
 */
function ensureSignedIn() {
  auth.restore();
  if (auth.isSignedIn()) return Promise.resolve(true);
  if (pausedByLogout) return Promise.resolve(false);
  const cred = store.getCredentials();
  if (!cred || cred.campusAuthorized !== true || !cred.yhm || !cred.password) return Promise.resolve(false);
  const sig = credSignature(cred);
  if (blockedKey && blockedKey === sig) return Promise.resolve(false);
  if (inflight) return inflight;

  inflight = auth
    .signIn(String(cred.yhm).trim(), cred.password)
    .then((failure) => {
      if (!failure && auth.isSignedIn()) {
        gate.exitGuest();
        blockedKey = "";
        return true;
      }
      blockedKey = sig;
      return false;
    })
    .catch(() => {
      blockedKey = sig;
      return false;
    })
    .then((ok) => {
      inflight = null;
      return ok;
    });

  return inflight;
}

function hasSavedCredentials() {
  const cred = store.getCredentials();
  return !!(cred && cred.campusAuthorized === true && cred.yhm && cred.password && !pausedByLogout);
}

module.exports = {
  ensureSignedIn,
  hasSavedCredentials,
  resetBridge,
  pauseAutoBridge,
};
