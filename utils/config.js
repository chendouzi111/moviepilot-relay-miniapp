// 服务端地址（需在小程序后台「开发管理 -> 开发设置 -> 服务器域名」加入 request 合法域名）
module.exports = {
  // 默认网关地址留空：小程序按绑定二维码写入的网关地址工作，不预设任何域名
  relayBaseUrl: '',
  // 单机直连模式地址：公共版留空；仅当 relayBaseUrl 为空且非共享模式时使用
  baseUrl: '',
  // 微信订阅消息模板 ID：填写与中心服务 Hub 管理页一致的模板 ID（留空则不弹出订阅授权）
  subscribeTemplateId: ''
};
