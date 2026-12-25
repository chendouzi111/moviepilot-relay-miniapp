# 部署与联调

## 1. 前置条件

- 一台有公网 IP 的服务器（部署 Relay Gateway，需要域名 + HTTPS 证书）
- NAS 上已安装 MoviePilot v3
- 中心服务 Hub（必须）：小程序 AppID/AppSecret/订阅消息模板 ID 只在 Hub 管理页配置
- 小程序后台已把 Gateway 域名加入 **request 合法域名**

> 普通用户和 NAS 都不需要公网 IP、域名或内网穿透；只有 Gateway 需要公网可达。

## 2. 部署 Gateway

见配套仓库 [moviepilot-agenttrust-relay](https://github.com/chendouzi111/moviepilot-agenttrust-relay) 的 `gateway/README.md`。核心步骤：

1. 服务器安装 Docker，准备 `/opt/relay-gateway`，写入 `.env`（`RELAY_PUBLIC_BASE_URL`、`RELAY_HUB_URL`、`RELAY_HUB_GATEWAY_ID`、`RELAY_HUB_GATEWAY_SECRET`）。
2. `docker compose up -d --build`，容器监听 `127.0.0.1:18787`。
3. Nginx 反代 `relay.example.com` 到 `127.0.0.1:18787`：
   - `/api/relay/connector/ws` 开启 WebSocket Upgrade，`proxy_read_timeout 3600s`；
   - `/api/relay/rpc/` 关闭 `proxy_buffering` / `proxy_request_buffering` / `gzip`，`proxy_read_timeout 3600s`；
   - 其它路径返回 404。
4. 验证：`curl https://relay.example.com/api/relay/healthz` 返回 `{"ok":true,"sites_online":1}`。

## 3. 在 NAS 安装 AgentTrustRelay 插件

1. 把 `plugins.v3/agenttrustrelay/` 复制到 MoviePilot 的本地插件目录（如 `/config/local-plugins/plugins.v3/agenttrustrelay/`），并合并 `package.v3.json`。
2. 在 MoviePilot 插件页安装/重装 `AgentTrustRelay`（`GET /api/v1/plugin/install/AgentTrustRelay?force=true`）。
3. 配置：
   - `enabled: true`
   - `gateway_url: wss://relay.example.com/api/relay/connector/ws`
   - `site_name: 我家的 NAS`
   - 微信推送：`wechat_appid`、`wechat_appsecret`、`wechat_template_id`、`wechat_state`（体验版 `trial`，正式版 `formal`）
   - `trusted_users`：可使用智能体的普通用户名单（管理员默认可用）
4. 保存后插件页应显示「Gateway 连接：已连接」和绑定二维码（每次刷新随机安全码，120 秒有效）。

> 公共版只需要 `AgentTrustRelay` 一个插件；`AgentTrust`、`PTSiteSignIn`、`PTDepilerMp` 可以停用（AgentTrustRelay 已内置保号规则与自建签到实例）。

## 4. 配置小程序

1. 修改 `utils/config.js`：

```js
module.exports = {
  relayBaseUrl: 'https://relay.example.com', // 你的 Gateway 地址
  baseUrl: '', // 公共版留空
  subscribeTemplateId: '' // 与 Hub 管理页一致的订阅消息模板 ID（可选，不填则不弹订阅授权）
};
```

2. 微信公众平台 → 开发管理 → 开发设置 → 服务器域名 → request 合法域名：加入 `https://relay.example.com`。
3. 微信开发者工具导入本目录（`project.config.json` 里 `appid` 默认是 `touristappid`，改成你自己的 AppID）。
4. 上传体验版 / 预览码。

## 5. 绑定 NAS

1. 在 MoviePilot 插件页「微信互联标准版」打开绑定二维码（页面显示本次安全码）。
2. 小程序首页点「绑定 NAS（扫码）」扫描二维码。
3. 核对弹窗里的安全码与插件页一致 → 确认绑定。
4. 选择该 NAS → 用 MoviePilot 账号登录。

## 6. 常见问题

- **白屏**：检查 `utils/config.js` 的 `relayBaseUrl`、request 合法域名、以及 `utils/tweetnacl.js` 是否被误改（已移除 `require("crypto")`）。
- **绑定二维码无效**：二维码 120 秒过期，刷新插件页重新生成；确认 Gateway 与 NAS 时间正常。
- **登录后功能卡片报错**：确认 NAS 上 `AgentTrustRelay` 已启用且版本 ≥ 1.0.0；小程序 2.4.0+ 的接口路径为 `/api/v1/plugin/AgentTrustRelay/*`。
- **推送收不到**：检查网关 Hub 配置、Hub 中的 AppID/AppSecret/模板 ID、用户是否授权订阅消息、剩余额度是否 > 0。
- **智能体回复中断**：小程序会自动改为拉取会话并轮询到完成；服务端任务不会因退出小程序而取消。
