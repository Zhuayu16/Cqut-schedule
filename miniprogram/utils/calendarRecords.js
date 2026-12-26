const { eventKey } = require("./calendar");
const KEY = "cqut_calendarExports";
const running = new Set();
function read() {
  const value = wx.getStorageSync(KEY);
  return Array.isArray(value) ? value : [];
}
function write(records) { wx.setStorageSync(KEY, records); }
function status(event) { return read().find((r) => r.key === eventKey(event)); }
function forget(keys) { const set = new Set(keys); write(read().filter((r) => !set.has(r.key))); }
function stale(events, termLabel, now = Date.now()) {
  const valid = new Set(events.map(eventKey));
  return read().filter((r) => r.termLabel === termLabel && r.event.startTime * 1000 > now && !valid.has(r.key));
}
async function add(event, termLabel) {
  if (typeof wx.addPhoneCalendar !== "function") throw Error("unsupported");
  const key = eventKey(event);
  if (status(event) || running.has(key)) return { skipped: true };
  running.add(key);
  let accepted = false;
  try {
    // 写入前先记录：进程中断时结果未知，不盲目再次添加。
    write(read().concat({ key, event, termLabel, status: "pending", at: Date.now() }));
    await new Promise((resolve, reject) => wx.addPhoneCalendar(Object.assign({}, event, { success: resolve, fail: reject })));
    accepted = true;
    write(read().map((r) => r.key === key ? Object.assign({}, r, { status: "added" }) : r));
    return { added: true };
  } catch (error) {
    // 接口失败才移除记录；落库失败但已添加的情况保留 pending 以阻止重复。
    if (!accepted) {
      try { forget([key]); } catch (e) { /* 保留未知状态记录 */ }
    }
    throw error;
  } finally { running.delete(key); }
}
module.exports = { read, status, stale, add, forget };
