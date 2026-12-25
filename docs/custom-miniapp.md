# 使用自己的微信小程序（自定义小程序）

**小程序配置统一在中心服务 Hub 保存**；Gateway 只做中转/连接器，不保存小程序 AppID/AppSecret/模板 ID。

1. 用微信开发者工具打开本仓库（或 fork 本仓库），在 `project.config.json` 中把 `appid` 换成自己的小程序 AppID。
2. 登录自己的微信公众平台（mp.weixin.qq.com），在「开发管理 → 开发设置 → 服务器域名」里把所用网关的 HTTPS 域名加入 **request 合法域名**（例如 `https://relay.example.com`、`https://mp.example.com`）；如果不知道网关地址，可在小程序「绑定 NAS」页面查看当前网关地址。
3. `utils/config.js` 的 `relayBaseUrl` 可留空（统一小程序扫码时按二维码里的 `u` 自动识别网关），或填自己的默认网关地址；`subscribeTemplateId` 填与 Hub 一致的订阅消息模板 ID。
4. 上传代码并提交审核发布。
5. 打开中心服务 Hub 管理页（`<Hub 地址>/admin`），在「小程序配置」中填入自己的 AppID、AppSecret、订阅消息模板 ID。Hub 是所有 Gateway 必须配置的中心服务。
6. 打开网关管理页（小程序「绑定 NAS → 网关管理」或浏览器打开 `<网关地址>/admin`），填写 **Hub 地址、Gateway ID、Gateway Secret**（必须）。Gateway 公开地址按实际扫码地址填写（例如 `https://your-gateway/api/v1/plugin/AgentTrustRelay`）。

注意：Hub 中保存的 AppID 必须与小程序实际 AppID 一致，否则微信登录会失败；AppSecret 只在 Hub 加密保存，网关/插件/小程序都不保存。
