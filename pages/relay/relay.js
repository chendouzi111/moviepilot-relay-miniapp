// 共享版入口：微信登录 → 只显示本微信号绑定的 NAS → 选择站点 → MP 账号登录
const relay = require('../../utils/relay');
const auth = require('../../utils/auth');

Page({
  data: {
    loading: true,
    error: '',
    sites: [],
    busy: false,
    activeSiteId: '',
    relayEnabled: false
  },

  onShow() {
    if (!relay.isRelayMode()) {
      wx.reLaunch({ url: '/pages/login/login' });
      return;
    }
    this.setData({ relayEnabled: true });
    this.loadSites();
  },

  loadSites() {
    this.setData({ loading: true, error: '' });
    relay.bootstrap()
      .then((res) => {
        const active = relay.currentSite();
        this.setData({
          loading: false,
          sites: (res && res.sites) || [],
          error: '',
          activeSiteId: active ? active.site_id : ''
        });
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
    if (auth.getToken()) {
      wx.reLaunch({ url: '/pages/chat/chat' });
    } else {
      wx.reLaunch({ url: '/pages/login/login' });
    }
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
        let token = '';
        try {
          token = relay.parseScanPayload(res.result);
        } catch (err) {
          wx.showToast({ title: (err && err.message) || '二维码无法识别', icon: 'none' });
          return;
        }
        this.setData({ busy: true });
        relay.pairPreview(token)
          .then((info) => {
            this.setData({ busy: false });
            wx.showModal({
              title: '绑定 NAS',
              content: '站点：' + (info.name || info.site_id) + '\n本次安全码：' + (info.confirm_code || info.fingerprint || '') +
                '\n\n请确认与 MoviePilot 插件页面显示的安全码一致，然后点「确认绑定」。',
              confirmText: '确认绑定',
              cancelText: '取消',
              success: (choice) => {
                if (!choice.confirm) return;
                this.completeBind(token);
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

  completeBind(token) {
    this.setData({ busy: true });
    relay.completePair(token)
      .then((site) => {
        wx.showToast({ title: '绑定成功', icon: 'success' });
        return relay.bootstrap().then((res) => {
          const sites = (res && res.sites) || [];
          this.setData({
            busy: false,
            loading: false,
            sites,
            error: '',
            activeSiteId: relay.currentSite() ? site.site_id : this.data.activeSiteId
          });
        });
      })
      .catch((err) => {
        this.setData({ busy: false });
        wx.showToast({ title: (err && err.message) || '绑定失败', icon: 'none' });
      });
  }
});
