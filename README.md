# MP小程序公共版

<p align="center">微信小程序 × MoviePilot v3 中转版：通过 Relay Gateway 端到端加密连接家里的 MoviePilot，NAS 无需公网 IP；支持多 NAS 绑定、扫码配对、网关管理，功能覆盖聊天/智能体、站点、插件与系统管理。</p>

## 定位

- **MP小程序公共版**：同一套小程序可服务多个 MoviePilot 站点（多个 NAS），每个站点通过 Relay Gateway 连接。
- 配套 MoviePilot 插件：
  - 「微信互联标准版」`AgentTrustRelayStd`（外部 Relay Gateway）；
  - 「微信互联网关版」`AgentTrustRelay`（插件内置 Relay Gateway，可开关；可选 ESA 自动配置/证书）。
- 需要直接登录 MoviePilot、不经过网关时，使用「MP小程序直连版」（仓库 `moviepilot-agent-miniapp`）。

当前版本：**2.9.6**。

## 功能特性

- 绑定 NAS：扫描插件页二维码、核对安全码、确认绑定；站点列表展示实时在线状态（设备名、最后在线、绑定上限、解绑）。
- 登录 MoviePilot：账号密码登录（端到端加密传输，Gateway 看不到明文）；本机记住账号密码可开关；修改密码/切换账号/退出。
- 智能体对话：SSE 流式输出、会话续接、停止任务、选择卡片；管理员/授信用户可用。
- 传统模式：片名搜索 → 订阅卡片 → 订阅。
- 功能面板：我的订阅、我的下载、入库记录、订阅管理、下载管理、站点状态、站点签到、保号查询、网络状态、插件管理、MP 设置、系统状态（按身份显示）。
- 微信订阅消息推送：授权额度自动补充（上限 200）、订阅成功/开始下载/入库完成提醒。
- 网关管理原生页面：站点授权、管理员登录、小程序配置、Hub 配置等。
- 主题：12 色主题色板 + 日间/夜间/跟随系统、全局毛玻璃风格。
- 已移除绑定/配对端到端加密协议细节对文档的要求（但协议本身保留，详见 `docs/architecture.md`）。

## 安装教程

1. 在 MoviePilot 安装插件（推荐通过插件市场索引 `https://github.com/chendouzi111/MoviePilot-Plugins`）：
   - `AgentTrustRelay`（微信互联网关版，内置网关）或 `AgentTrustRelayStd`（微信互联标准版，需外部 Relay Gateway）。
2. 导入本仓库到微信开发者工具，修改 `utils/config.js`：
   - `baseUrl`：Relay Gateway 或「微信互联网关版」插件公开地址（如 `https://relay.example.com` 或 `https://mp.example.com/api/v1/plugin/AgentTrustRelay`）；
   - `subscribeTemplateId`：订阅消息模板 ID（与插件/Gateway 配置一致）。
3. 微信公众平台添加 request 合法域名（该 HTTPS 域名），上传代码、设为体验版/正式版。
4. 打开小程序 → 绑定 NAS（扫描插件页二维码）→ 选择站点 → 登录 MoviePilot。

详细步骤：[docs/install.md](docs/install.md)、[docs/custom-miniapp.md](docs/custom-miniapp.md)。

## 使用教程

1. 绑定 NAS：插件页生成二维码（120 秒有效）与随机安全码；小程序扫码核对后确认。
2. 站点列表：显示每个 NAS 在线状态；点击进入登录；长按/按钮解绑。
3. 登录后使用聊天页功能面板（见上）；身份胶囊可改密码/切换/退出。
4. 微信订阅消息：在首页/订阅时授权；后台自动推送通知。
5. 网关管理：站点列表页「网关管理」进入原生页面（管理员登录、站点授权、小程序配置、Hub）。

详细步骤：[docs/usage.md](docs/usage.md)。

## 接口文档

- 小程序调用的 Gateway API 与端到端加密协议：[docs/api.md](docs/api.md)
- 配套插件 API 见对应插件仓库 `docs/api.md`（`moviepilot-agenttrust-relay`、`moviepilot-agenttrust-relay-allinone`）

## 项目架构

```text
MP小程序公共版 ──HTTPS(常用请求) / 端到端加密信封(RPC/流式)──▶ Relay Gateway
                                                               ▲ WSS 出站(端到端加密)
                                                               │
                                                     NAS 插件连接器 ──▶ MoviePilot 3000
```

```text
pages/
├─ relay/     首屏：输入/选择网关、绑定 NAS、站点列表、进入登录、网关管理入口
├─ login/     MoviePilot 登录
├─ chat/      聊天 + 功能卡片 + 智能体 + 主题
└─ gateway/   网关管理原生页（管理员/站点授权/配置）
utils/
├─ config.js  baseUrl、订阅模板 ID
├─ relay.js   端到端加密传输层（X25519 + NaCl box + 流式）
├─ api.js     请求封装（自动识别独立网关/插件版网关、401 处理）
└─ theme.js   全局主题
```

详细架构与加密协议：[docs/architecture.md](docs/architecture.md)。

## 版本历史

- **v2.9.6（当前）**：智能助手权限改为读取 MoviePilot 用户管理统一的 `permissions.agent`（保留插件 `/check` 回退）。
- v2.9.5：网关/设备实时在线状态；在线检测与站点列表刷新。
- v2.9.4：登录页/聊天页多处界面与稳定性优化。
- v2.9.3：主题与毛玻璃样式统一；微信订阅消息授权体验优化。
- v2.9.x 早期：多 NAS 站点上线状态、绑定安全码、网关管理页、会话续接等。
- 历史版本详见 `CHANGELOG.md`。

## 与直连版区别

| 项目 | 公共版（本仓库） | 直连版（`moviepilot-agent-miniapp`） |
| --- | --- | --- |
| 首屏 | 绑定 NAS / 站点列表 | MoviePilot 登录页 |
| 连接 | Relay Gateway 端到端加密中转 | 小程序直接访问 MoviePilot |
| NAS 需公网 | 否 | 需 HTTPS 可达（可用 ESA） |
| 网关管理页 | 有 | 无 |
| 配套插件 | 微信互联标准版 / 微信互联网关版 | 微信直连标准版 / 微信直连网关版 |

## 隐私与安全

- 设备 X25519 私钥只存小程序本地；Gateway 只转发密文，不保存明文账号密码/JWT/聊天内容。
- 登录凭据只用于向 NAS 换取 JWT；JWT 只存小程序本地。
- 仓库脱敏：`utils/config.js` 为占位示例；不含真实域名/AppID/模板 ID/密钥。

## 许可证

MIT（以 LICENSE 为准）。
