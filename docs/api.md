# 接口文档（MP小程序公共版）

## 1. Gateway 公共 API（HTTPS JSON，非加密）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/relay/healthz` | 健康检查 `{ok, sites_online}` |
| POST | `/api/relay/auth/wx` | `wx.login` code 登录（返回 token/站点/绑定） |
| GET | `/api/relay/sites` | 当前用户绑定站点列表（含在线状态） |
| GET | `/api/relay/wx/config` | 小程序配置就绪状态 |
| POST | `/api/relay/pair/info` | 查询二维码配对信息（site_id/name/confirm_code） |
| POST | `/api/relay/pair/complete` | 完成配对（device_id + 设备公钥） |
| POST | `/api/relay/wx/bind` | 绑定微信用户 |
| GET/POST | `/api/relay/wx/quota` | 查询/上报订阅消息额度（上限 200） |
| POST | `/api/relay/wx/subscribe/send` | 发送订阅消息 |
| GET | `/api/relay/site/members` | 站点成员与绑定上限 |
| POST | `/api/relay/site/unbind` | 解绑设备 |
| POST | `/api/relay/rpc/{site_id}` | 端到端加密 RPC/流式（需 body `device_id`/`box`） |
| GET | `/api/relay/connector/ws` | 插件连接器 WSS（升级连接） |

> 插件内嵌网关版本在插件路由前缀下提供上述接口；旧 `/api/relay/wx/resolve` 已移除。

## 2. 端到端加密请求

- 请求体：`{site_id, device_id, box}`
- `box`：`base64(nonce24 + secretbox(inner_json, nonce, shared_key))`
- `inner_json`：`{method, path, headers, body_b64}`；`path` 为 MoviePilot 原生 API 路径（如 `/api/v1/media/search?title=...`）
- 响应：同样 `box` 或加密流式分片；流式首分片是明文头 JSON（含 `status`）。
- shared key：设备 X25519 私钥 + 站点连接器 X25519 公钥 ECDH。

## 3. 小程序调用的 MoviePilot 原生 API

通过加密 RPC 透传到 NAS 后调用（鉴权 header 由 NAS 侧注入/转发或小程序传 JWT）：登录、媒体搜索、订阅、下载、入库记录、通知、智能体会话/流、插件/设置/系统状态、站点管理（插件 API）等，清单见 `docs/usage.md` 与插件仓库 `docs/api.md`。

## 4. 本地存储

| 键 | 说明 |
| --- | --- |
| `mp_relay_sites` | 已绑定站点列表 |
| `mp_relay_dev_<site>` | 设备 ID 与 X25519 密钥对（仅本地） |
| `mp_token` / `mp_user` | 登录态 |
| `mp_theme_cfg` | 主题配置 |
| `mp_local_chat_<user>` 等 | 本地聊天缓存 |
