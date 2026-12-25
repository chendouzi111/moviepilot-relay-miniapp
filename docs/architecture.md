# 项目架构与连接架构（MP小程序公共版）

## 连接架构

```text
┌──────────────────┐      HTTPS 常规 API（登录/站点/配对）      ┌─────────────────────────┐
│ MP小程序公共版    │ ───────────────────────────────────────▶ │ Relay Gateway            │
│ （用户手机）      │ ◀─────────────────────────────────────── │ （独立服务器或插件内嵌）   │
│                  │      E2E 加密信封 RPC / 流式（SSE）         │                         │
└──────────────────┘                                          └───────────▲─────────────┘
                                                                           │ WSS 出站(端到端密文)
                                                                           │
                                                                ┌──────────┴──────────┐
                                                                │ NAS 插件连接器        │
                                                                │ AgentTrustRelayStd / │
                                                                │ AgentTrustRelay      │
                                                                └──────────┬──────────┘
                                                                           ▼
                                                                  MoviePilot v3 :3000
```

## 加密协议（E2E）

- 设备配对时小程序生成 X25519 密钥对，私钥只存本地；公钥提交给 Gateway/插件。
- 连接器在 NAS 侧也有 X25519 密钥对（与设备公钥进行 ECDH 得到 shared key）；每次配对设备公钥带 `confirm_code` 供人工核对。
- 请求：`{site_id, device_id, box}`，`box = base64(nonce24 + secretbox(json(inner), nonce, shared_key))`。
- 响应/流式：首段含状态 JSON，后续加密 SSE 分片；Gateway 无法解密内容。
- Gateway 只保存站点/设备公钥、设备绑定、会话与配额等元数据。

## 小程序目录

```text
pages/relay/    首屏：网关地址、绑定 NAS、站点列表、在线状态、网关管理入口
pages/login/    MoviePilot 登录（通过端到端 RPC）
pages/chat/     聊天与功能卡片（媒体/订阅/下载/入库/通知/站点/插件/系统/智能体/主题）
pages/gateway/  网关管理原生页面
utils/config.js 部署配置
utils/relay.js  端到端加密传输层（X25519/NaCl、配对、RPC、流式）
utils/api.js    请求封装与网关类型自动识别
utils/theme.js  全局主题
```

## 与插件连接方式

- **独立网关**：插件连接器出站 WSS 到 `wss://<gateway>/api/relay/connector/ws`；小程序直接访问网关 `/api/relay/*`。
- **插件内嵌网关**：小程序访问 `https://<mp>/api/v1/plugin/AgentTrustRelay/api/relay/*`，由插件代理到本机 `127.0.0.1:18778`；插件连接器再连本地网关。

## 数据与隐私

- 登录密码只在加密信封内传输，Gateway 不保存明文；JWT/聊天/通知由 NAS 插件本机处理。
- 小程序本地只保存 token、用户信息与可选记住的账号密码；退出账号会清除。
- 仓库脱敏：不含真实域名、AppID、AppSecret、模板 ID、密钥或用户数据。


## v3.0.0 页面与传输结构

- 主包页面：`discover`、`subs`、`mine`、`more` 四个 tab 页面通过 `custom-tab-bar` 渲染悬浮胶囊导航 + 独立搜索按钮；另含 `search`、`detail`、`agent`、`login`、`relay`、`gateway`。
- 分包：`pkg_media`（探索/日历/媒体库）、`pkg_manage`（下载/历史/站点/文件）、`pkg_system`（插件/插件配置/插件页面/设置/消息/用户/工作流/诊断/社区）。
- 传输层：普通 RPC 使用 `utils/relay.js` 的 `request`，二进制小图使用 `requestRaw`（返回 `Uint8Array`，仅下载，不上传）；流式接口使用 `utils/api.js` 的 `stream` + `utils/sse.js` 的字节安全 SSE 解析。
- 插件渲染：`utils/plugin-render.js` 将 `plugin/form` 的 Vuetify JSON 转为原生字段，`plugin/page` 的节点转为原生提示/卡片/按钮/列表；不使用 WebView，不渲染文件上传字段。
- 边界：不新增 `/api/relay/media/*` 或 `/api/relay/upload/*`；不提供在线播放、试听和任何上传入口。
