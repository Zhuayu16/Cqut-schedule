const crypto = require("crypto");
const cloud = require("wx-server-sdk");
const { createSender } = require("./wechat");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const sender = createSender();
// 当前已生效模板的实际字段：时间 time3、地点 thing4、课程名称 thing8、备注 thing5。
const FIELD_TIME = "time3";
const FIELD_PLACE = "thing4";
const FIELD_COURSE = "thing8";
const FIELD_NOTE = "thing5";

function formatTime(value) {
  // 云函数运行时区不固定，显式转为北京时间。
  const date = new Date(new Date(value).getTime() + 8 * 3600000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

function messageData(item) {
  const data = {};
  data[FIELD_COURSE] = { value: String(item.courseName || "课程").slice(0, 20) };
  data[FIELD_TIME] = { value: formatTime(item.classAt).slice(0, 20) };
  data[FIELD_PLACE] = { value: String(item.place || "教室待定").slice(0, 20) };
  data[FIELD_NOTE] = { value: String(item.note || "请提前做好上课准备").slice(0, 20) };
  return data;
}

exports.main = async (event) => {
  const startedAt = Date.now();
  let service;
  try { service = await sender.info(); }
  catch (error) {
    const result = { errCode: Number(error.errCode) || 5202, errMsg: error.message, senderReady: false };
    if (!event || !event.action) {
      await cloud.database().collection("course_reminders").doc("dispatcher_health").set({
        data: { kind: "health", lastRunAt: cloud.database().serverDate(), senderReady: false, errorCode: result.errCode, errorMessage: result.errMsg },
      });
    }
    return result;
  }
  if (event && event.action === "health") return service;
  if (event && event.action === "test") {
    const { OPENID } = cloud.getWXContext();
    if (!OPENID) return { errCode: 4010, errMsg: "请在小程序内发送测试消息" };
    try {
      await sender.send(OPENID, messageData({ courseName: "课前提醒送达测试", place: "测试教室", classAt: Date.now() + 30 * 60000, note: "仅测试送达，不开启持续提醒" }));
      return { errCode: 0 };
    } catch (error) { return { errCode: Number(error.errCode) || 5202, errMsg: error.message }; }
  }
  if (event && event.action) return { errCode: 4000, errMsg: "无效操作" };
  const db = cloud.database();
  const _ = db.command;
  const now = new Date();
  const result = await db
    .collection("course_reminders")
    .where({ status: "pending", dueAt: _.lte(now) })
    .limit(100)
    .get();

  let sent = 0;
  let failed = 0;
  let cancelled = 0;
  for (const item of result.data || []) {
    // 给结果落库预留时间；未领取的消息留待下一轮，不重复发送结果未知的消息。
    if (Date.now() - startedAt > 40000) break;
    const ref = db.collection("course_reminders").doc(item._id);
    const controlId = `control_${crypto.createHash("sha256").update(item.openid || "").digest("hex")}`;
    let control;
    try {
      const controls = await db.collection("course_reminders").where({ _id: controlId }).limit(1).get();
      control = (controls.data || [])[0];
    } catch (error) {
      await ref.update({
        data: { status: "failed", errorCode: 0, errorMessage: "读取订阅状态失败，未发送", handledAt: db.serverDate() },
      });
      failed++;
      continue;
    }
    if (control && (!control.enabled || item.revision !== control.revision)) {
      await ref.update({ data: { status: "cancelled", handledAt: db.serverDate() } });
      cancelled++;
      continue;
    }
    if (Date.now() - new Date(item.dueAt).getTime() > 20 * 60000) {
      await ref.update({ data: { status: "expired", handledAt: db.serverDate() } });
      continue;
    }
    // 原子领取，防止定时任务重叠发送同一条消息。
    const claimed = await db.collection("course_reminders").where({ _id: item._id, status: "pending" })
      .update({ data: { status: "sending", handledAt: db.serverDate() } });
    if (!claimed.stats || !claimed.stats.updated) continue;
    try {
      await sender.send(item.openid, messageData(item));
      await ref.update({ data: { status: "sent", handledAt: db.serverDate() } });
      sent++;
    } catch (e) {
      await ref.update({
        data: {
          status: "failed",
          errorCode: Number(e.errCode) || 0,
          errorMessage: String(e.errMsg || e.message || "发送失败").slice(0, 100),
          handledAt: db.serverDate(),
        },
      });
      failed++;
    }
  }
  await db.collection("course_reminders").doc("dispatcher_health").set({
    data: { kind: "health", lastRunAt: db.serverDate(), senderReady: true, checked: (result.data || []).length, sent, failed, cancelled },
  });
  return { errCode: 0, checked: (result.data || []).length, sent, failed, cancelled };
};

module.exports.messageData = messageData;
