const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { createSender } = require("../cloudfunctions/reminderDispatch/wechat");
const templateId = "test-template";
let passed = 0;
async function test(name, run) { await run(); passed++; console.log(`ok - ${name}`); }
function loadFunction(name, sdk, sender) {
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../cloudfunctions", name, "index.js"), "utf8"), {
    module, exports: module.exports, Date, process: { env: {} },
    require: (id) => id === "wx-server-sdk" ? sdk : id === "./wechat" ? { createSender: () => sender } : require(id),
  });
  return module.exports.main;
}
async function main() {
  await test("缺少密钥时不请求微信、不暴露密钥", async () => {
    const sender = createSender(() => { throw Error("unexpected request"); }, {});
    await assert.rejects(sender.info(), (e) => e.errCode === 5200);
  });
  await test("服务端独立认证、缓存凭证、正确发送字段", async () => {
    const calls = [];
    const sender = createSender(async (url, body) => {
      calls.push({ url, body });
      if (url === "/cgi-bin/stable_token") return { access_token: "test-token", expires_in: 7200 };
      if (url.startsWith("/wxaapi/newtmpl/gettemplate")) return { data: [{ priTmplId: templateId, type: 2 }] };
      return { errcode: 0 };
    }, { WX_APP_SECRET: "test-secret", REMINDER_TEMPLATE_ID: templateId });
    const [a, b] = await Promise.all([sender.info(), sender.info()]);
    assert.strictEqual(a.templateType, 2);
    assert.strictEqual(b.senderReady, true);
    await sender.send("own-user", { thing8: { value: "测试课程" } });
    assert.strictEqual(calls.filter((c) => c.url === "/cgi-bin/stable_token").length, 1);
    assert.strictEqual(calls[0].body.force_refresh, false);
    assert.strictEqual(calls.at(-1).body.template_id, templateId);
    assert.strictEqual(calls.at(-1).body.miniprogram_state, "formal");
    assert.strictEqual(calls.at(-1).body.touser, "own-user");
  });
  await test("失效凭证刷新一次，送达未知网络错误不自动重发", async () => {
    let tokens = 0, sends = 0;
    const sender = createSender(async (url, body) => {
      if (url === "/cgi-bin/stable_token") { tokens++; assert.strictEqual(body.force_refresh, tokens > 1); return { access_token: `token-${tokens}`, expires_in: 7200 }; }
      sends++; return { errcode: sends === 1 ? 40014 : 0 };
    }, { WX_APP_SECRET: "test-secret" });
    await sender.send("own-user", {});
    assert.strictEqual(tokens, 2); assert.strictEqual(sends, 2);
    let requests = 0;
    const uncertain = createSender(async (url) => {
      if (url === "/cgi-bin/stable_token") return { access_token: "test", expires_in: 7200 };
      requests++; throw Object.assign(Error("network unavailable"), { errCode: 5202 });
    }, { WX_APP_SECRET: "test-secret" });
    await assert.rejects(uncertain.send("own-user", {}));
    assert.strictEqual(requests, 1);
  });
  await test("拒绝凭证时不回传微信可能包含敏感内容的原文", async () => {
    const sender = createSender(async () => ({ errcode: 40125, errmsg: "sensitive-test-secret" }), { WX_APP_SECRET: "test-secret" });
    await assert.rejects(sender.info(), (e) => e.errCode === 40125 && !e.message.includes("test-secret"));
  });
  await test("一次性模板不能创建持续提醒队列", async () => {
    let writes = 0;
    const sdk = { init() {}, getWXContext: () => ({ OPENID: "own-user" }),
      database: () => ({ collection: () => ({ doc: () => ({ set: () => { writes++; } }) }) }),
      callFunction: async () => ({ result: { errCode: 0, templateType: 2 } }),
    };
    const main = loadFunction("reminderSave", sdk);
    assert.strictEqual((await main({ reminders: [] })).errCode, 4300);
    assert.strictEqual(writes, 0);
  });
  await test("测试只向可信微信上下文用户发送，不接受指定收件人", async () => {
    let recipient;
    const sender = { info: async () => ({ errCode: 0 }), send: async (id) => { recipient = id; } };
    const sdk = { init() {}, getWXContext: () => ({ OPENID: "own-user" }) };
    const main = loadFunction("reminderDispatch", sdk, sender);
    assert.strictEqual((await main({ action: "test", openid: "other-user" })).errCode, 0);
    assert.strictEqual(recipient, "own-user");
    sdk.getWXContext = () => ({});
    assert.strictEqual((await main({ action: "test" })).errCode, 4010);
  });
  await test("定时任务无小程序上下文也可发送，领取失败不重复发送", async () => {
    let sends = 0, claimed = false;
    const item = { _id: "test-item", openid: "own-user", status: "pending", dueAt: new Date(), classAt: new Date(Date.now() + 60000) };
    const chain = { where(filter) { this.filter = filter; return this; }, limit() { return this; },
      get: async function () { return { data: this.filter._id ? [] : [item] }; },
      update: async () => { const updated = claimed ? 0 : 1; claimed = true; return { stats: { updated } }; },
      doc: () => ({ update: async () => ({}), set: async () => ({}) }),
    };
    const db = { command: { lte: (d) => d }, collection: () => chain, serverDate: () => new Date() };
    const main = loadFunction("reminderDispatch", { init() {}, database: () => db }, { info: async () => ({ errCode: 0 }), send: async () => { sends++; } });
    await main({}); await main({});
    assert.strictEqual(sends, 1);
  });
  await test("配置异常只报告健康错误，不消耗待发队列", async () => {
    let writes = 0;
    const db = { collection: () => ({ doc: () => ({ set: async () => { writes++; } }) }), serverDate: () => new Date() };
    const main = loadFunction("reminderDispatch", { init() {}, database: () => db }, { info: async () => { throw Object.assign(Error("not configured"), { errCode: 5200 }); } });
    assert.strictEqual((await main({})).errCode, 5200);
    assert.strictEqual(writes, 1);
  });
  await test("模板检查失败会清除旧长期状态，真实恢复后不显示当前凭证错误", async () => {
    let page, healthy = false;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../miniprogram/pages/reminder/reminder.js"), "utf8"), {
      Page: (definition) => { page = definition; }, Date,
      getApp: () => ({ cloudReady: true }),
      require: (id) => id === "../../config" ? { SUBSCRIBE_TEMPLATE_ID: templateId } : id === "../../utils/i18n" ? { section: () => ({ checking: "checking", templateUnavailable: "unknown", continuousUnavailable: "once", statusUnavailable: "unavailable" }) } : {},
      wx: { cloud: { callFunction: async ({ name, data }) => ({ result: name === "reminderDispatch"
        ? { errCode: healthy ? 0 : 5100, senderReady: healthy, templateId }
        : data.action === "templateInfo" ? { errCode: healthy ? 0 : 5100, templateType: healthy ? 2 : 3 }
          : { errCode: 0, active: false } }) } },
    });
    page.setData = (patch) => Object.assign(page.data, patch);
    Object.assign(page.data, { configured: true, templateChecked: true, longTerm: true });
    await page.refreshCloudStatus();
    assert.strictEqual(page.data.longTerm, false);
    assert.strictEqual(page.data.templateChecked, false);
    assert.strictEqual(page.data.senderReady, false);
    healthy = true;
    await page.refreshCloudStatus();
    assert.strictEqual(page.data.senderReady, true);
    assert.strictEqual(page.data.serviceError, "");
    assert.strictEqual(page.data.statusLabel, "once");
    assert.strictEqual(page.data.refreshing, false);
  });
  console.log(`${passed} reminder service tests passed`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
