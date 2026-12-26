const config = require("./config");

App({
  cloudReady: false,
  autoSyncDone: false,

  onLaunch() {
    try {
      require("./lib/zxl/auth").restore();
    } catch (e) {
      // 旧缓存导致的恢复异常不应影响启动
    }
    // 预热随机池：小程序没有 self.crypto，tweetnacl 的 PRNG 要靠 wx.getRandomValues 喂
    try {
      require("./lib/zxl/crypto")
        .secureReady(2048)
        .catch(() => {});
    } catch (e) {}
    try {
      this.initCloud();
    } catch (e) {
      this.cloudReady = false;
    }
  },

  initCloud() {
    if (this.cloudReady) return true;
    try {
      if (wx.cloud && config.CLOUD_ENV && config.CLOUD_ENV !== "YOUR_ENV_ID") {
        wx.cloud.init({ env: config.CLOUD_ENV, traceUser: false });
        this.cloudReady = true;
      }
    } catch (e) {
      this.cloudReady = false;
    }
    return this.cloudReady;
  },
});
