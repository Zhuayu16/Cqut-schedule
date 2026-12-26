const crypto = require("crypto");
const cloud = require("wx-server-sdk");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const TEMPLATE_ID = "USO3gMydjSTJWkumZpw-0Bzh_OHpJ9Yq-wDeoiWGD48";
const APP_ID = "wx734b6a8ac0e49a24";

function text(value, max) {
  return String(value || "").trim().slice(0, max);
}

exports.main = async (event) => {
  if (event && event.action === "templateInfo") {
    try {
      const result = await cloud.openapi({ appid: APP_ID }).subscribeMessage.getTemplateList();
      const templates = Array.isArray(result.data) ? result.data : [];
      const template = templates.find((item) => item.priTmplId === TEMPLATE_ID);
      return template
        ? { errCode: 0, templateType: Number(template.type), content: String(template.content || ""),
          longTermTemplates: templates.filter((item) => Number(item.type) === 3).map((item) => ({ title: item.title, templateId: item.priTmplId, content: item.content })) }
        : { errCode: 4040, errMsg: "当前账号未配置课前提醒模板" };
    } catch (error) {
      return { errCode: 5100, errMsg: String(error.errMsg || error.message || "无法读取订阅模板").slice(0, 180) };
    }
  }
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { errCode: 4010, errMsg: "无法获取当前微信用户" };
  const db = cloud.database();
  const collection = db.collection("course_reminders");
  const controlId = `control_${crypto.createHash("sha256").update(OPENID).digest("hex")}`;
  if (event && event.action === "cancel") {
    try {
      await collection.doc(controlId).set({
        data: { kind: "control", openid: OPENID, enabled: false, enabledAt: 0, updatedAt: db.serverDate() },
      });
      return { errCode: 0 };
    } catch (error) {
      return { errCode: 4101, errMsg: "取消提醒失败，请稍后重试" };
    }
  }
  if (event && event.action === "status") {
    try {
      let control = null;
      try { control = (await collection.doc(controlId).get()).data; } catch (e) { /* 首次使用尚无控制记录 */ }
      const filter = { openid: OPENID };
      if (control && control.revision) filter.revision = control.revision;
      const [nextRows, failures, successes] = await Promise.all([
        collection.where(Object.assign({}, filter, { status: "pending", dueAt: db.command.gt(new Date()) })).orderBy("dueAt", "asc").limit(1).get(),
        collection.where(Object.assign({}, filter, { status: "failed" })).orderBy("handledAt", "desc").limit(1).get(),
        collection.where(Object.assign({}, filter, { status: "sent" })).orderBy("handledAt", "desc").limit(1).get(),
      ]);
      const next = (nextRows.data || [])[0];
      const active = control ? !!control.enabled : !!next;
      const lastSentAt = new Date(((successes.data || [])[0] || {}).handledAt || 0).getTime();
      const latestFailure = (failures.data || [])[0];
      const failure = latestFailure && new Date(latestFailure.handledAt || 0).getTime() > lastSentAt ? latestFailure : null;
      let dispatcherAt = 0;
      try { dispatcherAt = new Date((await collection.doc("dispatcher_health").get()).data.lastRunAt).getTime(); } catch (e) { /* 尚未触发 */ }
      return {
        errCode: 0,
        active,
        nextDueAt: active && next ? new Date(next.dueAt).getTime() : 0,
        lastErrorCode: failure ? Number(failure.errorCode) || 0 : 0,
        lastErrorMessage: failure ? text(failure.errorMessage, 100) : "",
        lastErrorAt: failure ? new Date(failure.handledAt).getTime() : 0,
        lastSentAt,
        dispatcherAt,
      };
    } catch (error) {
      return { errCode: 4102, errMsg: "无法读取提醒状态" };
    }
  }
  // 在服务端核实长期权限，防止前端误判后创建无法连续发送的队列。
  try {
    const response = await cloud.callFunction({ name: "reminderDispatch", data: { action: "health" } });
    const service = response.result || {};
    if (service.errCode !== 0) return { errCode: 5200, errMsg: "课前提醒发送服务尚未就绪" };
    if (service.templateId !== TEMPLATE_ID || service.templateType !== 3) {
      return { errCode: 4300, errMsg: "当前微信模板不支持持续提醒" };
    }
  } catch (error) { return { errCode: 5200, errMsg: "无法核实提醒发送服务，请稍后重试" }; }
  const input = Array.isArray(event && event.reminders) ? event.reminders.slice(0, 40) : [];
  const now = Date.now();
  const maxTime = now + 200 * 86400000;
  const revision = text(event && event.revision, 80) || String(now);
  const reminders = input.filter((item) => {
    const dueAt = Number(item.dueAt);
    const classAt = Number(item.classAt);
    return dueAt > now && dueAt <= maxTime && classAt > dueAt && text(item.courseName, 40);
  });
  if (!reminders.length) return { errCode: 4000, errMsg: "没有有效的待提醒课程" };

  try {
    await collection.doc(controlId).set({
      data: { kind: "control", openid: OPENID, enabled: true, revision, updatedAt: db.serverDate() },
    });
    await Promise.all(
      reminders.map((item) => {
        const reminderId = text(item.id, 120);
        const docId = crypto.createHash("sha256").update(`${OPENID}|${reminderId}`).digest("hex");
        return collection.doc(docId).set({
          data: {
            openid: OPENID,
            reminderId,
            courseName: text(item.courseName, 40),
            place: text(item.place, 40) || "教室待定",
            note: text(item.note, 60),
            kind: item.kind === "room_change" ? "room_change" : "class_start",
            classAt: new Date(Number(item.classAt)),
            dueAt: new Date(Number(item.dueAt)),
            status: "pending",
            revision,
            updatedAt: db.serverDate(),
          },
        });
      })
    );
    return { errCode: 0, count: reminders.length };
  } catch (e) {
    return { errCode: 4100, errMsg: "提醒保存失败，请确认已创建 course_reminders 集合" };
  }
};
