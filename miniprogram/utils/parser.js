/**
 * 课表解析:正方新版 kbList JSON → 归一化课程对象。
 * kbList 字段(来自 xskbcx_cxXsKb 接口):
 *   kcmc 课程名, xm 教师, xqj 星期(1-7), jc 节次("1,2" 或 "0102"),
 *   zcd 周次("1-8周,10-17周" / "1-16周(单)"), cdmc 地点
 * 纯函数,无 wx 依赖,可在 Node 里直接单测。
 */

/**
 * "1-8周,10-17周" / "1-16周(单)" / "1,3,5周" / "1周,3周" → Set(week)
 * 注意:正方会把离散周写成一个「周」字管全列表(如 "1,3,5周"),需分段解析。
 */
function parseZcd(zcd) {
  const weeks = new Set();
  if (!zcd) return weeks;
  const segs = String(zcd).split(/[,，、]/);
  for (const segRaw of segs) {
    const seg = segRaw.trim().replace(/^第/, "");
    if (!seg) continue;
    const range = /^(\d+)\s*[-—~至]\s*(\d+)\s*周?(?:\(\s*(单|双)\s*\))?$/.exec(seg);
    if (range) {
      const a = parseInt(range[1], 10);
      const b = parseInt(range[2], 10);
      const parity = range[3];
      for (let w = a; w <= b; w++) {
        if (parity === "单" && w % 2 === 0) continue;
        if (parity === "双" && w % 2 === 1) continue;
        weeks.add(w);
      }
      continue;
    }
    const list = /^(\d+(?:\s*[-—~至]\s*\d+)*|\d+(?:\s*,\s*\d+)*)\s*周?(?:\(\s*(单|双)\s*\))?$/.exec(
      seg
    );
    if (list) {
      const nums = list[1].split(/[^0-9]+/).filter(Boolean).map(Number);
      const parity = list[2];
      for (const w of nums) {
        if (parity === "单" && w % 2 === 0) continue;
        if (parity === "双" && w % 2 === 1) continue;
        weeks.add(w);
      }
    }
  }
  return weeks;
}

/**
 * jc 节次 → {start, count}。"1,2" → 1/2;"1,2,3" → 1/3;"0102" → 1/2。
 */
function parseJc(jc) {
  const s = String(jc || "").trim();
  if (/^\d{4}$/.test(s)) {
    const start = parseInt(s.slice(0, 2), 10);
    const end = parseInt(s.slice(2), 10);
    return { start, count: Math.max(1, end - start + 1) };
  }
  const nums = s.split(/[^0-9]+/).filter(Boolean).map(Number);
  if (!nums.length) return { start: 1, count: 1 };
  const start = Math.min(...nums);
  return { start, count: Math.max(...nums) - start + 1 };
}

/** kbList → 课程对象数组(含解析后的 weeks)。 */
function normalizeKb(kbList) {
  const out = [];
  for (const it of kbList || []) {
    const { start, count } = parseJc(it.jc);
    const weeks = parseZcd(it.zcd);
    if (!weeks.size || !it.kcmc) continue;
    out.push({
      name: clean(it.kcmc),
      teacher: clean(it.xm),
      place: clean(it.cdmc),
      day: Math.min(7, Math.max(1, parseInt(it.xqj, 10) || 1)),
      start,
      count,
      weeks: [...weeks].sort((a, b) => a - b),
      weeksLabel: String(it.zcd || "").trim(),
    });
  }
  return dedupe(out);
}

function clean(s) {
  return String(s || "").replace(/\s+/g, " ").trim();
}

/** 同名同节次同周的合并(避免教务数据重复)。 */
function dedupe(courses) {
  const seen = new Map();
  for (const c of courses) {
    const key = `${c.name}|${c.day}|${c.start}|${c.count}|${c.weeks.join(",")}|${c.place}`;
    if (!seen.has(key)) {
      seen.set(key, c);
      continue;
    }
    const saved = seen.get(key);
    saved.teacher = mergeLabels(saved.teacher, c.teacher);
    saved.className = mergeLabels(saved.className, c.className);
  }
  return [...seen.values()];
}

function mergeLabels(left, right) {
  const values = `${left || ""}、${right || ""}`.split("、").map(clean).filter(Boolean);
  return [...new Set(values)].join("、");
}

/**
 * 从用户粘贴的长文本(网页源码 / Network 响应)里提取 kbList JSON 数组。
 * 支持三种来源:整个 JSON 响应、页面里 "kbList":[...]、var kbList = [...]
 */
function extractKbList(text) {
  const raw = String(text || "");
  // 1) 直接就是 JSON 响应
  if (raw.trim().startsWith("{")) {
    try {
      const obj = JSON.parse(raw);
      if (obj && Array.isArray(obj.kbList)) return obj.kbList;
    } catch (e) {
      /* 继续尝试其它格式 */
    }
  }
  // 2) 定位 kbList 后做括号配平提取
  const anchor = raw.search(/"kbList"\s*:\s*\[|kbList\s*=\s*\[/);
  if (anchor < 0) {
    throw new Error("没有找到课表数据(kbList)。请确认复制的是「个人课表查询」页面的内容。");
  }
  const start = raw.indexOf("[", raw.indexOf("kbList", anchor));
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) {
        const arr = JSON.parse(raw.slice(start, i + 1));
        if (!Array.isArray(arr) || !arr.length) {
          throw new Error("课表数据为空:请确认页面上有课表,并已切换到目标学期。");
        }
        return arr;
      }
    }
  }
  throw new Error("课表数据不完整,请复制完整的网页内容后重试。");
}

/**
 * 知行理工轻应用(app-yh)课表对象 → 归一化课程 + 学期元数据。
 * 信封: {code, content:{maxWeek, currentWeek, startDay, endDay, list:[{
 *   courseName, week:"2,3,4", teacherName, classroomName, weekDay, startTime, endTime}]}}
 * 注意:content.startDay/endDay 是「复制时页面所选周」的周一/周日,不是学期第一周。
 */
function parseWeekList(s) {
  return String(s || "")
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number);
}

function normalizeLightApp(content) {
  const list = Array.isArray(content && content.list) ? content.list : [];
  const courses = [];
  for (const it of list) {
    const weeks = parseWeekList(it.week);
    if (!weeks.length || !it.courseName) continue;
    const start = parseInt(it.startTime, 10) || 1;
    const end = parseInt(it.endTime, 10) || start;
    courses.push({
      name: clean(it.courseName),
      teacher: clean(it.teacherName),
      place: clean(it.classroomName),
      day: Math.min(7, Math.max(1, parseInt(it.weekDay, 10) || 1)),
      start,
      count: Math.max(1, end - start + 1),
      weeks: weeks.sort((a, b) => a - b),
      weeksLabel: clean(it.week),
      className: clean(it.className),
    });
  }
  const meta = {
    source: "lightapp",
    maxWeek: content && content.maxWeek ? parseInt(content.maxWeek, 10) || null : null,
    currentWeek:
      content && content.currentWeek ? parseInt(content.currentWeek, 10) || null : null,
    weekStartISO: content && content.startDay ? content.startDay : null,
  };
  return { courses: dedupe(courses), meta };
}

/** 从文本中提取第一个括号配平的 JSON 对象。 */
function _balancedObject(raw, start) {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return raw.slice(start, i + 1);
    }
  }
  throw new Error("课表数据不完整,请复制完整的网页内容后重试。");
}

/**
 * 粘贴导入统一入口:自动识别两种格式 ——
 *   ① 知行理工轻应用(content.list)—— CQUT 学生实际使用的格式
 *   ② 正方新版 kbList(管理员通道/其他学校)
 * @returns {{courses: Array, meta: object}}
 */
function importFromText(text) {
  const raw = String(text || "");
  let obj = null;
  if (raw.trim().startsWith("{")) {
    try {
      obj = JSON.parse(raw);
    } catch (e) {
      /* fallthrough */
    }
  }
  if (!obj) {
    const start = raw.indexOf("{");
    if (start >= 0) {
      try {
        obj = JSON.parse(_balancedObject(raw, start));
      } catch (e) {
        /* fallthrough */
      }
    }
  }
  if (obj && obj.content && Array.isArray(obj.content.list)) {
    const { courses, meta } = normalizeLightApp(obj.content);
    if (!courses.length) {
      throw new Error("课表数据为空:请确认网页上显示了课表,并已选择学期。");
    }
    return { courses, meta };
  }
  const kbList = extractKbList(raw);
  return { courses: normalizeKb(kbList), meta: { source: "zfsoft" } };
}

module.exports = {
  parseZcd,
  parseJc,
  normalizeKb,
  extractKbList,
  parseWeekList,
  normalizeLightApp,
  importFromText,
  dedupe,
};
