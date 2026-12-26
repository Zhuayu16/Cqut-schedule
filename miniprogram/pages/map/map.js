const OFFICIAL_MAP_URL = "https://gis.cqut.edu.cn/cmipsh5/#/";
const i18n = require("../../utils/i18n");

// 高德地图的校区 POI 坐标（GCJ-02），可用于微信原生地图。
const CAMPUS_DESTINATIONS = {
  liangjiang: { latitude: 29.712158, longitude: 106.791541, address: "重庆市两江新区普福大道459号" },
  huaxi: { latitude: 29.452537, longitude: 106.529813, address: "重庆市巴南区红光大道69号" },
};

function campuses(t) {
  return {
    liangjiang: {
    key: "liangjiang",
    name: t.liangjiangCampus,
    image: "/assets/maps/liangjiang.jpg",
    tip: t.liangjiangTip,
    },
    huaxi: {
    key: "huaxi",
    name: t.huaxiCampus,
    image: "/assets/maps/huaxi.jpg",
    tip: t.huaxiTip,
    },
  };
}

Page({
  data: {
    campus: "liangjiang",
    current: { key: "liangjiang", name: "两江校区", image: "/assets/maps/liangjiang.jpg", tip: "" },
    requesting: false,
    permissionDenied: false,
    locating: false,
    hasLocation: false,
    latitude: 0,
    longitude: 0,
    accuracy: 0,
    locationStatus: "进入页面后将自动获取你的位置",
    isEn: false,
    t: i18n.section("map", "zh"),
    previewOpen: false,
  },

  onLoad(options) {
    this.applyLanguage();
    this.showCampus(options && options.campus);
  },

  applyLanguage() {
    const lang = i18n.getLanguage();
    const t = i18n.section("map", lang);
    this.setData({ isEn: lang === "en", t, locationStatus: t.initial });
    i18n.setNavigationTitle(t.title);
  },

  onReady() {
    this.autoLocationStarted = true;
    this.startLocation();
  },

  onShow() {
    require("../../utils/theme").apply(this);
    if (!this.autoLocationStarted || this.data.requesting || this.data.locating || !this.data.permissionDenied) {
      return;
    }
    // 用户可能从小程序右上角设置页返回；检测到已开启后自动继续定位。
    if (!wx.getSetting) return;
    wx.getSetting({
      success: (settings) => {
        if (settings.authSetting && settings.authSetting["scope.userLocation"]) {
          this.startLocation();
          return;
        }
        if (this.getSystemLocationStatus() === "authorized") {
          this.setData({ locationStatus: this.data.t.systemEnabled });
        }
      },
    });
  },

  showCampus(campus) {
    const key = campus === "huaxi" ? "huaxi" : "liangjiang";
    this.setData({ campus: key, current: campuses(this.data.t)[key] });
  },

  selectCampus(e) {
    this.showCampus(e.currentTarget.dataset.campus);
  },

  previewMap() {
    this.setData({ previewOpen: true });
  },

  closePreview() {
    this.setData({ previewOpen: false });
  },

  previewImageError(error) {
    console.warn("校园地图全屏显示失败", error);
    wx.showToast({ title: this.data.t.imageFailed, icon: "none" });
  },

  noop() {},

  toggleLocation() {
    if (this.data.requesting) return;
    if (this.data.locating) this.stopLocation();
    else this.startLocation();
  },

  startLocation() {
    if (!wx.startLocationUpdate || !wx.onLocationChange) {
      wx.showToast({ title: this.data.t.unsupported, icon: "none" });
      return;
    }
    if (this.getSystemLocationStatus() === "denied") {
      this.setData({ requesting: false, permissionDenied: true, locationStatus: this.data.t.systemDenied });
      this.showSystemLocationSettings();
      return;
    }
    this.setData({ requesting: true, permissionDenied: false, locationStatus: this.data.t.requesting });
    if (wx.requirePrivacyAuthorize) {
      wx.requirePrivacyAuthorize({
        success: () => this.ensureLocationPermission(),
        fail: () => this.handlePrivacyError(),
      });
      return;
    }
    this.ensureLocationPermission();
  },

  ensureLocationPermission() {
    if (!wx.getSetting || !wx.authorize) {
      this.beginLocationUpdate();
      return;
    }
    wx.getSetting({
      success: (settings) => {
        const authorized = settings.authSetting && settings.authSetting["scope.userLocation"];
        if (authorized === false) {
          this.setData({ requesting: false, permissionDenied: true, locationStatus: this.data.t.permissionDenied });
          this.showPermissionSettings();
          return;
        }
        if (authorized === true) {
          this.beginLocationUpdate();
          return;
        }
        wx.authorize({
          scope: "scope.userLocation",
          success: () => this.beginLocationUpdate(),
          fail: (error) => this.handleLocationError(error),
        });
      },
      fail: () => this.beginLocationUpdate(),
    });
  },

  beginLocationUpdate() {
    if (!wx.startLocationUpdate || !wx.onLocationChange) {
      this.setData({ requesting: false, locating: false, locationStatus: this.data.t.unsupported });
      return;
    }
    if (this.locationHandler && wx.offLocationChange) {
      wx.offLocationChange(this.locationHandler);
    }
    this.locationHandler = (location) => this.updateLocation(location);
    wx.onLocationChange(this.locationHandler);
    this.setData({ locationStatus: this.data.t.getting });
    wx.startLocationUpdate({
      success: () => {
        this.setData({
          requesting: false,
          locating: true,
          locationStatus: this.data.hasLocation ? this.data.t.updating : this.data.t.waiting,
        });
      },
      fail: (error) => this.handleLocationError(error),
    });
  },

  updateLocation(location) {
    if (!location || !Number(location.latitude) || !Number(location.longitude)) return;
    this.setData({
      hasLocation: true,
      requesting: false,
      permissionDenied: false,
      locating: true,
      latitude: Number(location.latitude),
      longitude: Number(location.longitude),
      accuracy: Math.round(Number(location.accuracy) || 0),
      locationStatus: this.data.t.updating,
    });
  },

  stopLocation() {
    if (this.locationHandler && wx.offLocationChange) {
      wx.offLocationChange(this.locationHandler);
      this.locationHandler = null;
    }
    if (wx.stopLocationUpdate) wx.stopLocationUpdate({});
    this.setData({ requesting: false, locating: false, locationStatus: this.data.t.updatePaused });
  },

  handleLocationError(error) {
    this.stopLocation();
    if (this.getSystemLocationStatus() === "denied") {
      this.setData({ permissionDenied: true, locationStatus: this.data.t.systemDenied });
      this.showSystemLocationSettings();
      return;
    }
    const message = String((error && error.errMsg) || "");
    const errno = Number(error && error.errno);
    if (errno === 112 || /not declared in the privacy agreement|privacy api banned/i.test(message)) {
      console.warn("定位隐私配置未生效", error);
      this.setData({ permissionDenied: false, locationStatus: this.data.t.privacyPending });
      wx.showModal({
        title: this.data.t.privacyPendingTitle,
        content: this.data.t.privacyPendingContent,
        showCancel: false,
      });
      return;
    }
    if (/auth deny|authorize:fail.*deny|user deny/i.test(message)) {
      this.setData({ locationStatus: this.data.t.permissionDenied });
      this.setData({ permissionDenied: true });
      this.showPermissionSettings();
      return;
    }
    console.warn("定位接口调用失败", error);
    wx.showToast({ title: this.data.t.locationFailed, icon: "none" });
    this.setData({ locationStatus: this.data.t.unavailable });
  },

  showPermissionSettings() {
    wx.showModal({
      title: this.data.t.permissionTitle,
      content: this.data.t.permissionContent,
      confirmText: this.data.t.settings,
      cancelText: this.data.t.cancel,
      success: (result) => {
        if (!result.confirm || !wx.openSetting) return;
        wx.openSetting({
          success: (settings) => {
            if (settings.authSetting && settings.authSetting["scope.userLocation"]) {
              this.startLocation();
            } else if (this.getSystemLocationStatus() === "denied") {
              this.setData({ permissionDenied: true, locationStatus: this.data.t.systemDenied });
              this.showSystemLocationSettings();
            } else {
              this.setData({ permissionDenied: true, locationStatus: this.data.t.permissionRetry });
            }
          },
          fail: () => this.setData({ permissionDenied: true, locationStatus: this.data.t.openMenuSettings }),
        });
      },
    });
  },

  getSystemLocationStatus() {
    if (!wx.getAppAuthorizeSetting) return "";
    try {
      const settings = wx.getAppAuthorizeSetting();
      return (settings && settings.locationAuthorized) || "";
    } catch (error) {
      return "";
    }
  },

  showSystemLocationSettings() {
    const canOpenSystemSettings = Boolean(wx.openAppAuthorizeSetting);
    wx.showModal({
      title: this.data.t.systemTitle,
      content: canOpenSystemSettings
        ? this.data.t.systemContent
        : this.data.t.systemContentFallback,
      confirmText: canOpenSystemSettings ? this.data.t.systemSettings : this.data.t.gotIt,
      cancelText: this.data.t.cancel,
      showCancel: canOpenSystemSettings,
      success: (result) => {
        if (!result.confirm || !canOpenSystemSettings) return;
        wx.openAppAuthorizeSetting({
          fail: () => wx.showToast({ title: this.data.t.enableWechat, icon: "none" }),
        });
      },
    });
  },

  handlePrivacyError() {
    this.setData({ requesting: false, permissionDenied: true, locationStatus: this.data.t.privacyNeeded });
    wx.showModal({
      title: this.data.t.privacyTitle,
      content: this.data.t.privacyContent,
      confirmText: this.data.t.privacyGuide,
      cancelText: this.data.t.cancel,
      success: (result) => {
        if (result.confirm && wx.openPrivacyContract) wx.openPrivacyContract({});
      },
    });
  },

  onUnload() {
    if (this.data.locating || this.locationHandler) this.stopLocation();
  },

  openCampusInMap() {
    const destination = CAMPUS_DESTINATIONS[this.data.campus] || CAMPUS_DESTINATIONS.liangjiang;
    if (typeof wx.openLocation !== "function") {
      wx.showToast({ title: this.data.t.mapOpenFailed, icon: "none" });
      return;
    }
    wx.openLocation({
      latitude: destination.latitude,
      longitude: destination.longitude,
      name: this.data.current.name,
      address: destination.address,
      scale: 17,
      fail: () => wx.showToast({ title: this.data.t.mapOpenFailed, icon: "none" }),
    });
  },

  copyOfficialLink() {
    wx.setClipboardData({
      data: OFFICIAL_MAP_URL,
      success: () => wx.showModal({
        title: this.data.t.copied,
        content: this.data.t.officialCopiedFallback,
        showCancel: false,
        confirmText: this.data.t.gotIt,
      }),
    });
  },

  onShareAppMessage() {
    return {
      title: i18n.format(this.data.t.share, { name: this.data.current.name }),
      path: `/pages/map/map?campus=${this.data.campus}`,
    };
  },
});
