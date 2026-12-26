/**
 * 小理对话仓库：课表弹层与「小理」标签页共用同一份会话。
 * 消息持久化在本机(重置小程序时清除)，发送串行，清空后作废在途回复。
 */

const store = require("./store");
const aiqa = require("./aiqa");

const MAX_MESSAGES = 200;
const SEND_TIMEOUT_MS = 30000;

let messages = [];
let pending = false;
let seq = 0;
let initialized = false;
const listeners = new Set();

function ensureLoaded() {
  if (initialized) return;
  initialized = true;
  const saved = store.getAiChat();
  messages = Array.isArray(saved) ? saved.filter(item => item && item.id && item.text) : [];
}

function persist() {
  store.setAiChat(messages);
}

function getState() {
  ensureLoaded();
  return { messages, pending };
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  const snapshot = getState();
  listeners.forEach(fn => {
    try { fn(snapshot); } catch (e) { /* 单个订阅者异常不影响其它 */ }
  });
}

function nextId() {
  return "m" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36);
}

function append(patch) {
  messages = messages.concat([{ id: nextId(), time: Date.now(), ...patch }]);
  if (messages.length > MAX_MESSAGES) messages = messages.slice(-MAX_MESSAGES);
  persist();
  emit();
}

function clear() {
  seq++; // 作废在途请求，回复不再写入新对话
  messages = [];
  pending = false;
  persist();
  emit();
}

function withTimeout(call, timeoutMs) {
  let timer = null;
  const wrapped = Promise.race([
    Promise.resolve(call),
    new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        const error = new Error("timeout");
        error.errCode = "timeout";
        reject(error);
      }, timeoutMs);
    }),
  ]);
  return wrapped.finally(() => { if (timer) clearTimeout(timer); });
}

/**
 * 发送一条问题。opts:
 *   send       传输函数(默认云开发 AI)，Node 测试注入
 *   fetchExams 考试数据注入，透传给 aiqa.buildContext
 *   fetchSection 成绩/二课等记录的注入，透传给 aiqa.buildContext
 *   now        固定时间(测试)
 *   timeoutMs  回答超时(测试)
 */
async function send(question, opts = {}) {
  ensureLoaded();
  const text = String(question || "").trim();
  if (!text || pending) return { ok: false };
  const mySeq = ++seq;
  const history = messages;
  append({ role: "user", text });

  if (aiqa.isRoomQuestion(text)) {
    append({ role: "xiaoli", text: aiqa.say("rooms"), action: "rooms" });
    return { ok: true, kind: "rooms" };
  }

  pending = true;
  emit();
  try {
    const now = opts.now ? new Date(opts.now) : new Date();
    const built = await aiqa.buildContext(text, now, opts);
    if (seq !== mySeq) return { ok: false, reason: "cleared" };

    // 涉及校园记录却一条记录都没有：说明原因并给出入口，不调模型。
    // 完全不涉及校园记录的是普通聊天，跳过这里直接进模型。
    if (built.campusIntent) {
      const topics = aiqa.pickTopics(text);
      const extraNames = ["grades", "second", "events", "eval"].filter(name => topics[name]);
      if (built.needSignin.length && !built.context.classes && !(built.context.exams && built.context.exams.length)) {
        append({ role: "xiaoli", text: aiqa.say("needSignin"), action: "signin" });
        return { ok: true, kind: "empty" };
      }
      if (built.unavailable.length && !built.context.classes && !(built.context.exams && built.context.exams.length) &&
          extraNames.every(name => built.unavailable.includes(name))) {
        append({ role: "xiaoli", text: aiqa.say("fetchFailed", { names: aiqa.topicNames(built.unavailable) }), action: built.unavailable[0] === "second" ? "second" : "work:academic" });
        return { ok: true, kind: "empty" };
      }
      if (built.empty) {
        append({
          role: "xiaoli",
          text: built.examOnly
            ? (built.incomplete ? aiqa.say("noExamRecords") : aiqa.say("noExams"))
            : aiqa.say("noCourses"),
          action: built.examOnly && built.incomplete ? "work:agenda" : null,
        });
        return { ok: true, kind: "empty" };
      }
    }

    const sendFn = opts.send || aiqa.askModel;
    const result = await withTimeout(sendFn(aiqa.buildMessages(text, built.context, history)), opts.timeoutMs || SEND_TIMEOUT_MS);
    if (seq !== mySeq) return { ok: false, reason: "cleared" };
    // 有记录没取到时，把入口一并挂在回答下面；普通聊天不带这些
    const missed = built.campusIntent ? built.needSignin.concat(built.unavailable) : [];
    const action = missed.length
      ? (built.needSignin.length ? "signin" : (missed.includes("second") && !missed.includes("grades") ? "second" : "work:academic"))
      : (built.incomplete ? "work:agenda" : null);
    append({ role: "xiaoli", text: result.answer, note: result.note || aiqa.AI_LABEL, incomplete: built.incomplete, action, missed: missed.length ? aiqa.topicNames(missed) : null });
    return { ok: true, kind: "answer" };
  } catch (error) {
    if (seq !== mySeq) return { ok: false, reason: "cleared" };
    append({ role: "xiaoli", text: aiqa.errorText(error) });
    return { ok: false, kind: "error" };
  } finally {
    if (pending) {
      pending = false;
      emit();
    }
  }
}

module.exports = { getState, subscribe, send, clear, MAX_MESSAGES };
