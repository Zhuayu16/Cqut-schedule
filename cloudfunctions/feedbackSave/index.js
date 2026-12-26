/**
 * feedbackSave - 问题反馈入库(云函数)
 *
 * 入参:{text: string, imageFileIds: string[], videoFileId: string}
 * 出参:{errCode, errMsg?, id?}
 *
 * 流程:文本内容安全审核(msgSecCheck)→ 写入云开发数据库 feedback 集合。
 * 图片/视频已由客户端直传云存储(feedback/ 目录),此处仅记录 fileID。
 *
 * ⚠️ 首次使用前:在云开发控制台「数据库」中创建 feedback 集合(权限:仅创建者可读写)。
 */
const cloud = require("wx-server-sdk");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const text = String(event.text || "").trim();
  const imageFileIds = Array.isArray(event.imageFileIds) ? event.imageFileIds.slice(0, 9) : [];
  const videoFileId = event.videoFileId || "";
  if (!text && !imageFileIds.length && !videoFileId) {
    return { errCode: 4000, errMsg: "内容为空" };
  }
  if (text.length > 500) return { errCode: 4001, errMsg: "描述过长(≤500 字)" };

  const uploadedFileIds = imageFileIds.concat(videoFileId ? [videoFileId] : []);
  const cleanupUploads = async () => {
    if (!uploadedFileIds.length) return;
    try {
      await cloud.deleteFile({ fileList: uploadedFileIds });
    } catch (e) {
      // 清理失败交由云存储生命周期规则兜底，不暴露内部错误给用户。
    }
  };

  // 文本内容安全审核(图片/视频为异步审核,后续接入 mediaCheckAsync)
  let audited = "skipped";
  if (text) {
    try {
      const check = await cloud.openapi.security.msgSecCheck({
        openid: OPENID,
        content: text,
        version: 2,
      });
      const suggest = (check.result && check.result.suggest) || "pass";
      audited = suggest;
      if (suggest !== "pass") {
        await cleanupUploads();
        return { errCode: 3001, errMsg: "描述未通过内容审核,无法提交" };
      }
    } catch (e) {
      // 审核不可用时不落库，避免未经审核的用户内容进入后台。
      await cleanupUploads();
      return { errCode: 3002, errMsg: "内容审核暂不可用,请稍后重试" };
    }
  }

  try {
    const db = cloud.database();
    const add = await db.collection("feedback").add({
      data: {
        openid: OPENID,
        text,
        images: imageFileIds,
        video: videoFileId,
        audited,
        createdAt: db.serverDate(),
      },
    });
    return { errCode: 0, id: add._id };
  } catch (e) {
    await cleanupUploads();
    return {
      errCode: 4100,
      errMsg: "写入失败:请在云开发控制台「数据库」中创建 feedback 集合后重试",
    };
  }
};
