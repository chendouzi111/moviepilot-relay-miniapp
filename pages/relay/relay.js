// 共享版入口：微信登录 → 只显示本微信号绑定的 NAS → 选择站点 → MP 账号登录
const relay = require('../../utils/relay');
const auth = require('../../utils/auth');
const api = require('../../utils/api');
const config = require('../../utils/config');
const themeUtil = require('../../utils/theme');
const mp = require('../../utils/mp');

const PUSH_QUOTA_MAX = 200;

function hostOf(url) {
  const text = String(url || '').trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  if (!text) return '';
  return text.split('/')[0].replace(/:443$/, '');
}

function decorateSite(site, checking, online) {
  const copy = Object.assign({}, site || {});
  copy.online = !!online;
  copy.checking = !!checking;
  copy.onlineText = checking ? '检测中…' : (online ? '在线' : '离线');
  return copy;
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
    noGateway: false,
    gatewayOnline: false,
    gatewayChecking: false,
    gatewayStatusText: '离线',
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
    this.startStatusTimer();
  },

  onHide() {
    this.stopPushTimer();
    this.stopStatusTimer();
  },

  onUnload() {
    this.stopPushTimer();
    this.stopStatusTimer();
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

  startStatusTimer() {
    if (this.statusTimer) return;
    this.statusTimer = setInterval(() => {
      if (this.data.relayEnabled) this.refreshStatuses();
    }, 20000);
  },

  stopStatusTimer() {
    if (this.statusTimer) {
      clearInterval(this.statusTimer);
      this.statusTimer = null;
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

  _storedActive() {
    try { return wx.getStorageSync('mp_relay_active') || ''; } catch (e) { return ''; }
  },

  _basesFor(sites, extra) {
    const set = {};
    const add = (value) => {
      const b = relay.safeBase(value);
      if (b) set[b] = true;
    };
    (sites || []).forEach((s) => add(s && s.gateway_base));
    add(extra);
    relay.gatewayBases().forEach(add);
    return Object.keys(set);
  },

  loadSites() {
    this._checkSeq = (this._checkSeq || 0) + 1;
    const seq = this._checkSeq;
    this._statusBusy = false;
    this._bootstrapRunning = false;
    const cached = relay.cachedSites();
    let active = null;
    try { active = relay.currentSite(); } catch (e) { active = null; }
    const stored = this._storedActive();
    const activeId = (active && active.site_id) || (stored && cached.some((s) => s.site_id === stored) ? stored : (cached[0] && cached[0].site_id) || '');
    const bases = this._basesFor(cached, active && active.gateway_base);
    const primary = relay.safeBase((active && active.gateway_base) || (cached[0] && cached[0].gateway_base) || bases[0] || '');
    const sites = cached.map((s) => decorateSite(s, true, false));
    this.setData({
      loading: cached.length === 0,
      error: '',
      sites,
      activeSiteId: activeId,
      noGateway: !bases.length,
      gatewayBase: primary,
      gatewayHost: hostOf(primary),
      adminUrl: primary ? relay.gatewayAdminUrl(primary) : '',
      gatewayChecking: !!primary,
      gatewayOnline: false,
      gatewayStatusText: primary ? '检测中…' : '离线'
    });
    if (!bases.length) {
      this.setData({ loading: false, gatewayChecking: false, noGateway: true, error: '' });
      return Promise.resolve();
    }
    return this.refreshConnections(seq, true);
  },

  refreshConnections(seq, allowBootstrap) {
    const source = (this.data.sites && this.data.sites.length) ? this.data.sites : relay.cachedSites();
    const bases = this._basesFor(source, this.data.gatewayBase);
    if (!bases.length) {
      this.setData({ loading: false, gatewayChecking: false, gatewayOnline: false, gatewayStatusText: '离线' });
      return Promise.resolve();
    }
    const primary = relay.safeBase(this.data.gatewayBase) || bases[0];
    this.setData({ gatewayChecking: true, gatewayStatusText: '检测中…' });
    return Promise.all(bases.map((b) => relay.probeGateway(b))).then((results) => {
      if (seq !== this._checkSeq) return null;
      const status = {};
      results.forEach((r) => { status[r.base] = r; });
      const primaryStatus = status[primary] || status[bases[0]] || { online: false };
      const onlineBases = results.filter((r) => r.online).map((r) => r.base);
      this._gatewayStatus = status;
      const current = source.map((s) => {
        const b = relay.safeBase(s.gateway_base || primary) || primary;
        const gw = status[b] || status[primary];
        return decorateSite(s, !!(gw && gw.online), false);
      });
      this.setData({
        gatewayChecking: false,
        gatewayOnline: !!primaryStatus.online,
        gatewayStatusText: primaryStatus.online ? '在线' : '离线',
        sites: current,
        loading: false,
        error: (allowBootstrap && !current.length && !primaryStatus.online) ? '无法连接网关，请检查网络后重试' : ''
      });
      if (!onlineBases.length) return null;
      if (!allowBootstrap) {
        this._probeSites(current, seq);
        return null;
      }
      this._bootstrapRunning = true;
      this._bootstrapSeq = seq;
      return relay.bootstrap(onlineBases).then((res) => {
        if (this._bootstrapSeq === seq) this._bootstrapRunning = false;
        if (seq !== this._checkSeq) return null;
        const fresh = (res && res.sites && res.sites.length) ? res.sites : relay.cachedSites();
        const list = fresh.map((s) => {
          const b = relay.safeBase(s.gateway_base || primary) || primary;
          const gw = status[b] || status[primary];
          return decorateSite(s, !!(gw && gw.online), false);
        });
        let activeNow = null;
        try { activeNow = relay.currentSite(); } catch (e) { activeNow = null; }
        const stored = this._storedActive();
        const activeId = (activeNow && activeNow.site_id) || (stored && list.some((s) => s.site_id === stored) ? stored : (list[0] && list[0].site_id) || '');
        let gatewayBase = this.data.gatewayBase;
        const chosen = list.filter((s) => s.site_id === activeId)[0] || list[0];
        if (!relay.safeBase(gatewayBase) && chosen) gatewayBase = relay.safeBase(chosen.gateway_base || '') || gatewayBase;
        this.setData({
          sites: list,
          loading: false,
          error: '',
          activeSiteId: activeId,
          gatewayBase,
          gatewayHost: hostOf(gatewayBase),
          adminUrl: gatewayBase ? relay.gatewayAdminUrl(gatewayBase) : ''
        });
        this._probeSites(list, seq);
        return null;
      }).catch((err) => {
        if (this._bootstrapSeq === seq) this._bootstrapRunning = false;
        if (seq !== this._checkSeq) return null;
        const list = (this.data.sites || []).map((s) => decorateSite(s, false, false));
        this.setData({ sites: list, loading: false, error: list.length ? '' : ((err && err.message) || '无法连接网关') });
        return null;
      });
    }).catch(() => {
      if (seq !== this._checkSeq) return null;
      this._bootstrapRunning = false;
      const list = (this.data.sites || []).map((s) => decorateSite(s, false, false));
      this.setData({
        gatewayChecking: false,
        gatewayOnline: false,
        gatewayStatusText: '离线',
        sites: list,
        loading: false,
        error: (allowBootstrap && !list.length) ? '无法连接网关，请检查网络后重试' : ''
      });
      return null;
    });
  },

  _probeSites(sites, seq) {
    (sites || []).filter((s) => s.checking).forEach((site) => {
      relay.checkDevice(site.site_id, { gatewayOnline: true }).then((result) => {
        if (seq !== this._checkSeq) return;
        this.updateSiteStatus(site.site_id, !!(result && result.online));
      }).catch(() => {
        if (seq !== this._checkSeq) return;
        this.updateSiteStatus(site.site_id, false);
      });
    });
  },

  updateSiteStatus(siteId, online) {
    const sites = (this.data.sites || []).map((s) => s.site_id === siteId ? decorateSite(s, false, online) : s);
    this.setData({ sites });
  },

  refreshStatuses() {
    if (this._statusBusy || this._bootstrapRunning || this.data.loading) return;
    const sites = (this.data.sites && this.data.sites.length) ? this.data.sites : relay.cachedSites();
    const bases = this._basesFor(sites, this.data.gatewayBase);
    if (!bases.length) return;
    this._statusBusy = true;
    this._checkSeq = (this._checkSeq || 0) + 1;
    const seq = this._checkSeq;
    this.refreshConnections(seq, false).then(() => { this._statusBusy = false; }).catch(() => { this._statusBusy = false; });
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
      adminUrl: base ? relay.gatewayAdminUrl(base) : '',
      gatewayChecking: !!base,
      gatewayOnline: false,
      gatewayStatusText: base ? '检测中…' : '离线'
    });
    this.refreshPushStatus();
    this.refreshStatuses();
    wx.showToast({ title: '已选择，点击「进入当前 NAS」', icon: 'none' });
  },

  onGoManage() {
    const base = this.data.gatewayBase || relay.relayBase() || relay.gatewayBases()[0] || '';
    if (!base) {
      wx.showModal({ title: '请扫码绑定 MP', content: '请扫描 MoviePilot 插件页的绑定二维码，绑定后会自动读取网关地址。', showCancel: false });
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
    if (auth.getToken()) wx.switchTab({ url: '/pages/discover/discover' });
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
        if (site && site.pending_auth) {
          wx.showModal({
            title: '等待网关管理员授权',
            content: '绑定已提交。该站点设置为手动授权，请联系网关管理员在网关管理页允许你的账号后再进入。',
            showCancel: false
          });
        } else {
          wx.showToast({ title: '绑定成功', icon: 'success' });
        }
        return relay.bootstrap().then((res) => {
          const sites = ((res && res.sites) || []).map((s) => decorateSite(s, true, false));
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
            adminUrl: gb ? relay.gatewayAdminUrl(gb) : '',
            gatewayChecking: !!gb,
            gatewayOnline: false,
            gatewayStatusText: gb ? '检测中…' : '离线'
          });
          this.refreshStatuses();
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
    // 与内容页统一主题（night / mpStyle / 全局主题色）
    mp.applyPage(this, { nativeNav: true });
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
          const tmpl = String(config.subscribeTemplateId || 'gfJIkJSZ2nv4kGZmZPxPXio6rUnDCTDnettczGmQsGs');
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
    const tmpl = String(config.subscribeTemplateId || 'gfJIkJSZ2nv4kGZmZPxPXio6rUnDCTDnettczGmQsGs');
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
