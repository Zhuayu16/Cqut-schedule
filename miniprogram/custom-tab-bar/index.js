const entries = [
  { path: "pages/index/index", icon: "calendar", zh: "课表", en: "Schedule" },
  { path: "pages/zxl-pay/zxl-pay", icon: "pay", zh: "付款", en: "Pay" },
  { path: "pages/xiaoli/xiaoli", icon: "xiaoli", zh: "小理", en: "Xiaoli" },
  { path: "pages/second/second", icon: "second", zh: "二课", en: "Activities" },
  { path: "pages/work/work", icon: "work", zh: "工作", en: "Work" },
];

Component({
  data: { entries, current: "", selectedIndex: -1, modalOpen: false, appearance: "", isEn: false, effects: true },
  methods: {
    refresh(route, value) {
      const selectedIndex = entries.findIndex((item) => item.path === route);
      this.setData({
        current: route,
        selectedIndex,
        modalOpen: false,
        appearance: require("../utils/theme").style(value, false),
        isEn: require("../utils/i18n").getLanguage() === "en",
        effects: value.effects,
      });
    },
    setModalOpen(open) {
      if (this.data.modalOpen !== !!open) {
        this.setData({ modalOpen: !!open });
      }
    },
    switchPage(e) {
      const index = Number(e.currentTarget.dataset.index);
      const entry = entries[index];
      if (entry && entry.path !== this.data.current) {
        this.setData({ selectedIndex: index });
        if (this.data.effects && typeof wx.vibrateShort === "function") {
          try { wx.vibrateShort({ type: "light" }); } catch (_) {}
        }
        wx.switchTab({ url: "/" + entry.path });
      }
    },
  },
});
