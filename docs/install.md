# 安装教程（MP小程序公共版）

## 1. 准备

- 一台可公网访问的 Relay Gateway（若使用「微信互联网关版」，直接用插件地址即可，无需单独服务器）。
- MoviePilot v3 插件：`AgentTrustRelay`（推荐，插件内嵌网关）或 `AgentTrustRelayStd` + 外部 Gateway。
- 中心服务 Hub（必须）：在 Hub 管理页配置微信小程序 AppID、AppSecret、订阅消息模板 ID。

## 2. 部署 Gateway（按所选插件）

### 2.1 插件内嵌网关（AgentTrustRelay，推荐）

1. 安装「微信互联网关版」插件并按仓库文档启用内嵌网关。
2. 确认插件公开地址：`https://<插件域名>/api/v1/plugin/AgentTrustRelay`（小程序请求会经插件代理到内嵌网关）。
3. 打开内嵌网关管理页，填写 Hub 地址、Gateway ID、Gateway Secret（必须）；小程序 AppID/AppSecret/模板 ID 只在 Hub 管理页配置。

### 2.2 独立 Gateway（AgentTrustRelayStd）

独立 Gateway 部署见 `moviepilot-relay-gateway` 仓库：按文档启动 Gateway，并在网关管理页配置 Hub 地址/Gateway ID/Gateway Secret（必须）；小程序 AppID/AppSecret/模板 ID 只在 Hub 管理页配置。Nginx 反代 `/api/relay/` 与 WebSocket `/api/relay/connector/ws`，确认 `/api/relay/healthz` 正常。

## 3. 配置小程序

1. 导入本仓库到微信开发者工具。
2. 修改 `utils/config.js`：
   ```js
   module.exports = {
     baseUrl: 'https://relay.example.com',                 // 独立网关
     // 或：baseUrl: 'https://mp.example.com/api/v1/plugin/AgentTrustRelay', // 插件内嵌网关
     subscribeTemplateId: '你的订阅消息模板ID'
   };
   ```
3. 微信公众平台 → 开发管理 → 开发设置 → 服务器域名：把 `baseUrl` 域名加入 **request 合法域名**。
4. 上传代码并设为体验版/正式版（个人主体未备案只能发布体验版，详见 `docs/deploy.md`）。

## 4. 首次绑定

1. 打开 MoviePilot 插件页 → 确认网关连接正常 → 显示绑定二维码与安全码。
2. 打开小程序 →「扫描二维码」或「手动输入」→ 核对本次安全码 → 确认绑定。
3. 站点列表出现 NAS → 登录 MoviePilot 账号开始使用。

## 5. 验证

- `GET <baseUrl>/api/relay/healthz` 返回 `ok:true` 且 `sites_online≥1`。
- 小程序站点列表显示在线状态；扫码绑定成功。
- 登录 MoviePilot 后功能面板按身份显示，管理员/授信用户可进入智能体。
