// 登录页：使用 MoviePilot 现有账号登录，成功后进入聊天页
// 共享版：先经网关/端到端加密通道登录所选 NAS 的 MP 账号
const config = require('../../utils/config');
const auth = require('../../utils/auth');
const relay = require('../../utils/relay');
const themeUtil = require('../../utils/theme');
const mp = require('../../utils/mp');

// 本机记住账号密码（只存在这台手机的小程序本地缓存）
const KEY_REMEMBER = 'mp_login_remember';

Page({
  data: {
    username: '',
    password: '',
    otp: '',
    needOtp: false,
    remember: false,
    loading: false,
    error: '',
    relaySite: '',
    night: true,
    theme: 'night',
    themeStyle: '',
    mpStyle: ''
  },

  onLoad() {
    this.themeCfg = themeUtil.load();
    themeUtil.applyToPage(this);
    mp.applyPage(this);
    themeUtil.hookSystem(this);
    if (relay.isRelayMode()) {
      const site = relay.currentSite();
      if (!site) {
        wx.reLaunch({ url: '/pages/relay/relay' });
        return;
      }
      this.setData({ relaySite: site.name || site.site_id });
      if (auth.getToken()) {
        wx.switchTab({ url: '/pages/discover/discover' });
        return;
      }
    } else if (auth.getToken()) {
      // 已有登录态时直接进入聊天页
      wx.switchTab({ url: '/pages/discover/discover' });
      return;
    }
    this.restoreRemembered();
  },

  restoreRemembered() {
    try {
      const saved = wx.getStorageSync(KEY_REMEMBER) || null;
      if (saved && saved.username) {
        this.setData({
          username: saved.username,
          password: saved.password || '',
          remember: true
        });
      }
    } catch (e) {
      // 忽略读取失败
    }
  },

  applyTheme() {
    themeUtil.applyToPage(this);
    mp.applyPage(this);
  },

  onSwitchNas() {
    wx.reLaunch({ url: '/pages/relay/relay' });
  },

  onUsernameInput(e) {
    this.setData({ username: e.detail.value, error: '' });
  },

  onPasswordInput(e) {
    this.setData({ password: e.detail.value, error: '' });
  },

  onOtpInput(e) {
    this.setData({ otp: String(e.detail.value || '').replace(/\s+/g, ''), error: '' });
  },

  onRememberChange(e) {
    const checked = !!(e && e.detail && e.detail.value);
    this.setData({ remember: checked });
    if (!checked) this.clearRemembered();
  },

  rememberCredentials(username, password) {
    try {
      wx.setStorageSync(KEY_REMEMBER, { username, password });
    } catch (e) {
      // 忽略写入失败
    }
  },

  clearRemembered() {
    try {
      wx.removeStorageSync(KEY_REMEMBER);
    } catch (e) {
      // 忽略
    }
  },

  applyLoginResponse(res, username, password) {
    const statusCode = res.statusCode;
    const body = res.body || {};
    if (statusCode === 200 && body.access_token) {
      const user = {
        user_id: body.user_id,
        user_name: body.user_name || username,
        super_user: !!body.super_user,
        avatar: body.avatar || '',
        level: body.level || 0
      };
      if (relay.isRelayMode()) relay.saveMpAuth(body.access_token, user);
      else auth.setAuth(body.access_token, user);
      if (this.data.remember) this.rememberCredentials(username, password);
      else this.clearRemembered();
      wx.switchTab({ url: '/pages/discover/discover' });
      return;
    }
    const mfa = body.data && Array.isArray(body.data.mfa_methods) ? body.data.mfa_methods : null;
    if (statusCode === 401 && mfa && mfa.length) {
      this.setData({ loading: false, needOtp: true, error: '该账号已启用动态口令（OTP），请输入 6 位验证码' });
      return;
    }
    let message = '登录失败，请检查账号和密码';
    if (body.detail) {
      message = typeof body.detail === 'string' ? body.detail : (body.detail.message || message);
    } else if (body.message) {
      message = body.message;
    }
    if (this.data.otp && message === '用户名或密码错误') message = '用户名、密码或动态验证码错误，请使用最新验证码重试';
    this.setData({ loading: false, error: message });
  },

  onSubmit(e) {
    // 同时兼容 form 提交值和页面 data（iOS 自动填充/系统快捷输入可能只写入原生输入框）
    const detail = (e && e.detail && e.detail.value) || {};
    const username = String(detail.username !== undefined && detail.username !== '' ? detail.username : (this.data.username || '')).trim();
    const password = String(detail.password !== undefined && detail.password !== '' ? detail.password : (this.data.password || ''));
    if (!username || !password) {
      this.setData({ error: '请输入账号和密码' });
      return;
    }
    if (this.data.loading) return;
    const otp = String(this.data.otp || '').replace(/\s+/g, '');
    if (otp && !/^\d{6}$/.test(otp)) { this.setData({ error: '请输入 6 位数字动态验证码' }); return; }
    this.setData({ loading: true, error: '', username, password });
    const body = 'username=' + encodeURIComponent(username) + '&password=' + encodeURIComponent(password) + '&otp_password=' + encodeURIComponent(otp);
    if (relay.isRelayMode()) {
      relay.request({
        url: '/api/v1/login/access-token',
        method: 'POST',
        header: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: body,
        timeout: 30000
      })
        .then((res) => this.applyLoginResponse(res, username, password))
        .catch((err) => {
          this.setData({ loading: false, error: (err && err.message) || '网关网络错误，请稍后重试' });
        });
      return;
    }
    wx.request({
      url: config.baseUrl + '/api/v1/login/access-token',
      method: 'POST',
      header: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: body,
      timeout: 30000,
      success: (res) => {
        this.applyLoginResponse({ statusCode: res.statusCode, body: res.data || {} }, username, password);
      },
      fail: (err) => {
        this.setData({ loading: false, error: '网络错误：' + ((err && err.errMsg) || '请稍后重试') });
      }
    });
  }
});
