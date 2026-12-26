/**
 * 全局配置。部署前必改:
 *   CLOUD_ENV: 微信开发者工具 → 云开发 → 左上角环境名旁的「环境 ID」
 */
module.exports = {
  CLOUD_ENV: "base-d0g14xvb39dbf098e",
  // 微信公众平台 → 功能 → 订阅消息 中申请“上课提醒”模板后填写。
  SUBSCRIBE_TEMPLATE_ID: "USO3gMydjSTJWkumZpw-0Bzh_OHpJ9Yq-wDeoiWGD48",
  // 模板类型由云端实时核对。当前模板为一次性订阅，不能通过本地开关变为长期订阅。
};
