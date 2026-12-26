// 认证：7F6EE647（状态机）+ 897E9390（登录流程）
// signIn 成功返回 null，失败返回 { field, message } —— 页面据此填字段错

var CONFIG = require('./config.js').CONFIG;
var CE = require('./contract.js');
var api = require('./api.js');
var store = require('./store.js');
var account = require('./account.js');
var time = require('./time.js');

var AUTH_MAX_FAILS = 5;
var AUTH_LOCK_MS = 60000;
var AUTH_INITIAL = { tag: 'anonymous', fails: 0, lockedUntil: 0 };

var AUTH_KEY = CONFIG.DEMO ? 'auth-demo' : 'auth-remote:' + CONFIG.API_BASE_URL;

var state = AUTH_INITIAL;
var listeners = [];

function snapshot() {
  return state;
}

function subscribe(fn) {
  listeners.push(fn);
  return function () {
    listeners = listeners.filter(function (f) {
      return f !== fn;
    });
  };
}

function emit() {
  listeners.slice().forEach(function (fn) {
    try {
      fn(state);
    } catch (e) {}
  });
}

// 纯函数状态机：任何 UI 变化都应由 event 驱动，禁止直接改 state
function authStep(prev, event) {
  var e = event || {};
  switch (e.type) {
    case 'SUBMIT':
      if (prev.tag !== 'anonymous' || !e.formValid || e.now < prev.lockedUntil) return prev;
      return { tag: 'signing-in', fails: prev.fails, lockedUntil: prev.lockedUntil };
    case 'SIGNIN_OK':
      if (prev.tag !== 'signing-in' || !e.session || !(e.session.expiresAt > e.now)) return prev;
      return { tag: 'signed-in', session: e.session, pledge: false, banned: false };
    case 'SIGNIN_FAIL': {
      if (prev.tag !== 'signing-in') return prev;
      var fails = prev.fails + 1;
      if (fails >= AUTH_MAX_FAILS) return { tag: 'anonymous', fails: 0, lockedUntil: e.now + AUTH_LOCK_MS };
      return { tag: 'anonymous', fails: fails, lockedUntil: prev.lockedUntil };
    }
    case 'IDENTITY_UPDATED':
      if (prev.tag !== 'signed-in' || prev.session.token !== e.token) return prev;
      return Object.assign({}, prev, {
        session: Object.assign({}, prev.session, {
          identity: e.identity,
          nickname: (e.identity && e.identity.realName) || prev.session.nickname,
          campus: e.campus || prev.session.campus
        })
      });
    case 'ACCEPT_PLEDGE':
      return prev.tag === 'signed-in' ? Object.assign({}, prev, { pledge: true }) : prev;
    case 'BANNED':
      return prev.tag === 'signed-in' ? Object.assign({}, prev, { banned: true }) : prev;
    case 'LOGOUT':
      return AUTH_INITIAL;
    case 'TICK':
      if (prev.tag === 'signed-in' && e.now >= prev.session.expiresAt) return AUTH_INITIAL;
      return prev;
    default:
      return prev;
  }
}

// 派生门禁状态：locked / need-login / signing-in / banned / need-pledge / open
function chatGate(s, nowMs) {
  if (s.tag === 'anonymous') return nowMs < s.lockedUntil ? 'locked' : 'need-login';
  if (s.tag === 'signing-in') return 'signing-in';
  if (s.tag === 'signed-in') {
    if (nowMs >= s.session.expiresAt) return 'need-login';
    if (s.banned) return 'banned';
    return s.pledge ? 'open' : 'need-pledge';
  }
  return 'need-login';
}

function validateStudentId(value, rule) {
  var r = rule || CONFIG.STUDENT_ID_RULE;
  var t = String(value || '').trim();
  if (!t) return CE.err('请输入学号');
  if (!/^\d+$/.test(t)) return CE.err('学号只能包含数字');
  if (t.length < r.minLen || t.length > r.maxLen) return CE.err('学号应为 ' + r.minLen + '–' + r.maxLen + ' 位数字');
  return CE.ok(t);
}

function validatePassword(value) {
  var n = Array.from(String(value || '')).length;
  if (n === 0) return CE.err('请输入密码');
  if (n < 6) return CE.err('密码至少 6 位');
  if (n > 64) return CE.err('密码不能超过 64 位');
  return CE.ok(true);
}

function maskId(id) {
  var s = String(id || '');
  if (s.length <= 6) return s.replace(/./g, '*');
  return s.slice(0, 4) + new Array(Math.max(0, s.length - 7) + 1).join('*') + s.slice(-3);
}

function dispatch(event) {
  var prev = state;
  state = authStep(state, event);
  if (state !== prev) {
    if (state.tag === 'signed-in') {
      store.sealedSave(AUTH_KEY, { session: state.session, pledge: state.pledge, banned: state.banned }, time.now());
    }
    if (state.tag === 'anonymous') {
      api.setApiToken(null);
      store.sealedRemove(AUTH_KEY);
    }
    emit();
  }
  return state;
}

function decodeSessionBlob(raw) {
  if (!raw || typeof raw !== 'object') return null;
  var s = raw.session;
  if (!s || typeof s.token !== 'string' || !s.token) return null;
  if (!CE.isFiniteNumber(s.expiresAt)) return null;
  if (typeof s.maskedId !== 'string' || typeof s.nickname !== 'string') return null;
  if (String(JSON.stringify(raw)).toLowerCase().indexOf('password') >= 0) return null;
  return { session: s, pledge: raw.pledge === true, banned: raw.banned === true };
}

// 冷启动恢复：先复活 token，再复活响应密钥；过期就当作未登录
function restore() {
  if (state.tag === 'signing-in' || isSignedIn()) return state;
  if (state.tag === 'signed-in') {
    api.setApiToken(null);
    dispatch({ type: 'TICK', now: time.now() });
  }
  var rec = store.sealedLoad(AUTH_KEY, function (raw) {
    var r = decodeSessionBlob(raw);
    return r ? CE.ok(r) : CE.err('bad auth');
  });
  if (!rec) return state;
  var blob = rec.data;
  if (!(blob.session.expiresAt > time.now())) {
    store.sealedRemove(AUTH_KEY);
    return state;
  }
  api.setApiToken(blob.session.token);
  api.restoreResponseKey(blob.session.token);
  state = {
    tag: 'signed-in',
    session: blob.session,
    pledge: blob.pledge === true,
    banned: blob.banned === true
  };
  emit();
  return state;
}

function session() {
  return state.tag === 'signed-in' ? state.session : null;
}

function isSignedIn() {
  return state.tag === 'signed-in' && state.session.expiresAt > time.now();
}

/**
 * 登录：整条链路见文档 §7.3
 * @returns {Promise<null|{field,message}>}
 */
function signIn(studentId, password, onStage) {
  var idCheck = validateStudentId(studentId);
  if (!idCheck.ok) return Promise.resolve({ field: 'id', message: idCheck.error });
  var pwdCheck = validatePassword(password);
  if (!pwdCheck.ok) return Promise.resolve({ field: 'password', message: pwdCheck.error });

  var nowMs = time.now();
  if (state.tag === 'signed-in' && !isSignedIn()) {
    api.setApiToken(null);
    dispatch({ type: 'TICK', now: nowMs });
  }
  if (state.tag !== 'anonymous') {
    return Promise.resolve({ field: 'form', message: '当前已有登录会话或登录正在进行' });
  }
  var gate = chatGate(state, nowMs);
  if (gate === 'locked') {
    var left = Math.ceil((state.lockedUntil - nowMs) / 1000);
    return Promise.resolve({ field: 'form', message: '尝试次数过多，请 ' + left + ' 秒后再试' });
  }

  dispatch({ type: 'SUBMIT', formValid: true, now: nowMs });
  var attempt = state;
  if (typeof onStage === 'function') onStage('验证学号与密码');

  return api
    .sealedRequest('/auth/login', { studentId: idCheck.value, password: password }, true, 45000)
    .then(function (data) {
      if (state !== attempt) return { field: 'form', message: '登录已取消' };
      var sessionData = data && data.session ? data.session : data;
      var token = sessionData && sessionData.token;
      var expiresAt = sessionData && sessionData.expiresAt;
      if (!token || !CE.isFiniteNumber(expiresAt) || expiresAt <= time.now()) {
        throw api.ApiError('invalid-response', '登录响应缺少会话信息');
      }
      if (typeof onStage === 'function') onStage('获取校园会话');
      // 清掉旧账号的校园卡凭证
      store.sealedRemove('ecard');
      api.setApiToken(token);
      var responseKey = (data && data.responseKey) || (sessionData && sessionData.responseKey);
      if (responseKey) api.adoptResponseKey(token, responseKey);

      var sess = {
        token: token,
        expiresAt: expiresAt,
        maskedId: maskId(idCheck.value),
        nickname: (data && (data.nickname || (data.profile && data.profile.name))) || idCheck.value,
        profile: (data && data.profile) || null,
        campus: (data && data.campus) || null,
        identity: (data && data.identity) || null
      };
      account.markSignedIn(idCheck.value, false);
      account.saveAccountCard({
        nickname: sess.nickname,
        maskedId: sess.maskedId,
        line: (sess.profile && sess.profile.college ? sess.profile.college + ' · ' + (sess.profile.grade || '') : '已完成账号认证'),
        campus: sess.campus,
        identity: sess.identity
      });
      dispatch({ type: 'SIGNIN_OK', now: time.now(), session: sess });
      hold(password, idCheck.value);
      return null;
    })
    .catch(function (err) {
      if (state !== attempt) return { field: 'form', message: '登录已取消' };
      dispatch({ type: 'SIGNIN_FAIL', now: time.now() });
      // 登录失败用登录专属文案：rejected → 账号或密码错误（不再显示通用提示）
      var errMod = require('./error.js');
      var msg = errMod.authMessage(err) || errMod.errorText(err, '登录失败，请稍后重试');
      if (err && err.code === 'unsupported') {
        // 带上随机源自检，避免只看到一句无从下手的提示
        var diag = require('./crypto.js').diagnose();
        msg +=
          '\n自检：随机源=' +
          (diag.hasWxRandom ? (diag.weak ? '降级' : '正常') : '缺失') +
          '，池=' + diag.pool +
          '，公钥=' + diag.serverKeyLen + 'B';
      }
      return { field: 'form', message: msg };
    });
}

// 刷新学籍信息（身份/昵称/校区），双条件校验后才落地
function refreshIdentity(force) {
  if (!isSignedIn()) return Promise.resolve(null);
  var epoch = api.apiIdentity();
  var token = state.session.token;
  return api
    .requestOperation('/auth/profile', force ? 'POST' : 'GET', { data: { refresh: !!force }, budgetMs: 30000 })
    .then(function (res) {
      if (epoch !== api.apiIdentity() || state.tag !== 'signed-in' || state.session.token !== token) return null;
      var data = (res && res.data) || {};
      var identity = data.identity || data;
      dispatch({ type: 'IDENTITY_UPDATED', token: token, identity: identity, campus: data.campus });
      return identity;
    })
    .catch(function () {
      return null;
    });
}

function logout(clearAccount) {
  var token = api.currentToken();
  var done = function () {
    var current = api.currentToken();
    if (current && current !== token) return;
    clearSession(clearAccount);
  };
  if (!token) {
    done();
    return Promise.resolve();
  }
  return api
    .request('/auth/logout', 'POST', {})
    .catch(function () {})
    .then(done);
}

function clearSession(clearAccount) {
  api.setApiToken(null);
  dispatch({ type: 'LOGOUT' });
  store.sealedRemove(AUTH_KEY);
  store.sealedRemove('service-credential:' + CONFIG.API_BASE_URL);
  store.sealedRemove('ecard');
  if (clearAccount !== false) {
    forgetHeld();
    account.markSignedOut();
  }
}

// 401 只清本地过期会话。再次发送登出请求可能继续收到 401。
api.onApiUnauthorized(function () {
  clearSession(false);
});


// ---------------------------------------------------------------- 静默重登（内存保留凭据 30 分钟）
// 校园卡/敏感接口偶尔要求「重新登录」时，用它后台重登一次再重试，避免打断用户。
var held = null; // { id, password, until }

function hold(password, id) {
  if (typeof password !== 'string' || password.length < 6) return;
  held = { id: String(id || ''), password: password, until: Date.now() + 30 * 60 * 1000 };
}

function forgetHeld() {
  held = null;
}

function canSilentRelogin() {
  return !!held && Date.now() < held.until && !!held.id;
}

// 把「静默重登」注册给请求层：任何接口 401 都会先自救一次再报错
if (typeof api.setReloginHook === 'function') {
  api.setReloginHook(silentRelogin, canSilentRelogin);
}

function silentRelogin() {
  if (!canSilentRelogin()) return Promise.resolve(false);
  var id = held.id;
  var pwd = held.password;
  return logout(false)
    .then(function () {
      return signIn(id, pwd);
    })
    .then(function (failure) {
      return !failure && isSignedIn();
    })
    .catch(function () {
      return false;
    });
}
module.exports = {
  AUTH_MAX_FAILS: AUTH_MAX_FAILS,
  AUTH_LOCK_MS: AUTH_LOCK_MS,
  AUTH_INITIAL: AUTH_INITIAL,
  AUTH_KEY: AUTH_KEY,
  authStep: authStep,
  chatGate: chatGate,
  validateStudentId: validateStudentId,
  validatePassword: validatePassword,
  maskId: maskId,
  dispatch: dispatch,
  snapshot: snapshot,
  subscribe: subscribe,
  restore: restore,
  session: session,
  isSignedIn: isSignedIn,
  signIn: signIn,
  hold: hold,
  forgetHeld: forgetHeld,
  canSilentRelogin: canSilentRelogin,
  silentRelogin: silentRelogin,
  refreshIdentity: refreshIdentity,
  clearSession: clearSession,
  logout: logout
};
