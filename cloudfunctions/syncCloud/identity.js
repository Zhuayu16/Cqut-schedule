/**
 * 从办事大厅的 userInfo 响应中提取课表接口身份。
 * 纯函数模块，不接触密码、Cookie 或 token，便于本地测试。
 */
function normalizeAccountIdentity(content, fallbackOperatorId) {
  const source = content || {};
  const operatorId = String(source.staffCode || source.operatorId || fallbackOperatorId || "").trim();
  const rawType = String(source.userType || "STUDENT").trim().toUpperCase();
  const userType = rawType === "TEACHER" ? "TEACHER" : "STUDENT";
  if (!operatorId) {
    const error = new Error("账号身份信息缺少学号或工号");
    error.errCode = 2004;
    throw error;
  }
  return { operatorId, userType };
}

module.exports = { normalizeAccountIdentity };
