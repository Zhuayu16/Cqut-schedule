const assert = require("node:assert/strict");
const test = require("node:test");
const entry = require("../miniprogram/utils/loginEntry");

test("登录导航落地前后都去重", () => {
  const login = { route: "pages/login/login" };
  const requests = [];
  let stack = [{ route: "pages/index/index" }];
  global.getCurrentPages = () => stack;
  global.wx = { navigateTo: (options) => requests.push(options) };
  try {
    assert.equal(entry.open(), true);
    assert.equal(entry.open(true), false);
    assert.equal(entry.enter(login), true);
    assert.equal(entry.enter({ route: login.route }), false);
    stack.push(login, { route: "pages/legal/legal" });
    assert.equal(entry.open(), false);
    entry.leave(login);
    stack = stack.slice(0, 1);
    assert.equal(requests.length, 1);
    assert.equal(entry.open(true), true);
    requests[1].fail();
    assert.equal(entry.open(true), true);
    requests[2].fail();
  } finally {
    entry.leave(login);
    delete global.getCurrentPages;
    delete global.wx;
  }
});

test("未登录从表单启动；已有凭据时表单不会渲染；手动登录仍显示表单", () => {
  assert.equal(require("../miniprogram/app.json").pages[0], "pages/login/login");
  let definition;
  let credentials;
  let stack = [];
  const routes = [];
  global.Page = (page) => { definition = page; };
  global.getApp = () => ({ cloudReady: true });
  global.getCurrentPages = () => stack;
  global.wx = {
    getStorageSync: (key) => key === "cqut_cred" ? credentials : undefined,
    switchTab: ({ url }) => { routes.push(url); },
    setNavigationBarTitle: () => {},
  };
  require("../miniprogram/pages/login/login");
  const create = () => ({
    ...definition,
    data: { ...definition.data },
    setData(patch) { Object.assign(this.data, patch); },
  });
  const login = create();
  const returning = create();
  const manual = create();
  try {
    stack = [login];
    login.onLoad({});
    assert.equal(login.data.ready, true);
    assert.equal(routes.length, 0);
    login.continueWithoutLogin();
    assert.deepEqual(routes, ["/pages/index/index"]);
    login.onUnload();

    credentials = { yhm: "12345678", password: "test-only" };
    stack = [returning];
    returning.onLoad({});
    assert.equal(returning.data.ready, false);
    assert.equal(routes.length, 2);
    returning.onUnload();

    stack = [{ route: "pages/index/index" }, manual];
    manual.onLoad({});
    assert.equal(manual.data.ready, true);
    assert.equal(routes.length, 2);
  } finally {
    [login, returning, manual].forEach((page) => page.onUnload());
    delete global.Page;
    delete global.wx;
    delete global.getApp;
    delete global.getCurrentPages;
  }
});
