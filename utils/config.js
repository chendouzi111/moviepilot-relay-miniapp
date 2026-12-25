// 服务端地址（需在小程序后台「开发管理 -> 开发设置 -> 服务器域名」加入 request 合法域名）
module.exports = {
  // 共享版（方案 C）网关地址：部署 Gateway 后改成你的域名（必须 HTTPS）
  relayBaseUrl: 'https://relay.example.com',
  // 单机直连模式地址：共享版留空即可；仅当 relayBaseUrl 为空时使用
  baseUrl: '',
  // 微信订阅消息模板 ID：填写与中心服务 Hub 管理页一致的模板 ID（留空则不弹出订阅授权）
  subscribeTemplateId: ''
};
