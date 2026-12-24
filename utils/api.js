// MoviePilot API 请求封装：自动附带用户 token，统一处理 401 与 {success, message, data} 信封
// 若配置了 config.relayBaseUrl（共享版方案 C），请求会封装成端到端加密信封发给网关，明文只在 NAS 与小程序之间。
const config = require('./config');
const auth = require('./auth');
const relay = require('./relay');

function toLogin() {
  auth.clearAuth();
  if (relay.isRelayMode()) {
    wx.reLaunch({ url: '/pages/login/login' });
    return;
  }
  wx.reLaunch({ url: '/pages/login/login' });
}

function handleResponse(statusCode, body, resolve, reject) {
  if (statusCode === 401) {
    toLogin();
    reject(new Error('登录已过期，请重新登录'));
    return;
  }
  if (statusCode >= 400) {
    const msg = (body && (body.message || (body.detail && (body.detail.message || body.detail)))) || ('请求失败（' + statusCode + '）');
    reject(new Error(typeof msg === 'string' ? msg : '请求失败'));
    return;
  }
  if (body && body.success === false) {
    reject(new Error(body.message || '请求失败'));
    return;
  }
  if (body && typeof body === 'object' && Object.prototype.hasOwnProperty.call(body, 'data')) {
    resolve(body.data);
    return;
  }
  resolve(body);
}

const RELAY_PLUGIN_IDS = ['AgentTrustRelay', 'AgentTrustRelayStd'];

function currentPluginId() {
  try {
    const site = relay.currentSite();
    const id = site && site.plugin_id ? String(site.plugin_id).trim() : '';
    if (id && /^[A-Za-z0-9_]+$/.test(id)) return id;
  } catch (e) { /* ignore */ }
  return 'AgentTrustRelay';
}

function rewritePluginUrl(url) {
  const text = String(url || '');
  const m = /^\/api\/v1\/plugin\/([^\/?]+)(.*)$/.exec(text);
  if (!m) return text;
  const pluginId = m[1];
  if (RELAY_PLUGIN_IDS.indexOf(pluginId) < 0 && pluginId !== currentPluginId()) return text;
  return '/api/v1/plugin/' + currentPluginId() + m[2];
}

function alternatePluginUrl(url) {
  const m = /^\/api\/v1\/plugin\/([^\/?]+)(.*)$/.exec(String(url || ''));
  if (!m) return '';
  const alt = m[1] === 'AgentTrustRelay' ? 'AgentTrustRelayStd' : (m[1] === 'AgentTrustRelayStd' ? 'AgentTrustRelay' : '');
  return alt ? '/api/v1/plugin/' + alt + m[2] : '';
}

function rawRequest(options) {
  if (relay.isRelayMode() && relay.currentSite() && auth.getToken()) {
    return relay.request(options).then((res) => ({ statusCode: res.statusCode, body: res.body }));
  }
  return new Promise((resolve, reject) => {
    const token = auth.getToken();
    const header = Object.assign({ 'Content-Type': 'application/json' }, options.header || {});
    if (token) {
      header.Authorization = 'Bearer ' + token;
    }
    wx.request({
      url: config.baseUrl + options.url,
      method: options.method || 'GET',
      data: options.data,
      header,
      timeout: options.timeout || 30000,
      success(res) {
        resolve({ statusCode: res.statusCode, body: res.data });
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || '网络错误'));
      }
    });
  });
}

function unwrap(res) {
  return new Promise((resolve, reject) => handleResponse(res.statusCode, res.body, resolve, reject));
}

function request(options) {
  const opts = Object.assign({}, options || {});
  opts.url = rewritePluginUrl(opts.url);
  return rawRequest(opts).then((res) => {
    const alt = alternatePluginUrl(opts.url);
    let hasExplicitPlugin = false;
    try {
      const site = relay.currentSite();
      hasExplicitPlugin = !!(site && site.plugin_id);
    } catch (e) { hasExplicitPlugin = false; }
    if (res.statusCode === 404 && alt && !hasExplicitPlugin) {
      return rawRequest(Object.assign({}, opts, { url: alt })).then(unwrap);
    }
    return unwrap(res);
  });
}

module.exports = { request };
