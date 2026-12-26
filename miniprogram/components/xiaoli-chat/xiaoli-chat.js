// 小理聊天组件：弹层与标签页共用。会话状态来自 utils/aiChat 单例，两处始终同步。
const aiChat = require("../../utils/aiChat");
const i18n = require("../../utils/i18n");

Component({
  options: { styleIsolation: "apply-shared" },
  properties: {
    embedded: { type: Boolean, value: false },
    themeEffects: { type: Boolean, value: true },
  },
  data: {
    messages: [], pending: false, draft: "", keyboardTop: 0, scrollTop: 0,
    examples: [], strings: {},
  },
  lifetimes: {
    attached() {
      this.unsubscribe = aiChat.subscribe((state) => this.applyState(state));
      this.applyState(aiChat.getState());
      const isEn = i18n.getLanguage() === "en";
      const strings = i18n.section("xiaoli", isEn ? "en" : "zh");
      this.setData({ strings, examples: strings.examples || [] });
      // 语言可能在上一会话后切换过，重算已有消息的动作标签
      this.applyState(aiChat.getState());
    },
    detached() {
      if (this.unsubscribe) this.unsubscribe();
    },
  },
  methods: {
    actionText(type) {
      const s = this.data.strings;
      return { rooms: s.roomsAction, signin: s.signinAction, second: s.secondAction, "work:agenda": s.examsAction, "work:academic": s.gradesAction }[type] || "";
    },
    applyState(state) {
      // 用递增的 scrollTop 贴底，而不是 scroll-into-view：后者会把锚点滚到列表顶部，多滚一个气泡
      this.scrollTop = (this.scrollTop || 0) + 100000;
      const actionText = this.actionText.bind(this);
      // 最近一条小理回答显示开心表情；face 只用于显示，不写入本机存储
      let lastXiaoli = -1;
      state.messages.forEach((item, index) => { if (item.role !== "user") lastXiaoli = index; });
      this.setData({
        messages: state.messages.map((item, index) => {
          if (item.role === "user") return item;
          const face = !state.pending && index === lastXiaoli ? "happy" : "avatar";
          return Object.assign({}, item, { face }, item.action ? { actionText: actionText(item.action) } : null);
        }),
        pending: state.pending,
        scrollTop: this.scrollTop,
      });
      this.triggerEvent("state", { count: state.messages.length, pending: state.pending });
    },
    onInput(e) {
      this.setData({ draft: e.detail.value });
    },
    onSend() {
      const text = this.data.draft.trim();
      if (!text || this.data.pending) return;
      this.setData({ draft: "" });
      aiChat.send(text);
    },
    onChip(e) {
      if (this.data.pending) return;
      aiChat.send(e.currentTarget.dataset.question);
    },
    onKeyboard(e) {
      const height = Math.max(0, Number(e.detail.height) || 0);
      this.setData({ keyboardTop: height });
      this.triggerEvent("keyboard", { height });
    },
    copyMessage(e) {
      const text = e.currentTarget.dataset.text;
      if (text && wx.setClipboardData) wx.setClipboardData({ data: text });
    },
    onAction(e) {
      const type = e.currentTarget.dataset.type;
      if (type === "rooms") {
        wx.navigateTo({ url: "/pages/zxl-services/zxl-services?tab=rooms" });
      } else if (type === "signin") {
        wx.navigateTo({ url: "/pages/zxl-login/zxl-login" });
      } else if (type === "second") {
        wx.switchTab({ url: "/pages/second/second" });
      } else if (type === "work:agenda" || type === "work:academic") {
        require("../../utils/aiqa").requestWorkSection(type.split(":")[1]);
        wx.switchTab({ url: "/pages/work/work" });
      }
    },
  },
});
