// 服务端地址（需在小程序后台「开发管理 -> 开发设置 -> 服务器域名」加入 request 合法域名）
module.exports = {
  // 共享版（方案 C）网关地址：部署 Gateway 后改成你的域名（必须 HTTPS）
  relayBaseUrl: 'https://relay.jyking.top',
  // 单机直连模式地址：共享版留空即可；仅当 relayBaseUrl 为空时使用
  baseUrl: ''
};
