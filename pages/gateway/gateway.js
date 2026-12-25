// 原生网关管理页：在小程序内配置 Hub、站点授权与管理员账号（小程序信息只在 Hub 配置）
const relay = require('../../utils/relay');
const themeUtil = require('../../utils/theme');

const AUTH_LABELS = ['待授权', '已授权', '已禁止'];
const AUTH_VALUES = ['pending', 'approved', 'denied'];
const USER_LABELS = ['跟随站点', '允许', '禁止'];
const USER_VALUES = ['inherit', 'approved', 'denied'];
const NEW_LABELS = ['待授权', '默认已授权'];
const NEW_VALUES = ['pending', 'approved'];

Page({
  data: {
    base: '',
    theme: 'light',
    themeStyle: '',
    configured: true,
    loggedIn: false,
    username: '',
    password: '',
    saveCreds: true,
    loginMsg: '',
    csrf: '',
    token: '',
    defaults: {
      hub_url: '', hub_gateway_id: '', hub_gateway_secret: '', public_base_url: '',
      newIndex: 0
    },
    phHubSecret: '', phBase: '',
    adminUser: '',
    currentPassword: '',
    newPassword: '',
    accountMsg: '',
    configMsg: '',
    sites: [],
    loading: false,
    authLabels: AUTH_LABELS,
    userLabels: USER_LABELS,
    newLabels: NEW_LABELS
  },

  onLoad(options) {
    let base = '';
    try { base = decodeURIComponent((options && options.base) || ''); } catch (e) { base = ''; }
    if (!base) base = relay.relayBase() || '';
    base = String(base || '').replace(/\/+$/, '');
    this.setData({ base });
    if (!base) {
      this.setData({ loginMsg: '缺少网关地址，请从绑定 NAS 页面进入' });
      return;
    }
    wx.setNavigationBarTitle({ title: '网关管理' });
    this.initTheme();
    this.restoreSavedCreds();
    this.fetchStatus();
  },

  initTheme() {
    this.themeCfg = themeUtil.load();
    this.applyTheme();
    themeUtil.hookSystem(this);
  },

  applyTheme() {
    themeUtil.applyToPage(this);
  },

  credsKey() {
    return 'mp_gw_admin_creds_' + String(this.data.base || '').replace(/[^a-zA-Z0-9]/g, '_');
  },

  restoreSavedCreds() {
    try {
      const saved = wx.getStorageSync(this.credsKey()) || null;
      if (saved && saved.username) {
        this.setData({
          username: saved.username,
          password: saved.password || '',
          saveCreds: true
        });
      }
    } catch (e) {
      // 忽略读取失败
    }
  },

  onToggleSaveCreds() {
    this.setData({ saveCreds: !this.data.saveCreds });
  },

  storeCredsIfNeeded(username, password) {
    try {
      if (this.data.saveCreds) {
        wx.setStorageSync(this.credsKey(), { username, password });
      } else {
        wx.removeStorageSync(this.credsKey());
      }
    } catch (e) {
      // 忽略存储失败
    }
  },

  api(path, method, body, withCsrf) {
    const header = { 'Content-Type': 'application/json' };
    if (this.data.token) header.Authorization = 'Bearer ' + this.data.token;
    if (withCsrf && this.data.csrf) header['X-CSRF-Token'] = this.data.csrf;
    return new Promise((resolve, reject) => {
      wx.request({
        url: this.data.base + path,
        method: method || 'GET',
        header,
        data: body || {},
        timeout: 20000,
        success: (res) => {
          const d = res.data || {};
          if (res.statusCode >= 400 || d.success === false) {
            const msg = d.detail || d.message || ('请求失败（' + res.statusCode + '）');
            const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
            err.statusCode = res.statusCode;
            reject(err);
            return;
          }
          resolve(d.data || {});
        },
        fail: (err) => reject(new Error('网络错误：' + ((err && err.errMsg) || '请稍后重试')))
      });
    });
  },

  fetchStatus() {
    this.api('/api/admin/status', 'GET').then((d) => {
      this.setData({ configured: !!d.configured });
    }).catch((err) => {
      this.setData({ loginMsg: (err && err.message) || '无法连接网关' });
    });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    const patch = {};
    patch[field] = e.detail.value;
    this.setData(patch);
  },

  onDefaultInput(e) {
    const field = e.currentTarget.dataset.field;
    const patch = {};
    patch['defaults.' + field] = e.detail.value;
    this.setData(patch);
  },

  onSiteInput(e) {
    const siteId = e.currentTarget.dataset.site;
    const field = e.currentTarget.dataset.field;
    const sites = this.data.sites.map((s) => s.site_id === siteId ? Object.assign({}, s, { [field]: e.detail.value }) : s);
    this.setData({ sites });
  },

  onNewAuthChange(e) {
    this.setData({ 'defaults.newIndex': parseInt(e.detail.value || '0', 10) });
  },

  onSiteAuthChange(e) {
    const siteId = e.currentTarget.dataset.site;
    const v = parseInt(e.detail.value || '0', 10);
    const sites = this.data.sites.map((s) => s.site_id === siteId ? Object.assign({}, s, { authIndex: v }) : s);
    this.setData({ sites });
  },

  onOwnerAuthChange(e) {
    const siteId = e.currentTarget.dataset.site;
    const v = parseInt(e.detail.value || '0', 10);
    const sites = this.data.sites.map((s) => s.site_id === siteId ? Object.assign({}, s, { ownerAuthIndex: v }) : s);
    this.setData({ sites });
  },

  onMemberAuthChange(e) {
    const siteId = e.currentTarget.dataset.site;
    const idx = parseInt(e.currentTarget.dataset.index || '0', 10);
    const v = parseInt(e.detail.value || '0', 10);
    const sites = this.data.sites.map((s) => {
      if (s.site_id !== siteId) return s;
      const members = s.members.map((m, i) => i === idx ? Object.assign({}, m, { authIndex: v }) : m);
      return Object.assign({}, s, { members });
    });
    this.setData({ sites });
  },

  onToggleSite(e) {
    const siteId = e.currentTarget.dataset.site;
    const target = (this.data.sites || []).filter((s) => s.site_id === siteId)[0];
    if (!target || !target.members || !target.members.length) return;
    const sites = this.data.sites.map((s) => s.site_id === siteId ? Object.assign({}, s, { expanded: !s.expanded }) : s);
    this.setData({ sites });
  },

  onLogin() {
    const username = String(this.data.username || '').trim();
    const password = String(this.data.password || '');
    if (!username || !password) {
      this.setData({ loginMsg: '请填写账号和密码' });
      return;
    }
    this.setData({ loading: true, loginMsg: '' });
    const path = this.data.configured ? '/api/admin/login' : '/api/admin/setup';
    this.api(path, 'POST', { username, password }).then((d) => {
      this.storeCredsIfNeeded(username, password);
      this.setData({ token: d.token || '', csrf: d.csrf || '', loggedIn: true, loading: false, password: '', loginMsg: '' });
      this.loadOverview();
    }).catch((err) => {
      this.setData({ loading: false, loginMsg: (err && err.message) || '登录失败' });
    });
  },

  onLogout() {
    this.setData({ loggedIn: false, token: '', csrf: '', sites: [], password: '' });
    this.restoreSavedCreds();
  },

  indexOf(list, value) {
    const i = list.indexOf(value);
    return i < 0 ? 0 : i;
  },

  loadOverview() {
    return this.api('/api/admin/overview', 'GET').then((d) => {
      const def = d.defaults || {};
      const old = {};
      (this.data.sites || []).forEach((s) => { old[s.site_id] = s.expanded; });
      const sites = (d.sites || []).map((s) => {
        const ms = (s.members || []).map((m) => Object.assign({}, m, { authIndex: this.indexOf(USER_VALUES, m.auth_status || 'inherit') }));
        const owner = ms.length ? ms[0] : { openid: '', auth_status: 'inherit', authIndex: 0 };
        return {
          site_id: s.site_id, name: s.name, online: !!s.online,
          max_openids: s.max_openids, default_auth: s.default_auth,
          authIndex: this.indexOf(AUTH_VALUES, s.default_auth || 'pending'),
          ownerAuthIndex: owner.authIndex,
          ownerOpenid: owner.openid,
          members: ms.slice(1),
          expanded: !!old[s.site_id]
        };
      });
      const hub = d.hub || {};
      this.setData({
        defaults: {
          hub_url: hub.url || '',
          hub_gateway_id: hub.gateway_id || '',
          hub_gateway_secret: '',
          public_base_url: def.public_base_url || '',
          newIndex: this.indexOf(NEW_VALUES, def.new_site_auth || 'pending')
        },
        phHubSecret: hub.secret_configured ? '已加密保存，留空不修改' : '未配置',
        phBase: def.public_base_url_overridden ? '已覆盖，清空并保存恢复默认' : '留空自动使用回源域名',
        adminUser: (d.admin && d.admin.username) || '',
        sites
      });
    }).catch((err) => {
      if (err && err.statusCode === 401) {
        this.setData({ loggedIn: false, loginMsg: '登录已过期，请重新登录' });
      } else {
        wx.showToast({ title: (err && err.message) || '加载失败', icon: 'none' });
      }
    });
  },

  onSaveConfig() {
    const d = this.data.defaults;
    this.setData({ configMsg: '' });
    const hubBody = {
      hub_url: String(d.hub_url || '').trim(),
      hub_gateway_id: String(d.hub_gateway_id || '').trim()
    };
    const sec = String(d.hub_gateway_secret || '').trim();
    if (sec) hubBody.hub_gateway_secret = sec;
    const settingsBody = {
      public_base_url: String(d.public_base_url || '').trim(),
      new_site_auth: NEW_VALUES[d.newIndex || 0]
    };
    this.api('/api/admin/hub', 'PUT', hubBody, true).then(() => {
      return this.api('/api/admin/settings', 'PUT', settingsBody, true);
    }).then(() => {
      this.setData({ configMsg: '已保存' });
      this.loadOverview();
    }).catch((err) => this.setData({ configMsg: (err && err.message) || '保存失败' }));
  },

  onSaveAccount() {
    const body = {
      username: String(this.data.adminUser || '').trim(),
      current_password: String(this.data.currentPassword || ''),
      new_password: String(this.data.newPassword || '')
    };
    this.setData({ accountMsg: '' });
    this.api('/api/admin/account', 'PUT', body, true).then((d) => {
      try { wx.removeStorageSync(this.credsKey()); } catch (e) { /* ignore */ }
      this.setData({ saveCreds: false, username: '', password: '' });
      wx.showModal({
        title: '已保存',
        content: d.password_changed ? '账号/密码已修改，请重新登录' : '账号已修改，请重新登录',
        showCancel: false,
        success: () => this.onLogout()
      });
    }).catch((err) => this.setData({ accountMsg: (err && err.message) || '保存失败' }));
  },

  onSaveSite(e) {
    const siteId = e.currentTarget.dataset.site;
    const site = (this.data.sites || []).filter((s) => s.site_id === siteId)[0];
    if (!site) return;
    const max = parseInt(String(site.max_openids || '1'), 10) || 1;
    this.api('/api/admin/sites/' + encodeURIComponent(siteId), 'PUT', {
      default_auth: AUTH_VALUES[site.authIndex || 0],
      max_openids: max
    }, true).then(() => {
      if (!site.ownerOpenid) return null;
      return this.api('/api/admin/sites/' + encodeURIComponent(siteId) + '/members/' + encodeURIComponent(site.ownerOpenid), 'PUT', {
        auth_status: USER_VALUES[site.ownerAuthIndex || 0]
      }, true);
    }).then(() => {
      wx.showToast({ title: '已保存', icon: 'success' });
      this.loadOverview();
    }).catch((err) => wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' }));
  },

  onSaveMember(e) {
    const siteId = e.currentTarget.dataset.site;
    const idx = parseInt(e.currentTarget.dataset.index || '0', 10);
    const site = (this.data.sites || []).filter((s) => s.site_id === siteId)[0];
    if (!site || !site.members[idx]) return;
    const m = site.members[idx];
    this.api('/api/admin/sites/' + encodeURIComponent(siteId) + '/members/' + encodeURIComponent(m.openid), 'PUT', {
      auth_status: USER_VALUES[m.authIndex || 0]
    }, true).then(() => {
      wx.showToast({ title: '已保存', icon: 'success' });
      this.loadOverview();
    }).catch((err) => wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' }));
  }
});
