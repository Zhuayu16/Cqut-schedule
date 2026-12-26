const i18n = require("../../utils/i18n");

const UPDATED_AT = "2026-12-07";

const DOCUMENTS = {
  zh: {
    service: {
      title: "用户服务协议",
      version: `版本 1.0 · 更新日期：${UPDATED_AT}`,
      intro: "欢迎使用“重理工课表”。本小程序由周华禹个人独立开发，是面向重庆理工大学学生的非官方校园工具，与重庆理工大学官方无隶属或授权关系。使用前请认真阅读本协议。",
      sections: [
        { title: "一、服务内容", paragraphs: ["本小程序提供课表展示、教务课表同步、粘贴导入、自定义课程与考试、课前提醒、校园地图、校园时刻和问题反馈等功能。具体功能可能随版本调整。"] },
        { title: "二、教务同步授权", paragraphs: ["当你主动输入学号或工号及统一身份认证密码并勾选同意后，即授权本小程序在本次操作中通过开发者云服务向重庆理工大学统一身份认证及相关课表系统发起登录和查询请求，仅用于获取你本人的学生课表或教师课表。", "你应当使用本人合法持有的账号，不得使用他人账号、批量请求、干扰学校系统或将本工具用于违法违规用途。学生用户也可以改用不需要账号密码的粘贴导入功能。"] },
        { title: "三、用户数据与隐私", paragraphs: ["开发者按照《隐私政策》处理你的个人信息。教务密码不会在开发者服务器持久化保存。登录成功后，登录信息会保存在本机，用于自动同步。你可以清除本机密码。"] },
        { title: "四、使用规则", paragraphs: ["你不得利用本小程序侵害他人权益、上传违法或不当内容、绕过安全措施，或实施可能影响本小程序、微信平台及学校信息系统正常运行的行为。"] },
        { title: "五、服务说明", paragraphs: ["课表、校车、地图和校园时刻等信息可能因学校临时调整、网络或第三方系统状态而变化，请以学校正式通知和教务系统最终信息为准。开发者会尽力维护服务，但不保证服务始终不中断或信息绝对无误。"] },
        { title: "六、协议更新与终止", paragraphs: ["若服务功能或信息处理方式发生重大变化，开发者会更新本协议并在适当位置提示。你可以停止使用、清除本地数据或通过联系邮箱提出问题。"] },
      ],
      contact: "开发者：周华禹\n联系邮箱：huayuzhou@foxmail.com",
    },
    privacy: {
      title: "隐私政策",
      version: `版本 1.0 · 更新日期：${UPDATED_AT}`,
      intro: "本政策说明“重理工课表”在你使用相关功能时如何收集、使用、存储和保护个人信息。开发者仅在实现具体功能所必需的范围内处理信息。",
      sections: [
        { title: "一、教务同步信息", paragraphs: ["当你主动使用“登录教务同步”时，小程序会处理你输入的学号或工号及统一身份认证密码，用于通过重庆理工大学统一身份认证系统完成本次身份验证、自动识别学生或教师身份并查询本人课表。", "学号、工号和密码会经由开发者云服务传输和临时处理，但密码不会在开发者服务器持久化保存。登录成功后，登录信息保存在本机，用于自动同步。你可在登录页清除密码或在设置中重置小程序。选择登录校园服务时，账号和密码也会发送至 api.matchagent.icu，用于校园服务登录及续登。"] },
        { title: "二、课表及提醒信息", paragraphs: ["使用粘贴导入时，课表响应内容由你主动粘贴到输入框，小程序不会主动读取系统剪切板；粘贴内容仅在当前设备本地解析，不会因粘贴导入而上传至开发者服务器。导入或同步得到的课程名称、教师、时间、教室等课表信息默认保存在当前设备本地。", "当你主动开启课前提醒时，小程序会将微信用户标识（OpenID）以及必要的课程名称、上课时间、教室和提醒备注写入开发者云数据库，用于建立提醒任务和发送微信订阅消息。"] },
        { title: "三、位置信息", paragraphs: ["当你进入校园地图并主动开启实时定位时，小程序会申请并使用位置信息，仅用于在校区地图中显示你的当前位置和定位精度。位置信息不用于广告，不向无关第三方提供，也不在开发者服务器持久化保存。你可随时暂停定位或在微信设置中关闭权限。"] },
        { title: "四、问题反馈信息", paragraphs: ["当你主动提交问题反馈时，小程序会收集你填写的反馈文字、主动选择的图片或视频以及微信用户标识（OpenID），并上传至微信云开发数据库和云存储，用于内容安全审核、定位问题和回复处理。你可以只填写文字，也可以不使用在线反馈并改用联系邮箱。"] },
        { title: "五、系统日历", paragraphs: ["当你主动选择“加入日历”或批量添加日历提醒时，小程序会在取得相应授权后，把所选课程或考试名称、时间和地点写入手机系统日历，并在本机保存必要的添加记录以防重复及提示课表变化。添加记录不上传至开发者服务器。小程序不会读取你已有的日历内容，也不能自动删除或修改已添加的日程。调课后请按提示在手机日历手动更新；重置或重装小程序会丢失防重复记录，但不会删除手机日历中的事项。"] },
        { title: "六、存储、共享与保护", paragraphs: ["本地课表、设置及你选择记住的登录信息保存在当前设备，可通过“重置小程序”删除。此操作不会删除云端提醒和反馈；提醒和反馈数据保存在微信云开发环境，仅在实现对应功能所必需的期限内保留。", "你手动录入的第二课堂活动、公告、报名记录和成绩学分仅保存在当前设备，可逐条删除或通过“重置小程序”清除。", "当你主动向 AI 助手“小理”提问时，小程序会把你的问题、最近几轮对话内容，以及与问题相关的课表、考试、成绩、第二课堂、评教或校园动态记录发送至微信云开发 AI（腾讯云混元模型）用于生成回答。发送内容不包含学号、密码、令牌或座位号。对话记录仅保存在当前设备，可通过“清空对话”或“重置小程序”删除。", "除完成教务登录与课表查询、你主动选择的校园服务登录及续登、使用微信云开发和订阅消息能力，或法律法规另有要求外，开发者不会主动向其他第三方出售、公开或共享你的个人信息。"] },
        { title: "七、你的权利", paragraphs: ["你可以拒绝位置、相册、摄像头或订阅消息权限，拒绝后仅对应功能无法使用。你可以清除本地登录信息和课表；如需查询、更正或删除云端提醒、反馈数据，可通过联系邮箱提出申请。"] },
        { title: "八、未成年人保护与政策更新", paragraphs: ["未满十四周岁的用户应在监护人同意和指导下使用本小程序。若信息处理方式发生重大变化，开发者会更新本政策并在适当位置提示。"] },
      ],
      contact: "个人信息处理者：周华禹\n联系邮箱：huayuzhou@foxmail.com",
    },
  },
  en: {
    service: {
      title: "Terms of Service",
      version: `Version 1.0 · Updated ${UPDATED_AT}`,
      intro: "Welcome to CQUT Timetable. This is an unofficial campus tool independently developed by Huayu Zhou for CQUT students. It is not affiliated with or authorised by Chongqing University of Technology.",
      sections: [
        { title: "1. Services", paragraphs: ["The mini-program provides timetable display and sync, paste import, custom courses and exams, class reminders, campus maps, campus times and feedback. Features may change between versions."] },
        { title: "2. Timetable sync authorisation", paragraphs: ["When you enter your student or staff ID and unified identity password and give consent, you authorise the mini-program to use the developer cloud service for this sign-in, identify the account type and query your own student or teacher timetable from CQUT systems.", "Use only an account you lawfully control. Do not use the service for unauthorised access, bulk requests, interference or illegal activity. Paste import remains available to student users without account credentials."] },
        { title: "3. Privacy", paragraphs: ["Personal information is processed as described in the Privacy Policy. Passwords are not persistently stored on the developer server. After sign-in, credentials are saved on this device for automatic sync and can be cleared at any time."] },
        { title: "4. Acceptable use", paragraphs: ["Do not infringe others' rights, upload illegal content, bypass security controls or disrupt the mini-program, WeChat or university systems."] },
        { title: "5. Service notice", paragraphs: ["Timetable, shuttle, map and campus-time information may change. Official university notices and systems prevail. The developer will maintain the service with reasonable care but cannot guarantee uninterrupted or error-free operation."] },
        { title: "6. Updates and termination", paragraphs: ["Material changes will be reflected in an updated agreement. You may stop using the service, clear local data or contact the developer at any time."] },
      ],
      contact: "Developer: Huayu Zhou\nEmail: huayuzhou@foxmail.com",
    },
    privacy: {
      title: "Privacy Policy",
      version: `Version 1.0 · Updated ${UPDATED_AT}`,
      intro: "This policy explains how CQUT Timetable handles personal information. Information is processed only when necessary for a feature you choose to use.",
      sections: [
        { title: "1. Timetable sync", paragraphs: ["When you choose sign-in sync, your student or staff ID and unified identity password are used to authenticate with CQUT, identify whether the account is a student or teacher account and retrieve your own timetable.", "Credentials are transmitted and temporarily processed through the developer cloud service. Passwords are not persistently stored there. After sign-in, credentials are saved on this device for automatic sync. Clear them on the sign-in page or reset the mini-program in Settings. If you choose campus services sign-in, the ID and password are also sent to api.matchagent.icu for campus sign-in and renewal."] },
        { title: "2. Timetable and reminders", paragraphs: ["For paste import, you manually paste the timetable response into the input field. The mini-program does not proactively read the system clipboard, and the pasted content is parsed locally without being uploaded for this feature. Course names, teachers, times and rooms are stored locally by default.", "If you enable reminders, your WeChat OpenID and the necessary course name, time, room and reminder note are stored in the developer cloud database to schedule and send subscription messages."] },
        { title: "3. Location", paragraphs: ["If you enable live location on a campus map, location and accuracy are used only to show your position. Location is not used for advertising, shared with unrelated parties or persistently stored on the developer server."] },
        { title: "4. Feedback", paragraphs: ["If you submit feedback, the text, selected images or video and your WeChat OpenID are uploaded to WeChat Cloud Development for content safety checks and issue handling."] },
        { title: "5. System calendar", paragraphs: ["When you choose Add to Calendar or batch reminders, selected course or exam names, times and locations are written to the phone calendar with permission. Local addition records help prevent duplicates and flag schedule changes; these records are not uploaded. Existing phone calendar content is not read, and previously added events cannot be automatically edited or deleted. Update changed events manually. Resetting or reinstalling removes duplicate-tracking records but not phone calendar entries."] },
        { title: "6. Storage and sharing", paragraphs: ["Local data can be removed with Reset mini-program. This does not delete cloud reminders or feedback, which are retained only as necessary for those services.", "Second Classroom activities, notices, registrations and credits you enter manually are saved only on this device. You can delete individual records or clear them with Reset mini-program.", "When you choose to ask the AI assistant Xiaoli a question, your question, your recent messages and the related timetable, exam, grade, Second Classroom, evaluation or campus-event records are sent to WeChat Cloud Development AI (Tencent Cloud Hunyuan) to generate a reply. Student ID, password, tokens and seat numbers are never included. Conversations are stored only on this device and can be deleted with Clear chat or Reset mini-program.", "Information is not sold, publicly disclosed or shared except as necessary for CQUT authentication and timetable queries, campus sign-in and renewal you choose, WeChat cloud and subscription-message services, or legal obligations."] },
        { title: "7. Your choices", paragraphs: ["You may deny location, album, camera or notification permissions; only the relevant feature will be unavailable. Contact the developer to request access, correction or deletion of cloud reminder and feedback data."] },
        { title: "8. Children and updates", paragraphs: ["Users under 14 should use this service only with a guardian's consent and guidance. Material changes to this policy will be communicated in an appropriate place."] },
      ],
      contact: "Controller: Huayu Zhou\nEmail: huayuzhou@foxmail.com",
    },
  },
};

Page({
  onShow() { require("../../utils/theme").apply(this); },
  data: {
    document: DOCUMENTS.zh.privacy,
  },

  onLoad(options) {
    const lang = i18n.getLanguage() === "en" ? "en" : "zh";
    const type = options && options.type === "service" ? "service" : "privacy";
    const document = DOCUMENTS[lang][type];
    this.setData({ document });
    i18n.setNavigationTitle(document.title);
  },
});

module.exports = { DOCUMENTS };
