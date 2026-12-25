const mp = require('../../utils/mp');
const themeUtil = require('../../utils/theme');
const auth = require('../../utils/auth');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', cfgMode: 'dark', cfgPrimary: '#9E7AF5',
    palette: themeUtil.PALETTE,
    modes: [{ id: 'dark', label: '深色' }, { id: 'light', label: '浅色' }, { id: 'auto', label: '跟随系统' }],
    user: {}, sections: [
      { title: '管理中心', items: [
        { title: '用户管理', desc: '账号与智能助手权限', url: '/pkg_system/users/users' },
        { title: '插件中心', desc: '安装、配置与插件页面', url: '/pkg_system/plugins/plugins' },
        { title: '工作流', desc: '自动化流程', url: '/pkg_system/workflows/workflows' },
        { title: '系统诊断', desc: '后台服务、进程与工具', url: '/pkg_system/diagnostics/diagnostics' }
      ] },
      { title: '关于', items: [
        { title: 'MoviePilot 小程序', desc: '公共版 · 无播放 · 无上传', url: '' },
        { title: '当前版本', desc: '3.0.0 · Relay 端到端加密', url: '' }
      ] }
    ]
  },
  onLoad() { this.apply(); this.setData({ user: auth.getUser() || {} }); },
  onShow() { this.apply(); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  apply() {
    const cfg = themeUtil.load();
    mp.applyPage(this);
    this.setData({ cfgMode: cfg.mode, cfgPrimary: cfg.primary });
  },
  setMode(e) {
    const mode = e.currentTarget.dataset.mode;
    const cfg = themeUtil.load();
    themeUtil.save({ mode, primary: cfg.primary });
    this.apply();
    mp.toast('外观已更新');
  },
  setPrimary(e) {
    const primary = e.currentTarget.dataset.color;
    const cfg = themeUtil.load();
    themeUtil.save({ mode: cfg.mode, primary });
    this.apply();
    mp.toast('主题色已更新');
  },
  go(e) {
    const url = e.currentTarget.dataset.url;
    if (url) wx.navigateTo({ url });
    else mp.toast('数据来自你的 MoviePilot 实例');
  }
});
