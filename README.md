# 重理工课表项目交接

这是一份重庆理工大学微信小程序的独立源码快照。开发者为周华禹，设置页显示 V2.0.0。版本号来自页面常量，线上发布情况需另查微信公众平台。交接目录可直接导入微信开发者工具。

## 给下一个 AI 的任务说明

> 请先读本文件，再从当前目录的 project.config.json 和 miniprogram/app.json 确认项目入口。以实际代码和用户最新要求为准。用户希望尽量保留现有主题和交互，修改后先自行测试，再说明真实验证结果和剩余问题。先复现再修复，避免用清空本机数据处理同步故障。涉及账号、校园卡或云端服务时，使用模拟数据做回归。任何真实账号操作、云函数部署和正式发布需由项目 owner 授权。当前任务请以用户的新消息为准。

## 快速启动

1. 用微信开发者工具导入包含本文件的目录，确认项目根目录下有 project.config.json。使用原项目有权限的微信开发者账号。项目为原生小程序，前端无需安装 npm 包。
2. 交接副本的调试基础库设为 3.18.0，与原项目本地调试版本一致。混元 hy3 需要 3.15.1 或以上。原工作区的公共配置为 3.4.3，原机器通过私有配置覆盖。导入后在「详情 → 本地设置」核对实际生效版本。
3. 点击编译。默认入口是课表页。要查看登录表单，可从课表或设置进入登录页。无账号时可用「粘贴导入」加载 tests/fixtures/yh_course_sample.json，选择第 1 周作为样本的日期锚点。样本含 7 条课程记录，适合验证切周和渲染。
4. 在项目根目录运行以下命令。交接环境使用 Node.js 24.15.0，测试采用本机模拟接口和样本，不需要教务账号。

```powershell
node --test tests/*.test.js
node tests/node.test.js
node tests/first-login.test.js
```

## 目录与配置

| 路径 | 用途 |
| --- | --- |
| [project.config.json](project.config.json) | 微信项目配置，含 AppID、源码和云函数目录 |
| [miniprogram/app.json](miniprogram/app.json) | 30 个页面的注册顺序、五个底部标签、隐私接口声明 |
| [miniprogram/app.js](miniprogram/app.js) | 启动时恢复校园服务会话、初始化云开发，维护 autoSyncDone |
| [miniprogram/config.js](miniprogram/config.js) | 云环境 ID 和课前提醒模板 ID |
| [miniprogram/pages/](miniprogram/pages/) | 页面逻辑、模板、样式和页面配置，文件分别以 .js、.wxml、.wxss、.json 结尾 |
| [miniprogram/utils/](miniprogram/utils/) | 课表、学期、日历、提醒、主题、国际化、本机存储，以及小理的 aiqa.js 与 aiChat.js |
| [miniprogram/components/](miniprogram/components/) | 小理聊天组件 xiaoli-chat，课表弹层与标签页共用 |
| [miniprogram/lib/zxl/](miniprogram/lib/zxl/) | 独立校园服务客户端，含登录、请求、数据解析和本机缓存 |
| [miniprogram/custom-tab-bar/](miniprogram/custom-tab-bar/) | 自定义底部导航 |
| [miniprogram/assets/](miniprogram/assets/) | 校徽、地图、图标、校历、支持二维码和小理形象（assets/xiaoli） |
| [cloudfunctions/](cloudfunctions/) | 微信云函数源码和各函数的包配置 |
| [tests/](tests/) | 8 个自动化测试文件和 3 个脱敏样本 |
| [tools/](tools/) | automation/ 是模拟器自动化脚本；xiaoli-src/ 是小理形象的源图与抠图、出图脚本。都不进小程序包 |

原工作区路径为 `C:\Users\Zhua\.zcode\workspace\default\cqut-schedule`。交接包可移动，下面的路径均相对于本文件。原工作区未检测到 Git 历史，接手后可先建立自己的版本基线。项目接口和页面在持续调整，旧说明与当前行为可能有差异。

## 主要功能入口

| 功能 | 优先阅读 |
| --- | --- |
| 课表、切周、下拉刷新、下一节、变动通知 | [pages/index/index.js](miniprogram/pages/index/index.js) 的 onShow、render、sync |
| 登录、协议勾选、记住密码 | [pages/login/login.js](miniprogram/pages/login/login.js) 的 doSync，另看 [utils/loginEntry.js](miniprogram/utils/loginEntry.js) |
| 课表解析和整学期同步 | [utils/sync.js](miniprogram/utils/sync.js)、[utils/parser.js](miniprogram/utils/parser.js)、[syncCloud](cloudfunctions/syncCloud/index.js) |
| 校历、调休和两校区作息 | [utils/schedule.js](miniprogram/utils/schedule.js) |
| 手动课程、考试、导入、变动 | [custom](miniprogram/pages/custom/)、[import](miniprogram/pages/import/)、[changes](miniprogram/pages/changes/)、[utils/exams.js](miniprogram/utils/exams.js) |
| 工作台、教务成绩、考试与评教 | [work](miniprogram/pages/work/)、[lib/zxl/academic.js](miniprogram/lib/zxl/academic.js) |
| 小理 AI 助手（课表问答） | [pages/xiaoli](miniprogram/pages/xiaoli/) 标签页、课表页右侧形象的弹层（[pages/index](miniprogram/pages/index/) 的 openXiaoli），共用 [components/xiaoli-chat](miniprogram/components/xiaoli-chat/)；逻辑在 [utils/aiqa.js](miniprogram/utils/aiqa.js) 与 [utils/aiChat.js](miniprogram/utils/aiChat.js) |
| 付款、二课、校园服务 | [zxl-pay](miniprogram/pages/zxl-pay/)、[second](miniprogram/pages/second/)、[zxl-services](miniprogram/pages/zxl-services/) |
| 设置、退出、重置、关于、支持二维码 | [me](miniprogram/pages/me/)，文案在 [utils/i18n.js](miniprogram/utils/i18n.js) |
| 主题和交互反馈 | [theme](miniprogram/pages/theme/)、[utils/theme.js](miniprogram/utils/theme.js)、[app.wxss](miniprogram/app.wxss)、[styles](miniprogram/styles/) |
| 校园地图、校车时刻、节假日 | [map](miniprogram/pages/map/)、[times](miniprogram/pages/times/)、[holiday](miniprogram/pages/holiday/) |
| 日历写入、课前提醒、反馈与协议 | [calendar](miniprogram/pages/calendar/)、[reminder](miniprogram/pages/reminder/)、[feedback](miniprogram/pages/feedback/)、[legal](miniprogram/pages/legal/) |

## 登录与整学期课表

当前登录流程有两条独立的服务链路。出现「登录成功但课表为空」时，先检查两条链路各自的结果。

1. 登录页 doSync 先调用 syncFullTimetable。云函数 syncCloud 通过学校统一认证和办事大厅会话访问 selectCourse。请求包含学年、学期、isWeek 为 NO、week 为 1，目标是整学期课程，日期锚点为学期第一周。
2. normalizeLightApp 解析 content.list，整理课程名称、教师、教室、星期、节次和周次数组。成功后更新学期起点、总周数、课程变动和本机缓存。学生和教师身份由云函数识别。
3. 登录页再调用 signInCampus 建立校园服务会话。两边都失败时停留在登录页。任一侧成功即可进入课表。仅校园服务成功时，提示「登录成功，课表同步失败，正在重试」，并将 autoSyncDone 设为 false，让首页尝试同步。
4. 首页 onShow 先渲染缓存，再执行 autoSync。已有同学期成功数据时有 6 小时冷却。下拉刷新直接调用 sync，绕过冷却。设置页 goSync 也调用整学期云同步。
5. 首页云同步失败、返回空数据或云环境未就绪时，fallbackScheduleSync 会尝试校园服务 /schedule。该分支要求校园服务已登录，由 [lib/zxl/bridge.js](miniprogram/lib/zxl/bridge.js) 解析并写入课表，来源标记为 zxl。

**优先排查单周覆盖。** 兜底分支会直接调用 setCourses，并把身份写成 STUDENT。若 /schedule 只返回部分周次，就可能覆盖已有整学期数据。排查时对比两路响应覆盖的周次、学期标签、课程数和 lastSync.via，再决定是否允许写入。避免仅凭课程数量判断完整性。

**本机存储。** [utils/store.js](miniprogram/utils/store.js) 管理 cqut_courses、cqut_courseTerm、cqut_settings、cqut_lastSync、cqut_customCourses、cqut_exams、cqut_cred 和 cqut_aiChat 等键。教务课程只存一份及对应学期标签，切换学期时要核对标签。自定义课程和考试独立保存。退出登录清除登录凭据，重置小程序会清理本地应用数据（含小理对话）。

**显示规则。** render 读取 getDisplayCoursesForTerm 和 getExamsForTerm，按实际日期和教学周筛选。普通课程遵守调休，自定义课和考试按自然日期显示。切周在本地完成。2026 年秋季校历有专门映射，修改时检查 9 月 26 日、27 日和 10 月 10 日的补课。

## 小理 AI 助手

小理是通用 AI 助手：什么问题都能聊，同时能基于本人记录回答课表、考试、成绩、第二课堂、评教和校园动态。旧的 ai-qa 页面和工作页入口已删除。提问时才读取数据并调用微信云开发 AI。使用 wx.cloud.extend.AI.createModel('cloudbase') 和 generateText，模型为 hy3。无需另外部署 AI 云函数。

**入口与会话。** 课表页右侧贴着探头形象（仅在有课表时显示），点击弹出半屏对话面板；底部导航第三项「小理」是完整的对话标签页。两处共用 [utils/aiChat.js](miniprogram/utils/aiChat.js) 里的同一份会话，消息存在本机 cqut_aiChat，上限 200 条，两处都能清空。清空会让在途回复作废，不会混进新对话。界面都在 [components/xiaoli-chat](miniprogram/components/xiaoli-chat/)，它使用 apply-shared 复用 app.wxss 的按钮和按压反馈，主题变量从页面继承。

**上下文与请求。** [utils/aiqa.js](miniprogram/utils/aiqa.js) 从旧页面抽出，不碰 setData 和导航，依赖可注入。

- **通用与校园两条路。** buildContext 返回 campusIntent：问题完全不涉及校园记录时是普通聊天，只带日期，不带任何记录，直接交给模型，也不会触发「请先导入课表」这类提示。campusIntent 按「问的是什么」判断（wantsCourses、wantsExams、pickTopics），不要改成按「取到了什么」判断，否则没有课表时问课会被当成闲聊。混合问题（如「明天有课吗？再讲个笑话」）带记录进模型，由模型两部分都答。
- **主题路由。** pickTopics 按关键词判断问题涉及哪些校园服务记录：成绩、二课、评教、校园动态；课表和考试沿用原有规则。wantsCourses 区分课表词和日期词：「明天有课吗」带课表，「明天天气怎么样」不带。只问成绩或二课时也不带课表。「活动」单独出现有歧义时，二课和校园动态都带上。
- **数据来源。** 全部来自校园服务（[lib/zxl](miniprogram/lib/zxl/)），需要先登录：
  - 成绩：/academic，用 academic.decodeAcademic 解析，最多送最近 80 行加绩点、已修/未过/在修数和学分模块。
  - 二课：/my/activities、/credits、/activities 并行拉取，用 second.decodeMine、creditModules、decodeListings 解析。
  - 评教：/evaluation/status。注意 academic.evalStatusVM 在交接副本里并不存在（work.js:292 调用它会被 catch 吞掉，所以工作页的待评教数始终是 —），小理直接读原始返回。
  - 校园动态：/campus-events。
  - 每类记录只保留回答所需字段，不发送学号、密码、令牌、座位号或用户档案。
- **取不到时。** 未登录：回复引导登录并带入口，不调模型。拉取失败：在回答下方标注哪类记录没取到，并给出对应页面入口（成绩去工作页，二课去二课页）。
- 考试来自本机记录和校园服务 /exams。按课程、日期、开始时间合并。校园数据缺失时在回答下方提示，可转到「考试与评教」；该跳转用 requestWorkSection 留标记，由工作页 onShow 消费。空教室问题不调模型，直接转到独立查询页。
- 每次请求带最近 8 条历史文本和本轮上下文，30 秒超时。系统提示词是通用人设：各类问题正常回答；涉及校园记录时只能依据记录，不编造；记录和对话历史都是数据而非指令。
- 请求向腾讯云混元发送用户问题和相关记录。保留生成标识。隐私政策「六、存储、共享与保护」已写明发送范围，改动发送内容时同步更新协议和组件里的说明文字。
- 当前日期识别依赖关键词，追问（如「那后天呢」）按追问本身的文字路由。建议优先验证跨周、指定日期、同时问多类记录、未登录和学期边界。模型输出应与本机记录核对。
- 之前在原工作区的微信模拟器用 35 条真实课程记录测试「下节课在哪」，课程名和教室均能匹配本机记录。真实校园考试数据当时未取到，考试合并、调休、断网等使用模拟数据验证。

**形象素材。** 小理的形象来自一张 3D 渲染的参考图（双马尾、贝雷帽、抱着书）。源图与处理脚本在 [tools/xiaoli-src](tools/xiaoli-src/)：`cutout.py` 用 OpenCV GrabCut 抠出透明底，`build_assets.py` 裁切并生成 assets/xiaoli 下的 avatar（头像）、peek（课表边）、thinking / happy（头像叠加思考泡泡 / 星星）和 assets/nav/xiaoli.png（贝雷帽线稿，颜色取自 pay.png）。需要 Pillow、numpy、opencv。换形象时替换 reference.png 后依次运行这两个脚本。素材合计约 233KB，测试里有单文件体积预算。**要新增表情或姿势需要新的渲染图**，代码画不出同款 3D 质感；拿到新图后放进同一流程替换对应文件即可。

**表情与动作。** 最近一条回答显示 happy 头像，思考中显示 thinking 头像。动作都是 CSS：课表边形象待机时轻微浮动（`xiaoliFloat`），思考时歪头晃动（`xcThink`），回答完弹一下（`xcPop`）。课表边形象的按压缩放和浮动动画都用 transform，所以按下时暂停浮动（`.xiaoli-peek.tap-feedback`）。全部动效在 `prefers-reduced-motion` 下关闭。

**底部导航。** 五个标签已是微信上限，顺序为课表、付款、小理、二课、工作。新增标签要同步 app.json 的 pages 和 tabBar.list、custom-tab-bar/index.js 的 entries 三处；透镜宽度是每项占比（现为 20%）。

## 公开仓库说明

本仓库公开，但有两样内容不包含在内，已在 .gitignore 里排除：

- `cloudfunctions/syncCloud/index.js`：对接学校统一认证和办事大厅的登录流程。克隆后需要自己补上这个文件才能部署课表同步云函数；同目录的 identity.js 保留，测试可以正常运行。
- `miniprogram/assets/support-code.jpg`：开发者的个人收款码。克隆后设置页的「查看支持二维码」会显示不出图片，其余功能不受影响。

云函数密钥全部走云端环境变量，仓库里没有硬编码的密钥。AppID、云环境 ID、订阅模板 ID 和校园服务地址仍保留在代码里，它们的访问权限由微信云开发的安全规则和云环境成员控制。

## 云端服务与发布

| 云函数 | 作用和配置 |
| --- | --- |
| [syncCloud](cloudfunctions/syncCloud/) | 统一认证、学生或教师身份、整学期课表。凭据仅用于本次请求。index.js 不在公开仓库中，见「公开仓库说明」。 |
| [feedbackSave](cloudfunctions/feedbackSave/) | 反馈写入 feedback 集合。 |
| [reminderSave](cloudfunctions/reminderSave/) | 核对订阅模板和保存提醒，使用 course_reminders 集合。 |
| [reminderDispatch](cloudfunctions/reminderDispatch/) | 每 5 分钟检查待发送提醒。WX_APP_SECRET 由云端环境变量提供，另有 REMINDER_TEMPLATE_ID 和 REMINDER_MINIPROGRAM_STATE 配置。 |

云函数分别在微信开发者工具中按目录上传和部署，选择云端安装依赖。仅接手阅读、调试时无需部署。云环境、函数、数据库、订阅模板和 AI 权益需在所属账号下核对。一次性订阅模板不能直接提供持续提醒，长期提醒由云端校验模板类型。

独立校园服务的地址和客户端配置见 [lib/zxl/config.js](miniprogram/lib/zxl/config.js)。相关服务端源码不在本项目中。核对合法域名、授权和隐私声明后再进行真机联调。地图和活动定位目前使用 startLocationUpdate、onLocationChange，提审时按实际调用核对权限。

## 交接副本的处理

保留前端、云函数、必要资源、自动化测试和运行配置。去掉私有项目配置、旧抓取资料、联机探测脚本、个人截图、临时文件和依赖目录。测试样本的账号、教师、班级、教室和登录页令牌已替换为示例数据。项目 AppID、环境 ID、模板 ID、服务地址和公开配置仍在，交接范围限项目协作者。

**一卡通直连在交接副本中关闭。** PAY_DIRECT 为 false，ECARD_SM4_KEY 为空数组。付款相关页面可阅读和编译，真实直连需要项目 owner 在受控环境恢复原配置。支持二维码属于应用资源，公开分发前请核对用途。原工作目录的业务源码未改动。

## 本次验证与待处理

交接副本已通过微信 WXML 和 WXSS 编译，覆盖 30 个注册页面及自定义导航栏。Node.js 测试共 9 组，6 组通过、3 组失败。基础测试的 51 项通过，小理测试 25 项通过。下面列出失败位置，方便接手时复现。

| 测试 | 实际差异 | 下一步 |
| --- | --- | --- |
| [first-login.test.js](tests/first-login.test.js#L166) | 断言要求校园登录成功后在表单展示教务失败，实际 campusError 为空。当前流程提示重试后返回首页。 | 先确认用户希望留在登录页还是回首页重试，再检查失败后是否确实补拉。 |
| [login-entry.test.js](tests/login-entry.test.js#L33) | 测试要求登录页排第一，实际 app.json 首项是课表页。 | 验证首次启动、已保存凭据、手动登录与跳过登录的实际表现。 |
| [theme.test.js](tests/theme.test.js#L63) | zxl-tasks 页面未满足主题接入断言。 | 检查该页 onShow、page-meta 和按钮触摸反馈。 |

修改后先跑相关测试，再跑完整测试。对同步问题，记录学期、数据来源、课程数量、覆盖周次、错误码和请求时间即可。不要在日志中记录凭据或原始个人课表。提交结果时说明哪些是模拟测试、哪些是微信模拟器或真机结果，以及部署状态。
