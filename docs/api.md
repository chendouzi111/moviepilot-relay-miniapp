# 接口说明

## Gateway（中转服务器）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/relay/auth/wx` | `{code}` → `{token, sites[]}`，只返回该微信 openid 绑定的站点 |
| GET | `/api/relay/sites` | 当前 openid 的绑定站点与设备 |
| POST | `/api/relay/site/pair/create` | 插件后端调用（`X-Site-Id` + `X-Site-Secret`）→ 一次性配对 token、二维码、随机 `confirm_code` |
| POST | `/api/relay/pair/info` | `{token}`（需小程序会话）→ 站点名称 / 公钥 / 指纹 / 本次安全码 / 有效期 |
| POST | `/api/relay/pair/complete` | `{token, device_id, device_pubkey}` → 绑定 openid ↔ site ↔ device |
| POST | `/api/relay/rpc/{site_id}` | `{device_id, box, stream}` → 经 WSS 转发给 NAS；`stream=true` 返回 NDJSON，每行 `{"box":"..."}` 为加密流片段 |
| WS | `/api/relay/connector/ws` | NAS Connector 出站长连接（hello 认证） |
| GET | `/api/relay/healthz` | 健康检查 `{ok, sites_online}` |

## NAS 插件（AgentTrustRelay）

小程序通过 Gateway 的 E2E 通道调用 NAS 上 MoviePilot 的接口，主要包括：

- `GET /api/v1/plugin/AgentTrustRelay/check`：当前用户是否可使用智能体
- `GET /api/v1/plugin/AgentTrustRelay/notifications?limit=30`：通知聚合
- `POST /api/v1/plugin/AgentTrustRelay/wx/bind`、`GET /wx/status`、`POST /wx/quota`：微信订阅消息绑定与额度
- `GET /api/v1/plugin/AgentTrustRelay/site/status`：站点状态
- `POST /site/signin/start`、`GET /site/signin/result`：站点签到
- `POST /site/keep/start`、`GET /site/keep/result`：保号现场查询
- `GET /admin/plugins`、`POST /admin/plugin/toggle`、`POST /admin/plugin/reload`、`GET /admin/system`：插件与系统管理
- `POST /net/check`：网络检测

以及 MoviePilot 核心接口：`/api/v1/login/access-token`、`/api/v1/message/agent/stream`、`/api/v1/message/agent/sessions*`、`/api/v1/subscribe/`、`/api/v1/download/`、`/api/v1/history/transfer`、`/api/v1/media/search` 等。

## 加密信封

- 配对时小程序生成设备 X25519 密钥对，私钥只存本机缓存；公钥在 `/pair/complete` 时交给 Gateway 并转发给 NAS 插件。
- 请求：`box = base64(nonce(24) + secretbox(json(inner), nonce, shared_key))`，`inner = {method, path, headers, body_b64}`。
- 响应：同样用 `shared_key` 加密；流式响应第一段是 JSON 头（含 status），之后是原始 SSE 字节。
- Gateway 只看到 `{site_id, device_id, box}`，无法解密。
