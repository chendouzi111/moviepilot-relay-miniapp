// 网关管理入口：显示当前网关地址，并尝试用 web-view 打开网关管理页
Page({
  data: {
    base: '',
    adminUrl: '',
    failed: false
  },

  onLoad(options) {
    let base = '';
    try {
      base = decodeURIComponent((options && options.base) || '');
    } catch (e) {
      base = '';
    }
    if (!base) {
      const relay = require('../../utils/relay');
      base = relay.relayBase() || '';
    }
    const adminUrl = base ? base.replace(/\/+$/, '') + '/admin' : '';
    this.setData({ base, adminUrl, failed: !adminUrl });
    if (adminUrl) {
      wx.setNavigationBarTitle({ title: '网关管理' });
    }
  },

  onCopy() {
    if (!this.data.adminUrl) return;
    wx.setClipboardData({
      data: this.data.adminUrl,
      success: () => wx.showToast({ title: '管理页地址已复制', icon: 'success' })
    });
  },

  onWebError() {
    this.setData({ failed: true });
  }
});
