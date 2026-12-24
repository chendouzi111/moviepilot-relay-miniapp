# 使用自己的微信小程序（自定义小程序）

网关默认使用部署者的微信小程序配置；如果站点管理员想用自己的小程序，按下面步骤操作：

1. 用微信开发者工具打开本仓库（或 fork 本仓库），在 `project.config.json` 中把 `appid` 换成自己的小程序 AppID。
2. 登录自己的微信公众平台（mp.weixin.qq.com），在「开发管理 → 开发设置 → 服务器域名」里把所用网关的 HTTPS 域名加入 **request 合法域名**（例如 `https://relay.example.com`、`https://mp.example.com`）；如果不知道默认网关地址，可在小程序「绑定 NAS」页面查看当前网关地址。
3. `utils/config.js` 的 `relayBaseUrl` 可留空（统一小程序扫码时按二维码里的 `u` 自动识别网关），或填自己的默认网关地址。
4. 上传代码并提交审核发布。
5. 打开所用网关的管理页（小程序「绑定 NAS → 网关管理」或浏览器打开 `<网关地址>/admin`），在「默认小程序配置」里填入自己的 AppID、AppSecret、订阅模板 ID；Gateway 公开地址按实际扫码地址填写（例如 `https://your-gateway/api/v1/plugin/AgentTrustRelay`）。保存后覆盖默认小程序配置。

注意：网关配置中的 AppID 必须与小程序实际 AppID 一致，否则微信登录会失败；AppSecret 只保存加密值，页面不回显。
