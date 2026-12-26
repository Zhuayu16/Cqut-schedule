// 全局配置：与逆向出的 CONFIG 逐字一致（AAF2A494）
// 换后端只需要改这里，其它模块不许出现裸 URL

var CONFIG = {
  DEMO: false,
  API_BASE_URL: 'https://api.matchagent.icu/api/v1',
  API_TIMEOUT_MS: 45000,

  // 请求封包用的服务端 X25519 公钥（base64，32 字节）
  SERVER_BOX_KEY: '7UfANoLUBBApJFUxu9ZQYwWyKgkIaqbzfzCArxhyM1E=',
  SERVER_BOX_KEY_ID: '5410944d',

  // 运维通道（/fn/*）独立密钥
  FN_BOX_KEY: '1OKy2ziYScipxLzsHrJypcthVbtPpVXJzHzzraZ5PSk=',
  FN_BOX_KEY_ID: '4e71929a',

  // 付款码是否走学校一卡通直连
  PAY_DIRECT: false,
  ECARD_BASE: 'https://ecard-h5.cqut.edu.cn',
  ECARD_SM4_KEY: [],

  STORAGE_VERSION: 2,
  STUDENT_ID_RULE: { minLen: 8, maxLen: 13 },

  SUBSCRIBE_TEMPLATE_ID: '1QhIT39e3rVyJV5CyYJD10nr2nLu2aLlSHtCh8g87Pw',
  CHECKIN_SIGN_TEMPLATE_ID: 'KdPmNF-jpGn64VeZl5je2lXLpCfStQFRBxtcwybUkFA',
  CHECKIN_VIP_TEMPLATE_ID: 'xXzIUNUnfh0X5FBOnTTrkGxVwrVOnQLooJN6ZCbZwFE',
  COMPLAINT_ACCEPT_TEMPLATE_ID: 'd4eqcEuPppUKFSz08IqYyp-L2y6aD5P6UNQpnzdavGk',
  COMPLAINT_CLOSE_TEMPLATE_ID: 'CeXVgE46z9PXJGOsf7Nvqfan5-FLIvAwEvfzKjTmWjs',
  LIBRARY_TEMPLATE_ID: 'WKSAQxeQdDIpdk2bCVJfvNyTqGkLfK9DX8YjCVA8Lss'
};

module.exports = { CONFIG: CONFIG };
