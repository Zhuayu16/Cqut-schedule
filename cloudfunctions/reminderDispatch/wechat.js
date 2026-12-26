const https = require("https");

const APP_ID = "wx734b6a8ac0e49a24";
const TEMPLATE_ID = "USO3gMydjSTJWkumZpw-0Bzh_OHpJ9Yq-wDeoiWGD48";

function failure(code, message) {
  return Object.assign(new Error(message), { errCode: code });
}

// 定时触发没有小程序云调用上下文，使用服务端凭证，密钥仅留在云函数环境变量。
function request(path, body) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const req = https.request({
      hostname: "api.weixin.qq.com", path, method: data ? "POST" : "GET",
      headers: data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {},
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("error", () => reject(failure(5202, "微信接口响应中断，请检查发送状态")));
      res.on("end", () => {
        if (res.statusCode !== 200) return reject(failure(5202, "微信接口暂不可用"));
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
        catch (e) { reject(failure(5202, "微信接口响应异常")); }
      });
    });
    req.setTimeout(8000, () => req.destroy());
    // 不输出带 access_token 的 URL 或原始网络错误。
    req.on("error", () => reject(failure(5202, "微信接口连接失败，请检查发送状态")));
    if (data) req.write(data);
    req.end();
  });
}

function createSender(transport = request, env = process.env, now = Date.now) {
  let cached = null;
  let loading = null;
  const appid = APP_ID;
  const templateId = env.REMINDER_TEMPLATE_ID || TEMPLATE_ID;
  async function token(force = false) {
    if (!env.WX_APP_SECRET) throw failure(5200, "课前提醒发送服务尚未配置，请联系开发者");
    if (!force && cached && cached.until > now()) return cached.value;
    if (loading) return loading;
    loading = (async () => {
      const result = await transport("/cgi-bin/stable_token", {
        grant_type: "client_credential", appid, secret: env.WX_APP_SECRET, force_refresh: force,
      });
      if (!result.access_token) throw failure(Number(result.errcode) || 5201, "微信发送凭证获取失败，请联系开发者核对配置");
      cached = { value: result.access_token, until: now() + Math.max(0, Number(result.expires_in) - 120) * 1000 };
      return cached.value;
    })();
    try { return await loading; } finally { loading = null; }
  }
  async function api(path, body) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const credential = await token(attempt > 0);
      const result = await transport(`${path}?access_token=${encodeURIComponent(credential)}`, body);
      const code = Number(result.errcode) || 0;
      // 只对明确拒绝的失效凭证重试，不重试送达结果未知的网络异常。
      if (attempt === 0 && [40001, 40014, 42001].includes(code)) { cached = null; continue; }
      if (code) throw failure(code, `微信接口拒绝请求（${code}）`);
      return result;
    }
  }
  return {
    templateId,
    async info() {
      const result = await api("/wxaapi/newtmpl/gettemplate");
      const templates = Array.isArray(result.data) ? result.data : [];
      const template = templates.find((item) => item.priTmplId === templateId);
      if (!template) throw failure(40037, "课前提醒模板不存在，请联系开发者");
      return { errCode: 0, senderReady: true, templateType: Number(template.type), templateId,
        content: String(template.content || ""),
        longTermTemplates: templates.filter((item) => Number(item.type) === 3).map((item) => ({ title: item.title, templateId: item.priTmplId, content: item.content })) };
    },
    send(openid, data) {
      return api("/cgi-bin/message/subscribe/send", {
        touser: openid, template_id: templateId, page: "pages/index/index",
        miniprogram_state: env.REMINDER_MINIPROGRAM_STATE || "formal", lang: "zh_CN", data,
      });
    },
  };
}

module.exports = { createSender };
