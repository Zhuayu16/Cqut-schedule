const i18n = require("../../utils/i18n");
const CAMPUS_CARD = "https://ecard-h5.cqut.edu.cn/";

Page({
  data: { isEn: false },
  onShow() {
    require("../../utils/theme").apply(this);
    const isEn = i18n.getLanguage() === "en";
    this.setData({ isEn });
    i18n.setNavigationTitle(isEn ? "Campus Card" : "校园卡");
  },
  copyLink() {
    wx.setClipboardData({
      data: CAMPUS_CARD,
      success: () => wx.showToast({ title: this.data.isEn ? "Link copied" : "已复制入口链接", icon: "none" }),
      fail: () => wx.showToast({ title: this.data.isEn ? "Copy failed" : "复制失败", icon: "none" }),
    });
  },

  // 数据源：动态付款码（已是 tab 页，用 switchTab）
  openZxlPay() {
    wx.switchTab({ url: "/pages/zxl-pay/zxl-pay" });
  },

  // 数据源：校园服务总览
  openZxlHome() {
    wx.navigateTo({ url: "/pages/zxl-home/zxl-home" });
  },
});
