// 只保存外观到本机，与账号、课表和云端提醒独立。
const KEY = "cqut_appearance";
const PRESETS = [
  { id: "blue", name: "理工蓝", en: "CQUT Blue", color: "#0B308E", background: "#EDF5FC" },
  { id: "green", name: "松林绿", en: "Pine Green", color: "#23745B", background: "#EDF7F1" },
  { id: "purple", name: "鸢尾紫", en: "Iris Purple", color: "#7250A1", background: "#F3EFF9" },
  { id: "rose", name: "玫瑰粉", en: "Rose", color: "#A83C66", background: "#FBEFF3" },
  { id: "amber", name: "暖杏橙", en: "Warm Amber", color: "#965515", background: "#FCF4E8" },
];
const DEFAULT = { preset: "blue", color: "#0B308E", background: "#EDF5FC", effects: true };
function hex(value) {
  const text = String(value || "").trim();
  return /^#[0-9a-f]{6}$/i.test(text) ? text.toUpperCase() : null;
}
function rgb(color) { return [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16)); }
function luminance(color) {
  return rgb(color).map((n) => { const v = n / 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); })
    .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
}
function foreground(color) {
  const light = luminance(color) + .05;
  return light / (luminance("#172033") + .05) > 1.05 / light ? "#172033" : "#FFFFFF";
}
function normalize(value) {
  const input = value && typeof value === "object" ? value : {};
  const preset = PRESETS.find((p) => p.id === input.preset);
  const custom = input.preset === "custom" && hex(input.color) && hex(input.background) && luminance(hex(input.background)) >= .65;
  return { preset: custom ? "custom" : preset ? preset.id : "blue",
    color: custom ? hex(input.color) : preset ? preset.color : DEFAULT.color,
    background: custom ? hex(input.background) : preset ? preset.background : DEFAULT.background,
    effects: input.effects !== false };
}
function get() {
  try { return normalize(wx.getStorageSync(KEY)); } catch (e) { return normalize(); }
}
function save(value) {
  const normalized = normalize(value);
  try { wx.setStorageSync(KEY, normalized); return normalized; } catch (e) { return null; }
}
function style(value, includeBackground = true) {
  const settings = normalize(value);
  const channels = rgb(settings.color);
  const rgba = (alpha) => `rgba(${channels.join(",")},${alpha})`;
  const ink = luminance(settings.color) > .25 ? channels.map((n) => Math.round(n * .48)) : channels;
  const onPrimary = foreground(settings.color);
  const highlightTarget = onPrimary === "#FFFFFF" && luminance(settings.color) > .12 ? 0 : 255;
  const highlight = channels.map((n) => Math.round(n + (highlightTarget - n) * .12));
  const bright = channels.map((n) => Math.min(255, Math.round(n + (255 - n) * .26)));
  const deep = channels.map((n) => Math.max(8, Math.round(n * .68)));
  const vars = { "theme-primary": settings.color, "theme-ink": `rgb(${ink.join(",")})`, "theme-rgb": channels.join(","),
    "theme-art-opacity": settings.preset === "blue" ? ".10" : ".06",
    "theme-on-primary": onPrimary, "theme-background": settings.background, "theme-highlight": `rgb(${highlight.join(",")})`,
    "theme-bright": `rgb(${bright.join(",")})`, "theme-deep": `rgb(${deep.join(",")})`,
    "theme-soft": rgba(.11), "theme-shadow": rgba(.26), "theme-strong": rgba(.95), "theme-end": rgba(.82),
    "press-scale": settings.effects ? ".965" : "1", "press-swell": settings.effects ? "1.028" : "1", "press-brightness": settings.effects ? "1.05" : "1",
    "press-duration": settings.effects ? "180ms" : "0ms", "press-glow": settings.effects ? rgba(.32) : "transparent" };
  const properties = Object.keys(vars).map((key) => `--${key}:${vars[key]}`).join(";");
  return includeBackground ? properties +
    `;background-color:${settings.background};background-image:radial-gradient(ellipse 80% 42% at 14% 2%,${rgba(.24)},transparent 58%),radial-gradient(ellipse 72% 40% at 90% 10%,rgba(96,178,255,.20),transparent 56%),radial-gradient(ellipse 76% 44% at 86% 62%,${rgba(.14)},transparent 58%),radial-gradient(ellipse 84% 46% at 14% 92%,${rgba(.18)},transparent 60%),linear-gradient(180deg,#f7faff 0%,${settings.background} 52%,#eef4fc 100%);`
    : properties;
}
function apply(page) {
  const value = get();
  page.setData({ themePageStyle: style(value), themeColor: value.color, themeForeground: foreground(value.color), themeEffects: value.effects });
  if (typeof wx.setNavigationBarColor === "function") wx.setNavigationBarColor({ frontColor: "#000000", backgroundColor: value.background });
  if (typeof wx.setBackgroundColor === "function") wx.setBackgroundColor({ backgroundColor: value.background });
  const bar = typeof page.getTabBar === "function" && page.getTabBar();
  if (bar && typeof bar.refresh === "function") bar.refresh(page.route, value);
  return value;
}
module.exports = { KEY, PRESETS, DEFAULT, hex, rgb, luminance, foreground, normalize, get, save, style, apply };
