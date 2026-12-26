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

function handleResponse(statusCode, body, resolve, reject, opts) {
  if (statusCode === 401) {
    const detail = body && (body.message || body.detail || '');
    const resourceErr = /resource token|resource_token|资源令牌|资源Cookie/i.test(String(detail || ''));
    if ((opts && opts.noAuthRedirect) || resourceErr) {
      const e = new Error(resourceErr ? '该接口需要 MoviePilot 网页端资源登录态，请更新插件后重试' : '当前接口需要网页端资源登录态，请更新插件后重试');
      e.statusCode = statusCode; reject(e); return;
    }
    toLogin();
    const e = new Error('登录已过期，请重新登录'); e.statusCode = statusCode; reject(e);
    return;
  }
  if (statusCode >= 400) {
    const msg = (body && (body.message || (body.detail && (body.detail.message || body.detail)))) || ('请求失败（' + statusCode + '）');
    const e = new Error(typeof msg === 'string' ? msg : '请求失败'); e.statusCode = statusCode; reject(e);
    return;
  }
  if (body && body.success === false) {
    const e = new Error(body.message || '请求失败'); e.statusCode = statusCode; reject(e);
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

function unwrap(res, opts) {
  return new Promise((resolve, reject) => handleResponse(res.statusCode, res.body, resolve, reject, opts));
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
      return rawRequest(Object.assign({}, opts, { url: alt })).then((r) => unwrap(r, opts));
    }
    return unwrap(res, opts);
  });
}

function requestRaw(options) {
  const opts = Object.assign({}, options || {});
  opts.url = rewritePluginUrl(opts.url);
  if (relay.isRelayMode() && relay.currentSite() && auth.getToken()) {
    return relay.requestRaw(opts).then((res) => {
      if (res.statusCode === 401) {
        if (opts.noAuthRedirect) { const e = new Error('请更新插件后重试'); e.statusCode = 401; throw e; }
        toLogin();
        throw new Error('登录已过期，请重新登录');
      }
      if (res.statusCode >= 400) {
        let msg = '请求失败（' + res.statusCode + '）';
        try {
          const text = relay.utf8Decode(res.bytes || new Uint8Array(0));
          const body = JSON.parse(text);
          msg = body.message || body.detail || msg;
        } catch (e) { /* ignore */ }
        throw new Error(typeof msg === 'string' ? msg : '请求失败');
      }
      return { statusCode: res.statusCode, headers: res.headers || {}, bytes: res.bytes || new Uint8Array(0) };
    });
  }
  return new Promise((resolve, reject) => {
    wx.request({
      url: config.baseUrl + opts.url,
      method: opts.method || 'GET',
      header: Object.assign({ Authorization: auth.getToken() ? 'Bearer ' + auth.getToken() : '' }, opts.header || {}),
      responseType: 'arraybuffer',
      success(res) {
        if (res.statusCode >= 400) { reject(new Error('请求失败（' + res.statusCode + '）')); return; }
        resolve({ statusCode: res.statusCode, headers: res.header || {}, bytes: new Uint8Array(res.data) });
      },
      fail(err) { reject(new Error((err && err.errMsg) || '网络错误')); }
    });
  });
}

function stream(options, handlers) {
  const opts = Object.assign({}, options || {});
  opts.url = rewritePluginUrl(opts.url);
  const header = Object.assign({ Accept: 'text/event-stream' }, opts.header || {});
  opts.header = header;
  return relay.stream(opts, handlers || {});
}

function buildQuery(params) {
  const parts = [];
  Object.keys(params || {}).forEach((key) => {
    const value = params[key];
    if (value === undefined || value === null || value === '') return;
    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
  });
  return parts.join('&');
}

function get(url, params, options) {
  const q = buildQuery(params);
  return request(Object.assign({ url: q ? url + (url.indexOf('?') >= 0 ? '&' : '?') + q : url, method: 'GET' }, options || {}));
}
function post(url, data, options) { return request(Object.assign({ url, method: 'POST', data: data === undefined ? {} : data }, options || {})); }
function put(url, data, options) { return request(Object.assign({ url, method: 'PUT', data: data === undefined ? {} : data }, options || {})); }
function del(url, data, options) { return request(Object.assign({ url, method: 'DELETE', data }, options || {})); }

module.exports = { request, requestRaw, stream, get, post, put, del, buildQuery, rawRequest };
