// 模拟器全流程验证（可重复运行，自动补灌样本）。
// 前置：cli auto --project <项目> --auto-port 9421
// 运行：node verify.js [ws端口] [输出目录]
const automator = require("miniprogram-automator");
const fs = require("fs");
const path = require("path");

const port = Number(process.argv[2] || 9421);
const outDir = process.argv[3] || path.join(__dirname, "shots");
fs.mkdirSync(outDir, { recursive: true });
const shot = (name) => path.join(outDir, name + ".png");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sample = JSON.parse(fs.readFileSync(path.join(__dirname, "tmp", "courses.json"), "utf8"));
const log = (msg) => console.log(msg);

async function ensureSample(mp) {
  const has = await mp.evaluate(() => (wx.getStorageSync("cqut_courses") || []).length);
  if (has > 0) {
    // 存储里已有课表：可能是用户真实同步的数据，绝不覆盖。
    const isSample = await mp.evaluate(() => (wx.getStorageSync("cqut_courses") || []).every(c => /^示例课程/.test(c.name || "")));
    if (!isSample) throw new Error(`检测到非示例课表（${has} 门），为避免覆盖真实数据，脚本终止。需要跑验证请先在设置里重置小程序。`);
    return false;
  }
  await mp.evaluate((payload) => {
    wx.setStorageSync("cqut_courses", payload.courses);
    wx.setStorageSync("cqut_courseTerm", payload.termLabel);
    const settings = wx.getStorageSync("cqut_settings") || {};
    settings.termStart = payload.termStart;
    settings.term = { label: payload.termLabel };
    settings.weekTotal = payload.weekTotal;
    settings.language = "zh";
    wx.setStorageSync("cqut_settings", settings);
    return true;
  }, { courses: sample.courses, termStart: "2026-08-31", termLabel: "2026-2027-1", weekTotal: 21 });
  return true;
}

// automator 的 callMethod 会丢失 this，关闭弹层改为页面上下文内调用
const closeSheet = (mp) => mp.evaluate(() => { const p = getCurrentPages().slice(-1)[0]; if (p.closeXiaoli) p.closeXiaoli(); });

async function waitReady(mp, key) {
  let page = await mp.currentPage();
  for (let i = 0; i < 12; i++) {
    const data = await page.data();
    if (data[key] !== undefined) return page;
    await sleep(500);
    page = await mp.currentPage();
  }
  return page;
}

async function main() {
  const mp = await automator.connect({ wsEndpoint: "ws://localhost:" + port });
  try {
    await mp.reLaunch("/pages/index/index");
    await sleep(1500);
    log("补灌样本: " + (await ensureSample(mp)));
    await mp.evaluate(() => { wx.removeStorageSync("cqut_aiChat"); });
    await mp.reLaunch("/pages/index/index");
    await sleep(2500);
    let page = await waitReady(mp, "hasData");
    log("课表页 hasData=" + (await page.data()).hasData);

    // A. 形象位置与遮挡范围
    const peek = await page.$(".xiaoli-peek");
    if (!peek) throw new Error("形象未渲染");
    const info = await mp.systemInfo();
    const ps = await peek.size();
    const po = await peek.offset();
    const overflow = po.left + ps.width - info.windowWidth;
    log(`[A] 形象 ${ps.width.toFixed(0)}x${ps.height.toFixed(0)} @left=${po.left.toFixed(0)} top=${po.top.toFixed(0)} | 屏 ${info.windowWidth}x${info.windowHeight} | 右缘溢出 ${overflow.toFixed(1)}px，可见宽 ${(ps.width - overflow).toFixed(0)}px`);
    await mp.screenshot({ path: shot("A-index") });

    // B. 点击形象 → 弹层
    await peek.tap();
    await sleep(1800);
    page = await mp.currentPage();
    log("[B] xiaoliOpen=" + (await page.data()).xiaoliOpen);
    const sheet = await page.$(".xiaoli-sheet");
    const so = await sheet.offset();
    const ss = await sheet.size();
    log(`[B] 弹层 top=${so.top.toFixed(0)} 高=${ss.height.toFixed(0)} 占屏高 ${(ss.height / info.windowHeight * 100).toFixed(0)}%`);
    const comp = await page.$("#xiaoli-chat");
    log("[B] 弹层内聊天组件: " + Boolean(comp) + "，空态示例数: " + (comp ? (await comp.$$(".xc-chip")).length : "-"));
    const peekHidden = await page.$(".xiaoli-peek");
    log("[B] 弹层打开时形象隐藏: " + !peekHidden);
    await mp.screenshot({ path: shot("B-sheet-empty") });

    // C. 弹层内发问（真实云 AI）
    if (comp) {
      const input = await comp.$(".xc-input");
      await input.input("下节课在哪");
      await sleep(300);
      const sendBtn = await comp.$(".xc-send");
      log("[C] 输入后发送按钮 disabled=" + (await sendBtn.property("disabled")));
      await sendBtn.tap();
      await sleep(1200);
      await mp.screenshot({ path: shot("C1-sheet-thinking") });
      log("[C] 思考中气泡: " + (await comp.$$(".xc-typing")).length);
      for (let i = 0; i < 20; i++) { await sleep(1000); if (!(await comp.$(".xc-typing")).length) break; }
      await sleep(600);
      await mp.screenshot({ path: shot("C2-sheet-answer") });
      const bubbles = await comp.$$(".xc-bubble");
      log("[C] 气泡数: " + bubbles.length);
      for (const b of bubbles) log("     · " + (await b.text()).replace(/\n/g, " ").slice(0, 110));
      const notes = await comp.$$(".xc-note");
      log("[C] AI 标识条数: " + notes.length + (notes.length ? " 文本: " + (await notes[0].text()) : ""));
      // 列表顶部是否被裁（之前发现 scroll-into-view 滚过头）
      const list = await comp.$(".xc-list");
      const lst = await list.scrollTop();
      log("[C] 列表 scrollTop=" + JSON.stringify(lst));
    }

    // D. 关闭弹层
    await closeSheet(mp);
    await sleep(700);
    page = await mp.currentPage();
    log("[D] 关闭后 xiaoliOpen=" + (await page.data()).xiaoliOpen + " 形象恢复=" + Boolean(await page.$(".xiaoli-peek")));

    // E. 小理页：会话共用 + 导航
    page = await mp.switchTab("/pages/xiaoli/xiaoli");
    await sleep(1800);
    page = await mp.currentPage();
    const comp2 = await page.$("#chat");
    const shared = comp2 ? (await comp2.$$(".xc-bubble")).length : -1;
    log("[E] 小理页气泡数(应为弹层相同): " + shared);
    const navItems = await page.$$(".nav-item");
    const labels = [];
    for (const item of navItems) labels.push((await item.text()).replace(/\s+/g, ""));
    log("[E] 导航项: " + JSON.stringify(labels));
    const lens = await page.$(".nav-lens");
    if (lens) { const o = await lens.offset(); const s = await lens.size(); log(`[E] 透镜 left=${o.left.toFixed(0)} w=${s.width.toFixed(0)}（每项 ${(info.windowWidth / 5).toFixed(0)}px，第 3 项应从 ${((info.windowWidth / 5) * 2).toFixed(0)} 起）`); }
    const body = await page.$(".xl-body");
    if (body) { const o = await body.offset(); const s = await body.size(); log(`[E] 聊天区 bottom=${(o.top + s.height).toFixed(0)}，屏高 ${info.windowHeight}，导航栏顶约 ${(info.windowHeight - 83).toFixed(0)}`); }
    await mp.screenshot({ path: shot("E-xiaoli-shared") });

    // F. 小理页发问（真实云 AI）
    if (comp2) {
      const input2 = await comp2.$(".xc-input");
      await input2.input("这周哪天下午有空");
      await sleep(300);
      const send2 = await comp2.$(".xc-send");
      await send2.tap();
      for (let i = 0; i < 20; i++) { await sleep(1000); if (!(await comp2.$(".xc-typing")).length) break; }
      await sleep(600);
      await mp.screenshot({ path: shot("F-xiaoli-answer") });
      const all = await comp2.$$(".xc-bubble");
      log("[F] 小理页最新回答: " + (await all[all.length - 1].text()).replace(/\n/g, " ").slice(0, 140));
    }

    // G. 英文
    await mp.evaluate(() => { const s = wx.getStorageSync("cqut_settings") || {}; s.language = "en"; wx.setStorageSync("cqut_settings", s); });
    await mp.reLaunch("/pages/xiaoli/xiaoli");
    await sleep(2000);
    page = await mp.currentPage();
    await mp.screenshot({ path: shot("G-xiaoli-en") });
    const navEn = await page.$$(".nav-item");
    const labelsEn = [];
    for (const item of navEn) labelsEn.push((await item.text()).replace(/\s+/g, ""));
    log("[G] 英文导航: " + JSON.stringify(labelsEn));
    await mp.switchTab("/pages/index/index");
    await sleep(1800);
    await mp.screenshot({ path: shot("G-index-en") });
    await mp.evaluate(() => { const s = wx.getStorageSync("cqut_settings") || {}; s.language = "zh"; wx.setStorageSync("cqut_settings", s); });

    // H. 清空对话
    page = await mp.switchTab("/pages/xiaoli/xiaoli");
    await sleep(1200);
    const before = await mp.evaluate(() => (wx.getStorageSync("cqut_aiChat") || []).length);
    await mp.evaluate(() => { const p = getCurrentPages().slice(-1)[0]; const c = p.selectComponent("#chat"); c && (require("utils/aiChat.js").clear()); });
    await sleep(600);
    const after = await mp.evaluate(() => (wx.getStorageSync("cqut_aiChat") || []).length);
    log(`[H] 清空对话: 存储 ${before} → ${after}`);
  } finally {
    await mp.disconnect();
  }
}

main().catch((error) => { console.error("FAILED:", error && error.stack); process.exit(1); });
