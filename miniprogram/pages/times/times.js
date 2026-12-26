const schedule = require("../../utils/schedule");
const store = require("../../utils/store");
const i18n = require("../../utils/i18n");

const BUS_TABS = [
  { key: "mon", label: "周一" },
  { key: "weekday", label: "周二至周五" },
  { key: "sat", label: "周六" },
  { key: "holiday", label: "节假日末日" },
];

const BUS_SCHEDULES = {
  mon: [
    ["06:50", "杨家坪校区", "两江校区"],
    ["06:50", "花溪校区", "两江校区"],
    ["07:00", "杨家坪校区", "两江校区"],
    ["07:00", "花溪校区", "两江校区"],
    ["10:30", "两江校区", "经花溪至杨家坪"],
    ["12:30", "杨家坪校区", "两江校区", "12:50 经停花溪"],
    ["12:50", "两江校区", "花溪校区"],
    ["12:50", "两江校区", "经花溪至杨家坪"],
    ["17:40", "两江校区", "经杨家坪至花溪"],
    ["18:30", "杨家坪校区", "两江校区", "19:00 经停花溪"],
    ["20:45", "两江校区", "经杨家坪至花溪"],
  ],
  weekday: [
    ["06:50", "杨家坪校区", "两江校区"],
    ["06:50", "花溪校区", "两江校区"],
    ["07:00", "杨家坪校区", "两江校区"],
    ["07:00", "花溪校区", "两江校区"],
    ["10:30", "两江校区", "经花溪至杨家坪"],
    ["12:30", "杨家坪校区", "两江校区", "12:50 经停花溪"],
    ["12:50", "花溪校区", "两江校区"],
    ["12:50", "两江校区", "经花溪至杨家坪"],
    ["16:00", "杨家坪校区", "两江校区", "16:20 经停花溪"],
    ["16:30", "两江校区", "经花溪至杨家坪"],
    ["17:40", "两江校区", "经杨家坪至花溪"],
    ["18:20", "两江校区", "经杨家坪至花溪"],
    ["18:20", "两江校区", "花溪校区"],
    ["18:30", "杨家坪校区", "两江校区", "19:00 经停花溪"],
    ["20:45", "两江校区", "经杨家坪至花溪"],
  ],
  sat: [
    ["06:50", "杨家坪校区", "两江校区", "07:10 经停花溪"],
    ["12:30", "杨家坪校区", "两江校区", "12:50 经停花溪"],
    ["12:50", "两江校区", "经花溪至杨家坪"],
    ["18:20", "两江校区", "经花溪至杨家坪"],
  ],
  holiday: [["16:30", "杨家坪校区", "两江校区", "16:50 经停花溪"]],
};

function dayGroup(date) {
  const day = date.getDay();
  if (day === 1) return "mon";
  if (day >= 2 && day <= 5) return "weekday";
  if (day === 6) return "sat";
  return "";
}

function localizeRoute(value, t, isEn) {
  if (!isEn || !value) return value;
  if (value === "两江校区") return t.liangjiangCampus;
  if (value === "花溪校区") return t.huaxiCampus;
  if (value === "杨家坪校区") return t.yangjiapingCampus;
  if (value === "经花溪至杨家坪") return t.viaHuaxiYangjiaping;
  if (value === "经杨家坪至花溪") return t.viaYangjiapingHuaxi;
  const stop = /^(\d{2}:\d{2}) 经停花溪$/.exec(value);
  return stop ? i18n.format(t.stopHuaxi, { time: stop[1] }) : value;
}

function rowsFor(key, now, t, isEn) {
  const current = now || new Date();
  const currentMinutes = current.getHours() * 60 + current.getMinutes();
  let marked = false;
  return (BUS_SCHEDULES[key] || []).map((row, index) => {
    const parts = row[0].split(":").map(Number);
    const isNext = !marked && key === dayGroup(current) && parts[0] * 60 + parts[1] >= currentMinutes;
    if (isNext) marked = true;
    return {
      id: `${key}-${index}`,
      time: row[0],
      from: localizeRoute(row[1], t || {}, isEn),
      to: localizeRoute(row[2], t || {}, isEn),
      note: localizeRoute(row[3] || "", t || {}, isEn),
      isNext,
    };
  });
}

function periodRowsForCampus(campus, now) {
  const current = now || new Date();
  const currentMinutes = current.getHours() * 60 + current.getMinutes();
  let marked = false;
  return schedule.periodsForCampus(campus).map((item, index) => {
    const parts = item.start.split(":").map(Number);
    const isNext = !marked && parts[0] * 60 + parts[1] >= currentMinutes;
    if (isNext) marked = true;
    return {
      number: index + 1,
      start: item.start,
      end: item.end,
      isNext,
    };
  });
}

Page({
  data: {
    section: "periods",
    campus: "liangjiang",
    campusLabel: "两江校区",
    periods: [],
    busTabs: BUS_TABS,
    busDay: "weekday",
    busRows: [],
    isEn: false,
    t: i18n.section("times", "zh"),
  },

  onLoad(options) {
    this.applyLanguage();
    const settings = store.getSettings();
    const campus = options && options.campus === "huaxi" ? "huaxi" : settings.campus === "huaxi" ? "huaxi" : "liangjiang";
    const busDay = dayGroup(new Date()) || "weekday";
    this.setCampus(campus, false);
    this.setData({ busDay, busRows: rowsFor(busDay, null, this.data.t, this.data.isEn) });
  },

  onShow() {
    require("../../utils/theme").apply(this);
    this.applyLanguage();
    this.refreshNext();
    this.nextTimer = setInterval(() => this.refreshNext(), 60000);
  },

  onHide() {
    clearInterval(this.nextTimer);
    this.nextTimer = null;
  },

  onUnload() {
    clearInterval(this.nextTimer);
    this.nextTimer = null;
  },

  refreshNext() {
    const now = new Date();
    this.setData({
      periods: periodRowsForCampus(this.data.campus, now),
      busRows: rowsFor(this.data.busDay, now, this.data.t, this.data.isEn),
    });
  },

  applyLanguage() {
    const lang = i18n.getLanguage();
    const t = i18n.section("times", lang);
    const isEn = lang === "en";
    this.setData({
      isEn,
      t,
      campusLabel: this.data.campus === "huaxi" ? t.huaxiCampus : t.liangjiangCampus,
      busTabs: [
        { key: "mon", label: t.mon },
        { key: "weekday", label: t.weekday },
        { key: "sat", label: t.sat },
        { key: "holiday", label: t.holiday },
      ],
    });
    i18n.setNavigationTitle(t.title);
  },

  switchSection(e) {
    this.setData({ section: e.currentTarget.dataset.section === "bus" ? "bus" : "periods" });
  },

  switchCampus(e) {
    this.setCampus(e.currentTarget.dataset.campus, true);
  },

  setCampus(value, persist) {
    const campus = value === "huaxi" ? "huaxi" : "liangjiang";
    const periods = periodRowsForCampus(campus);
    if (persist) store.saveSettings(Object.assign({}, store.getSettings(), { campus }));
    this.setData({ campus, campusLabel: campus === "huaxi" ? this.data.t.huaxiCampus : this.data.t.liangjiangCampus, periods });
  },

  switchBusDay(e) {
    const busDay = e.currentTarget.dataset.day;
    this.setData({ busDay, busRows: rowsFor(busDay, null, this.data.t, this.data.isEn) });
  },
});

module.exports = { BUS_SCHEDULES, dayGroup, rowsFor, periodRowsForCampus };
