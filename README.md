<p align="center">
  <img src="assets/banner.svg" alt="MP小程序公共版" width="100%">
</p>

<h1 align="center">MP小程序公共版</h1>

<p align="center">
  微信小程序 × 微信互联基础版 / 网关版 · 普通用户无公网 IP / 无域名也能访问家里的 MoviePilot
</p>

<p align="center">
  <img src="assets/icon.png" width="88" alt="logo">
</p>

<p align="center">
  <a href="#这是什么">这是什么</a> ·
  <a href="#架构">架构</a> ·
  <a href="#功能特性">功能特性</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#隐私与安全">隐私与安全</a> ·
  <a href="docs/deploy.md">部署指南</a> ·
  <a href="https://github.com/chendouzi111/MoviePilot-Plugins">配套插件仓库 ↗</a>
</p>

---

## 这是什么

**MP小程序公共版**（方案 C）是给 [MoviePilot v3](https://github.com/jxxghp/MoviePilot) 用的公共版微信小程序：

- **普通用户不需要公网 IP、不需要域名、不需要内网穿透**：NAS 上的插件主动向中转服务器建立一条出站 WSS 长连接，小程序只访问中转服务器。
- **一个微信号可以绑定多个 NAS**：登录后只显示这个微信号已绑定的站点，可随时切换。
- **端到端加密**：小程序与 NAS 插件之间用 X25519 + XSalsa20-Poly1305（NaCl box）加密，中转服务器只转发密文，看不到 MoviePilot 账号密码、JWT、聊天内容、订阅与通知明文。
- **功能完整**：MoviePilot 账号登录、基础会话（片名搜索 → 卡片 → 订阅）、智能体会话（流式输出、断线自动续取）、订阅/下载/入库管理、站点状态/签到/保号查询、网络检测、插件管理、系统状态、微信订阅消息推送。

> 早期直连版（需要 NAS 有公网 IP/域名）已停更，见 [moviepilot-agent-miniapp](https://github.com/chendouzi111/moviepilot-agent-miniapp) 与 [moviepilot-agenttrust](https://github.com/chendouzi111/moviepilot-agenttrust)。本项目是它的替代版本。

## 架构

```text
┌──────────────┐   HTTPS（密文）   ┌──────────────────┐   WSS 出站长连接（密文）   ┌────────────────────┐
│  微信小程序   │ ───────────────▶ │  Relay Gateway   │ ◀──────────────────────── │  NAS：AgentTrustRelay │
│ （本仓库）    │ ◀─────────────── │ （公网服务器）    │ ────────────────────────▶ │  （MoviePilot 插件）  │
└──────────────┘  流式 NDJSON 分块  └──────────────────┘                           └─────────┬──────────┘
                                                                                             │ 127.0.0.1:3000
                                                                                             ▼
                                                                                   ┌──────────────────┐
                                                                                   │ MoviePilot v3    │
                                                                                   └──────────────────┘
```

- **NAS ↔ Gateway**：插件主动建立 `wss://<gateway>/api/relay/connector/ws` 长连接，无需 NAS 有公网 IP。
- **小程序 ↔ Gateway**：普通 HTTPS 请求（`wx.request`）；智能体流式回复走 HTTPS 分块传输（`enableChunked`），每行是加密信封，不是 WebSocket。
- **Gateway**：FastAPI + SQLite 盲中转，只保存站点/设备公钥、openid、会话 token hash 等元数据，不存业务明文。

## 功能特性

- **微信登录 + 扫码绑定 NAS**：插件页生成一次性二维码（120 秒有效，每次随机安全码），小程序扫码 → 核对安全码 → 绑定 `openid ↔ site ↔ device`。
- **只显示已绑定的 NAS**：没有站点列表/搜索接口，别人的站点不可见。
- **多 NAS 切换**：聊天页左上角「切换 NAS」、登录页「‹ 切换 NAS」、首页选择 NAS；会话记录/模式/主题按站点隔离。
- **连接状态检测**：选择 NAS 页从本地缓存读取配对信息，实时检测网关和 NAS 设备；网关不可达显示「离线」，设备不可达显示「离线」，不再沿用缓存里的旧在线状态。
- **MoviePilot 账号登录**：使用 NAS 上已有的 MoviePilot 账号；支持本机记住账号密码（仅存手机本地缓存）。
- **基础会话**：普通用户发送片名 → 搜索卡片 → 点击订阅；订阅/下载/入库进度以通知气泡展示。
- **智能体会话**：授信用户/管理员可用；SSE 流式输出；退出小程序后任务继续执行，回来自动续接；流式连接被手机端中断时自动拉取会话并轮询到完成，不显示「网络中断」。
- **功能卡片**：我的订阅、我的下载、入库记录、订阅管理、下载管理、站点状态、站点签到、保号查询、网络状态、插件管理、系统状态。
- **微信订阅消息推送**（可选，需在 `utils/config.js` 填 `subscribeTemplateId` 并在插件配置填 AppID/AppSecret）：订阅成功 / 开始下载 / 入库完成；每次打开操作自动补到 10 次额度；推送内容带片名、主演、评分（明文，用户确认）。
- **主题**：白天 `#D1D1D6` 底色 + 白色半透明气泡/卡片；夜间 `#0D0E11`；12 色主题色板。

## 快速开始

1. **部署中转服务器**：按配套插件仓库 [moviepilot-agenttrust-relay](https://github.com/chendouzi111/moviepilot-agenttrust-relay) 的 `gateway/` 说明部署 Gateway（需要一台有公网 IP 的服务器 + 域名 + HTTPS 证书）。
2. **在 NAS 安装插件**：安装并启用 `AgentTrustRelayStd`（微信互联基础版）或 `AgentTrustRelay`（微信互联网关版），填写站点名称与网关域名，其余微信配置在网关管理页完成。
3. **配置小程序**：修改 `utils/config.js`：`relayBaseUrl` 填你的 Gateway 地址（如 `https://relay.example.com`）；如需微信订阅消息推送，填写你自己的 `subscribeTemplateId`（在微信公众平台「订阅消息」申请）。
4. **配置合法域名**：在微信公众平台「开发管理 → 开发设置 → 服务器域名 → request 合法域名」加入 Gateway 域名。
5. **上传/预览**：用微信开发者工具导入本目录，或用 `miniprogram-ci` 上传体验版；在插件页打开绑定二维码，用小程序扫码绑定 NAS。

> 个人主体小程序未备案只能使用体验版（体验成员上限 15 人）；正式版需要完成小程序备案 + 审核。

## 隐私与安全

- 绑定方向反转：由 NAS 插件页生成二维码，用户扫码后 Gateway 记录 `openid ↔ site_id`；小程序只显示该 openid 绑定的站点。
- 端到端加密：设备 X25519 密钥 + `nacl.secretbox`（XSalsa20-Poly1305）；小程序使用 `tweetnacl`，NAS 插件使用 PyNaCl；Gateway 只转发 `{site_id, device_id, box}`。
- 每次绑定二维码附带随机安全码（`confirm_code`），与插件页显示核对，防止伪造二维码。
- Gateway 数据最小化：SQLite 只存站点公钥/密钥 hash、openid、设备公钥、会话 token hash；不存 MP 账号密码、JWT、聊天内容。
- 微信订阅消息推送由 NAS 插件直接调用微信接口（明文片名/主演/评分），不经过 Gateway 存储。

## 仓库结构

```text
.
├─ app.js / app.json / app.wxss / theme.json
├─ pages/
│  ├─ relay/      # 选择 NAS / 扫码绑定 / 安全码核对
│  ├─ login/      # MoviePilot 账号登录
│  └─ chat/       # 基础会话 + 智能体会话 + 功能卡片
├─ utils/
│  ├─ config.js   # relayBaseUrl（Gateway 地址）
│  ├─ relay.js    # 微信登录 / 配对 / E2E RPC / 流式解密
│  ├─ api.js      # 统一请求封装（公共版走 relay，单机版走直连）
│  ├─ auth.js / utf8.js / tweetnacl.js
├─ docs/
│  ├─ deploy.md   # 部署与联调
│  └─ api.md      # 小程序调用的接口说明
├─ assets/        # banner / icon
└─ CHANGELOG.md
```

## 相关仓库

- 基础版插件 + Gateway 项目：[chendouzi111/moviepilot-agenttrust-relay](https://github.com/chendouzi111/moviepilot-agenttrust-relay)
- 网关版插件项目：[chendouzi111/moviepilot-agenttrust-relay-allinone](https://github.com/chendouzi111/moviepilot-agenttrust-relay-allinone)
- 插件市场索引：[chendouzi111/MoviePilot-Plugins](https://github.com/chendouzi111/MoviePilot-Plugins)
- 已停更的直连版小程序：[chendouzi111/moviepilot-agent-miniapp](https://github.com/chendouzi111/moviepilot-agent-miniapp)
- 已停更的直连版插件：[chendouzi111/moviepilot-agenttrust](https://github.com/chendouzi111/moviepilot-agenttrust)

## 许可证

[MIT](LICENSE)
