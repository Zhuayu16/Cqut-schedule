const theme = require("../../utils/theme");
const i18n = require("../../utils/i18n");

Page({
  data: {
    isEn: false,
    themePresets: theme.PRESETS,
    appearance: theme.DEFAULT,
    customColor: theme.DEFAULT.color,
    customBackground: theme.DEFAULT.background,
    themeError: "",
    customChannels: [11, 48, 142],
    bgTints: ["#EDF5FC", "#EDF7F1", "#F3EFF9", "#FBEFF3", "#FCF4E8", "#F4F6FA"],
  },
  onShow() {
    require("../../utils/theme").apply(this);
    const isEn = i18n.getLanguage() === "en";
    this.setData({ isEn });
    i18n.setNavigationTitle(isEn ? "Theme adjustment" : "主题调整");
    this.refreshAppearance();
  },

  refreshAppearance() {
    const appearance = theme.apply(this);
    this.setData({ appearance, customColor: appearance.color, customBackground: appearance.background, customChannels: theme.rgb(appearance.color), themeError: "" });
  },

  selectTheme(e) {
    const preset = theme.PRESETS.find((item) => item.id === e.currentTarget.dataset.id);
    if (preset) this.saveAppearance(Object.assign({}, this.data.appearance, { preset: preset.id }));
  },

  editThemeColor(e) {
    const color = theme.hex(e.detail.value);
    this.setData(Object.assign({ customColor: e.detail.value, themeError: "" }, color ? { customChannels: theme.rgb(color) } : {}));
  },
  editThemeBackground(e) { this.setData({ customBackground: e.detail.value, themeError: "" }); },

  pickBackgroundTint(e) {
    const bg = theme.hex(e.currentTarget.dataset.bg);
    if (bg) this.setData({ customBackground: bg, themeError: "" });
  },

  changeColorChannel(e) {
    const channel = Number(e.currentTarget.dataset.channel);
    const value = Number(e.detail.value);
    if (![0, 1, 2].includes(channel) || !Number.isFinite(value)) return;
    const channels = this.data.customChannels.slice();
    channels[channel] = Math.max(0, Math.min(255, Math.round(value)));
    this.setData({ customChannels: channels, customColor: "#" + channels.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase(), themeError: "" });
  },

  applyCustomTheme() {
    const color = theme.hex(this.data.customColor);
    const background = theme.hex(this.data.customBackground);
    if (!color || !background) {
      this.setData({ themeError: this.data.isEn ? "Use six-digit hex colors, e.g. #7250A1." : "请填写六位颜色值，例如 #7250A1。" });
      return;
    }
    if (theme.luminance(background) < .65) {
      this.setData({ themeError: this.data.isEn ? "Choose a light background to keep the timetable readable." : "请选择浅色背景，以保证课表文字清晰可读。" });
      return;
    }
    this.saveAppearance(Object.assign({}, this.data.appearance, { preset: "custom", color, background }));
  },

  toggleEffects(e) {
    this.saveAppearance(Object.assign({}, this.data.appearance, { effects: !!e.detail.value }));
  },

  saveAppearance(value) {
    if (!theme.save(value)) {
      wx.showToast({ title: this.data.isEn ? "Could not save theme" : "主题保存失败，请重试", icon: "none" });
      return;
    }
    this.refreshAppearance();
  },

  restoreTheme() { this.saveAppearance(theme.DEFAULT); },

});
