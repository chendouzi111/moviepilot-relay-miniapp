# 版本功能与区别（MP小程序公共版）

## 版本历史

- **v3.0.0（当前）**：全功能小程序方案落地：4+1 悬浮导航（发现/订阅/我的/更多+搜索）、MoviePilot-App 深色视觉 token、发现/媒体搜索/资源搜索 SSE/详情/订阅/下载/站点/插件/设置/消息/用户/媒体库/日历/社区/工作流/诊断页面；原生插件表单与页面渲染；纯文本智能体；明确无在线播放、无上传。
- v2.9.6：智能助手权限改为读取 MoviePilot 用户管理统一的 `permissions.agent`（保留插件 `/check` 回退）。
- v2.9.5：网关/设备实时在线状态；在线检测与站点列表刷新。
- v2.9.4：界面/稳定性优化。
- v2.9.3：主题、毛玻璃、订阅消息授权体验优化。
- v2.9.x 早期：多 NAS 站点上线状态、绑定安全码、网关管理页、会话续接。
- 历史见仓库 `CHANGELOG.md`。

## 与直连版区别

| 项目 | 公共版（本仓库） | 直连版（`moviepilot-agent-miniapp`） |
| --- | --- | --- |
| 首屏 | 绑定 NAS / 站点列表 | MoviePilot 登录页 |
| 连接 | Relay Gateway 中转（端到端加密） | 直连 MoviePilot |
| NAS 公网 | 不需要 | 需要 HTTPS 可达 |
| 多 NAS | 支持 | 单地址（`baseUrl`） |
| 网关管理 | 有 | 无 |
| 配套插件 | `AgentTrustRelayStd` / `AgentTrustRelay` | `AgentTrust` / `AgentTrustGateway` |

## 插件选择

| 你的场景 | 推荐插件 | 说明 |
| --- | --- | --- |
| 不想自己搭网关服务器 | `AgentTrustRelay` 微信互联网关版 | 插件内置 Relay Gateway（可开关），可选 ESA 自动配置/证书 |
| 已有公网网关/服务器 | `AgentTrustRelayStd` 微信互联标准版 | 出站 WSS 连接外部 Gateway |
