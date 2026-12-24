// 共享版入口：微信登录 → 只显示本微信号绑定的 NAS → 选择站点 → MP 账号登录
const relay = require('../../utils/relay');
const auth = require('../../utils/auth');
const api = require('../../utils/api');
const config = require('../../utils/config');
const themeUtil = require('../../utils/theme');

const PUSH_QUOTA_MAX = 200;

function hostOf(url) {
  const text = String(url || '').trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  if (!text) return '';
  return text.split('/')[0].replace(/:443$/, '');
}

Page({
  data: {
    loading: true,
    error: '',
    sites: [],
    busy: false,
    activeSiteId: '',
    relayEnabled: false,
    gatewayBase: '',
    gatewayHost: '',
    adminUrl: '',
    theme: 'light',
    themeStyle: '',
    customizerOpen: false,
    cfgMode: 'light',
    cfgPrimary: '#8D51F9',
    palette: themeUtil.PALETTE,
    pushQuota: 0,
    pushReady: false
  },

  onShow() {
    if (!relay.isRelayMode()) {
      wx.reLaunch({ url: '/pages/login/login' });
      return;
    }
    this.setData({ relayEnabled: true });
    this.initTheme();
    this.loadSites();
    this.startPushTimer();
  },

  onHide() {
    this.stopPushTimer();
  },

  onUnload() {
    this.stopPushTimer();
  },

  startPushTimer() {
    if (this.pushStatusTimer) return;
    this.pushStatusTimer = setInterval(() => {
      if (auth.getToken()) this.refreshPushStatus();
    }, 20000);
  },

  stopPushTimer() {
    if (this.pushStatusTimer) {
      clearInterval(this.pushStatusTimer);
      this.pushStatusTimer = null;
    }
  },

  onRelayPageTap() {
    const site = relay.currentSite();
    if (!site || !auth.getToken() || !this.data.pushReady) return;
    if (Number(this.data.pushQuota || 0) >= PUSH_QUOTA_MAX) return;
    if (this._pushBusy) return;
    if (!this.pushAlways && this._autoTapAttempted) return;
    if (!this.pushAlways) this._autoTapAttempted = true;
    this.requestPushSubscription(true);
  },

  loadSites() {
    this.setData({ loading: true, error: '' });
    relay.bootstrap()
      .then((res) => {
        const active = relay.currentSite();
        const sites = (res && res.sites) || [];
        const base = (active && active.gateway_base) || (sites[0] && sites[0].gateway_base) || relay.gatewayBases()[0] || '';
        this.setData({
          loading: false,
          sites,
          error: '',
          activeSiteId: active ? active.site_id : '',
          gatewayBase: base,
          gatewayHost: hostOf(base),
          adminUrl: base ? relay.gatewayAdminUrl(base) : ''
        });
        this.refreshPushStatus();
      })
      .catch((err) => {
        this.setData({ loading: false, error: (err && err.message) || '连接网关失败', sites: [] });
      });
  },

  onRefresh() {
    if (this.data.busy) return;
    this.loadSites();
  },

  onSelectSite(e) {
    const siteId = e.currentTarget.dataset.id;
    if (!siteId || this.data.busy) return;
    try {
      relay.selectSite(siteId);
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '选择站点失败', icon: 'none' });
      return;
    }
    const site = relay.currentSite();
    const base = (site && site.gateway_base) || relay.gatewayBaseForSite(siteId) || '';
    this.setData({
      activeSiteId: siteId,
      gatewayBase: base,
      gatewayHost: hostOf(base),
      adminUrl: base ? relay.gatewayAdminUrl(base) : ''
    });
    this.refreshPushStatus();
    wx.showToast({ title: '已选择，点击「进入当前 NAS」', icon: 'none' });
  },

  onGoManage() {
    const base = this.data.gatewayBase || relay.relayBase() || relay.gatewayBases()[0] || '';
    if (!base) {
      wx.showModal({ title: '网关地址未知', content: '请先扫描绑定二维码连接一个网关。', showCancel: false });
      return;
    }
    wx.navigateTo({ url: '/pages/gateway/gateway?base=' + encodeURIComponent(base) });
  },

  onUnbindSite(e) {
    const ds = (e && e.currentTarget && e.currentTarget.dataset) || {};
    const siteId = ds.id;
    const name = ds.name || siteId;
    if (!siteId || this.data.busy) return;
    wx.showModal({
      title: '解绑 NAS',
      content: '确定解绑「' + name + '」吗？\n解绑后需要重新扫码才能再次访问这台 NAS。',
      confirmText: '解绑',
      confirmColor: '#C0392B',
      success: (res) => {
        if (!res.confirm) return;
        this.setData({ busy: true });
        relay.unbindSite(siteId)
          .then(() => {
            wx.showToast({ title: '已解绑', icon: 'success' });
            this.setData({ busy: false });
            this.loadSites();
          })
          .catch((err) => {
            this.setData({ busy: false });
            wx.showToast({ title: (err && err.message) || '解绑失败', icon: 'none' });
          });
      }
    });
  },

  onGoLogin() {
    if (auth.getToken()) wx.reLaunch({ url: '/pages/chat/chat' });
    else wx.reLaunch({ url: '/pages/login/login' });
  },

  onBindNas() {
    if (this.data.busy) return;
    wx.scanCode({
      onlyFromCamera: false,
      scanType: ['qrCode'],
      success: (res) => {
        let payload = null;
        try {
          payload = relay.parseScanPayload(res.result);
        } catch (err) {
          wx.showToast({ title: (err && err.message) || '二维码无法识别', icon: 'none' });
          return;
        }
        const token = payload.token;
        const base = payload.gateway_base;
        this.setData({ busy: true });
        relay.pairPreview(token, base)
          .then((info) => {
            this.setData({ busy: false });
            wx.showModal({
              title: '绑定 NAS',
              content: '站点：' + (info.name || info.site_id) +
                '\n网关：' + hostOf(base) +
                '\n本次安全码：' + (info.confirm_code || '-') +
                '\n\n请确认本次安全码与 MoviePilot 插件页面显示的安全码一致，然后点「确认绑定」。',
              confirmText: '确认绑定',
              cancelText: '取消',
              success: (choice) => {
                if (!choice.confirm) return;
                this.completeBind(token, base);
              }
            });
          })
          .catch((err) => {
            this.setData({ busy: false });
            wx.showModal({ title: '二维码无效', content: (err && err.message) || '二维码已过期，请刷新插件页面重新生成', showCancel: false });
          });
      },
      fail: () => {}
    });
  },

  completeBind(token, base) {
    this.setData({ busy: true });
    relay.completePair(token, base)
      .then((site) => {
        wx.showToast({ title: '绑定成功', icon: 'success' });
        return relay.bootstrap().then((res) => {
          const sites = (res && res.sites) || [];
          const active = relay.currentSite();
          const gb = (active && active.gateway_base) || (site && site.gateway_base) || base || '';
          this.setData({
            busy: false,
            loading: false,
            sites,
            error: '',
            activeSiteId: active ? active.site_id : (site ? site.site_id : this.data.activeSiteId),
            gatewayBase: gb,
            gatewayHost: hostOf(gb),
            adminUrl: gb ? relay.gatewayAdminUrl(gb) : ''
          });
        });
      })
      .catch((err) => {
        this.setData({ busy: false });
        wx.showToast({ title: (err && err.message) || '绑定失败', icon: 'none' });
      });
  },

  initTheme() {
    this.themeCfg = themeUtil.load();
    this.applyTheme();
    themeUtil.hookSystem(this);
  },

  applyTheme() {
    themeUtil.applyToPage(this);
  },

  onOpenCustomizer() {
    this.setData({
      customizerOpen: true,
      cfgMode: (this.themeCfg && this.themeCfg.mode) || 'light',
      cfgPrimary: (this.themeCfg && this.themeCfg.primary) || '#8D51F9',
      palette: themeUtil.PALETTE
    });
  },

  onCloseCustomizer() {
    this.setData({ customizerOpen: false });
  },

  noop() {},

  onPickMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (!mode) return;
    if (!this.themeCfg) this.themeCfg = themeUtil.load();
    this.themeCfg.mode = mode;
    this.themeCfg = themeUtil.save(this.themeCfg);
    this.applyTheme();
  },

  onPickColor(e) {
    const color = themeUtil.normalizeHex(e.currentTarget.dataset.color);
    if (!color) return;
    if (!this.themeCfg) this.themeCfg = themeUtil.load();
    this.themeCfg.primary = color;
    this.themeCfg = themeUtil.save(this.themeCfg);
    this.applyTheme();
  },

  refreshPushStatus() {
    const site = relay.currentSite();
    if (!site || !auth.getToken()) {
      this.setData({ pushQuota: 0, pushReady: false });
      return;
    }
    api.request({ url: '/api/v1/plugin/AgentTrustRelay/wx/status', method: 'GET' })
      .then((data) => {
        if (!data) return;
        this.setData({ pushQuota: Number(data.quota) || 0, pushReady: !!data.push_ready });
        this.checkPushAlways();
        if (!data.bound) this.bindWechat();
      })
      .catch(() => {});
  },

  bindWechat() {
    if (this._wxBound) return;
    this._wxBound = true;
    wx.login({
      success: (res) => {
        const code = (res && res.code) || '';
        if (!code) return;
        api.request({ url: '/api/v1/plugin/AgentTrustRelay/wx/bind', method: 'POST', data: { code } })
          .catch(() => {});
      }
    });
  },

  checkPushAlways() {
    if (typeof wx.getSetting !== 'function') return;
    try {
      wx.getSetting({
        withSubscriptions: true,
        success: (res) => {
          const sub = (res && res.subscriptionsSetting) || {};
          const items = sub.itemSettings || {};
          const tmpl = String(config.subscribeTemplateId || 'YOUR_SUBSCRIBE_TEMPLATE_ID');
          this.pushAlways = sub.mainSwitch !== false && items[tmpl] === 'accept';
        },
        fail: () => {}
      });
    } catch (e) { /* ignore */ }
  },

  onEnablePush() {
    const site = relay.currentSite();
    if (!site || !auth.getToken()) {
      wx.showToast({ title: '请先选择并进入 NAS 登录', icon: 'none' });
      return;
    }
    if (typeof wx.requestSubscribeMessage !== 'function') {
      wx.showToast({ title: '当前微信版本不支持订阅消息', icon: 'none' });
      return;
    }
    if (!this.data.pushReady) {
      this.refreshPushStatus();
      wx.showToast({ title: '正在刷新通知状态，请稍后再点', icon: 'none' });
      return;
    }
    this.checkPushAlways();
    this.requestPushSubscription(false);
  },

  requestPushSubscription(auto) {
    if (!this.data.pushReady || typeof wx.requestSubscribeMessage !== 'function') return;
    if (this._pushBusy) return;
    const quota = Number(this.data.pushQuota || 0);
    if (quota >= PUSH_QUOTA_MAX) {
      if (!auto) wx.showToast({ title: '提醒次数已满（上限 200）', icon: 'none' });
      return;
    }
    const tmpl = String(config.subscribeTemplateId || 'YOUR_SUBSCRIBE_TEMPLATE_ID');
    this._pushBusy = true;
    wx.requestSubscribeMessage({
      tmplIds: [tmpl],
      success: (res) => {
        this._pushBusy = false;
        const status = res && res[tmpl];
        if (status === 'accept' || status === 'acceptWithAlert' || status === 'acceptWithAudio') {
          this.setData({ pushQuota: Math.min(PUSH_QUOTA_MAX, Number(this.data.pushQuota || 0) + 1) });
          api.request({ url: '/api/v1/plugin/AgentTrustRelay/wx/quota', method: 'POST', data: { count: 1 } })
            .then((data) => {
              const latest = Number((data && data.quota) || 0);
              if (latest > Number(this.data.pushQuota || 0)) this.setData({ pushQuota: Math.min(PUSH_QUOTA_MAX, latest) });
            })
            .catch(() => {});
          if (!auto) wx.showToast({ title: '微信提醒 +1，共 ' + this.data.pushQuota + ' 条', icon: 'none' });
          if (auto && !this.pushAlways) {
            setTimeout(() => this.checkPushAlways(), 300);
            wx.showToast({ title: '已开启 1 次提醒；勾选「总是保持以上选择」后每次点击自动 +1', icon: 'none', duration: 3000 });
          }
        } else if (!auto) {
          wx.showToast({ title: '未授权', icon: 'none' });
        }
      },
      fail: () => {
        this._pushBusy = false;
        if (!auto) wx.showToast({ title: '未授权', icon: 'none' });
      }
    });
  }
});
