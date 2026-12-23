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

function request(options) {
  // 共享版：走网关 E2E 中转（仅当已选定绑定站点且已登录 MP）
  if (relay.isRelayMode() && relay.currentSite() && auth.getToken()) {
    return relay.request(options).then((res) => new Promise((resolve, reject) => {
      handleResponse(res.statusCode, res.body, resolve, reject);
    }));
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
        handleResponse(res.statusCode, res.data, resolve, reject);
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || '网络错误'));
      }
    });
  });
}

module.exports = { request };
