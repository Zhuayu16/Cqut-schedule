// 小理：完整对话标签页。会话与课表页弹层共用 utils/aiChat。
const aiChat = require("../../utils/aiChat");
const i18n = require("../../utils/i18n");

Page({
  data: {
    isEn: false,
    chatPending: false,
    justAnswered: false,
    t: i18n.section("xiaoli", "zh"),
  },

  onShow() {
    require("../../utils/theme").apply(this);
    const isEn = i18n.getLanguage() === "en";
    this.setData({ isEn, t: i18n.section("xiaoli", isEn ? "en" : "zh") });
    i18n.setNavigationTitle(isEn ? "Xiaoli" : "小理");
  },

  onHide() {
    this.syncTabBarModal(false);
  },

  syncTabBarModal(open) {
    const bar = typeof this.getTabBar === "function" && this.getTabBar();
    if (bar && typeof bar.setModalOpen === "function") bar.setModalOpen(open);
  },

  onChatKeyboard(e) {
    // 键盘弹起时隐藏底部导航，避免输入栏与导航重叠。
    this.syncTabBarModal(e.detail.height > 0);
  },

  /** 头像跟着聊天状态动：思考时歪头，回答完弹一下 */
  onChatState(e) {
    const pending = e.detail.pending;
    const wasPending = this.data.chatPending;
    if (pending === wasPending && !pending) return;
    this.setData({ chatPending: pending });
    if (wasPending && !pending) {
      // 重新触发一次弹跳动画
      this.setData({ justAnswered: false });
      setTimeout(() => this.setData({ justAnswered: true }), 30);
      setTimeout(() => this.setData({ justAnswered: false }), 900);
    }
  },

  onClear() {
    if (!aiChat.getState().messages.length) return;
    const t = this.data.t;
    wx.showModal({
      title: t.clearTitle,
      content: t.clearContent,
      confirmText: t.clearConfirm,
      cancelText: this.data.isEn ? "Cancel" : "取消",
      success: (result) => {
        if (result.confirm) aiChat.clear();
      },
    });
  },
});
