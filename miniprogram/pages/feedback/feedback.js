const store = require("../../utils/store");
const i18n = require("../../utils/i18n");

Page({
  data: {
    text: "",
    images: [], // 本地临时路径
    video: "", // 本地临时路径(最多 1 个)
    agreed: false,
    submitting: false,
    cloudReady: false,
    isEn: false,
    t: i18n.section("feedback", "zh"),
  },

  onLoad() {
    this.applyLanguage();
    this.setData({ cloudReady: getApp().cloudReady });
  },

  onShow() {
    require("../../utils/theme").apply(this);
    this.applyLanguage();
  },

  applyLanguage() {
    const lang = i18n.getLanguage();
    const t = i18n.section("feedback", lang);
    this.setData({ isEn: lang === "en", t });
    i18n.setNavigationTitle(t.title);
  },

  onInput(e) {
    this.setData({ text: e.detail.value });
  },

  toggleAgree() {
    this.setData({ agreed: !this.data.agreed });
  },

  openPrivacyPolicy() {
    wx.navigateTo({ url: "/pages/legal/legal?type=privacy" });
  },

  /* 图片:最多 9 张 */
  chooseImages() {
    if (!this.data.agreed) {
      wx.showToast({ title: this.data.t.agreeFirst, icon: "none" });
      return;
    }
    const left = 9 - this.data.images.length;
    if (left <= 0) {
      wx.showToast({ title: this.data.t.maxImages, icon: "none" });
      return;
    }
    wx.chooseMedia({
      count: left,
      mediaType: ["image"],
      sizeType: ["compressed"],
      success: (res) => {
        const paths = res.tempFiles.map((f) => f.tempFilePath);
        this.setData({ images: this.data.images.concat(paths) });
      },
    });
  },

  removeImage(e) {
    const i = Number(e.currentTarget.dataset.i);
    const images = this.data.images.slice();
    images.splice(i, 1);
    this.setData({ images });
  },

  previewImage(e) {
    const i = Number(e.currentTarget.dataset.i);
    wx.previewImage({ urls: this.data.images, current: this.data.images[i] });
  },

  /* 视频:最多 1 个,≤60s */
  chooseVideo() {
    if (!this.data.agreed) {
      wx.showToast({ title: this.data.t.agreeFirst, icon: "none" });
      return;
    }
    if (this.data.video) {
      wx.showToast({ title: this.data.t.maxVideo, icon: "none" });
      return;
    }
    wx.chooseMedia({
      count: 1,
      mediaType: ["video"],
      maxDuration: 60,
      sourceType: ["album", "camera"],
      success: (res) => {
        const f = res.tempFiles[0];
        if (f.size > 50 * 1024 * 1024) {
          wx.showToast({ title: this.data.t.videoLarge, icon: "none" });
          return;
        }
        this.setData({ video: f.tempFilePath });
      },
    });
  },

  removeVideo() {
    this.setData({ video: "" });
  },

  /** 上传单个文件到云存储,返回 fileID。 */
  uploadFile(filePath) {
    const ext = filePath.split(".").pop() || "bin";
    const cloudPath = `feedback/${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`;
    return wx.cloud.uploadFile({ cloudPath, filePath });
  },

  async cleanupFiles(fileList) {
    if (!fileList.length || !wx.cloud.deleteFile) return;
    try {
      await wx.cloud.deleteFile({ fileList });
    } catch (e) {
      // 云端也会在审核/入库失败时清理；客户端清理失败不覆盖原始错误。
    }
  },

  async submit() {
    const { text, images, video, agreed, submitting, cloudReady } = this.data;
    if (submitting) return;
    if (!text.trim() && !images.length && !video) {
      wx.showToast({ title: this.data.t.empty, icon: "none" });
      return;
    }
    if (!agreed) {
      wx.showToast({ title: this.data.t.agreeFirst, icon: "none" });
      return;
    }
    if (!cloudReady) {
      wx.showModal({
        title: this.data.t.unavailableTitle,
        content: this.data.t.unavailable,
        cancelText: this.data.t.cancel,
        confirmText: this.data.t.copyEmail,
        success: (result) => {
          if (!result.confirm) return;
          wx.setClipboardData({
            data: "huayuzhou@foxmail.com",
            success: () => wx.showToast({ title: this.data.t.emailCopied, icon: "none" }),
          });
        },
      });
      return;
    }

    this.setData({ submitting: true });
    let uploadedFileIds = [];
    try {
      const imageUploads = await Promise.all(
        images.map((p) =>
          this.uploadFile(p)
            .then((up) => ({ up }))
            .catch((error) => ({ error }))
        )
      );
      const imageFileIds = imageUploads.filter((x) => x.up).map((x) => x.up.fileID);
      uploadedFileIds = imageFileIds.slice();
      const failedUpload = imageUploads.find((x) => x.error);
      if (failedUpload) throw failedUpload.error;
      let videoFileId = "";
      if (video) {
        const up = await this.uploadFile(video);
        videoFileId = up.fileID;
        uploadedFileIds.push(videoFileId);
      }

      const res = await wx.cloud.callFunction({
        name: "feedbackSave",
        data: { text: text.trim(), imageFileIds, videoFileId },
      });
      const r = res.result || {};
      if (r.errCode !== 0) {
        await this.cleanupFiles(uploadedFileIds);
        wx.showToast({ title: i18n.safeError(r.errMsg, this.data.t.submitFailed, this.data.isEn ? "en" : "zh"), icon: "none", duration: 2500 });
        return;
      }

      wx.showToast({ title: this.data.t.success, icon: "success" });
      this.setData({ text: "", images: [], video: "" });
      setTimeout(() => wx.navigateBack({ fail: () => {} }), 1200);
    } catch (e) {
      await this.cleanupFiles(uploadedFileIds);
      wx.showToast({ title: i18n.safeError(e.message, this.data.t.retry, this.data.isEn ? "en" : "zh"), icon: "none", duration: 2500 });
    } finally {
      this.setData({ submitting: false });
    }
  },
});
