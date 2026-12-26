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
        { title: '高级系统设置', desc: '常规、网络、备份、媒体、助手与实验功能', url: '/pkg_system/system-settings/system-settings' },
        { title: '下载器管理', desc: 'qBittorrent / Transmission 连接与路径映射', url: '/pkg_system/service-config/service-config?kind=Downloaders' },
        { title: '媒体服务器', desc: 'Emby / Jellyfin / 飞牛影视等配置', url: '/pkg_system/service-config/service-config?kind=MediaServers' },
        { title: '目录与整理', desc: '下载目录、媒体库目录与整理策略', url: '/pkg_system/service-config/service-config?kind=Directories' },
        { title: '通知渠道', desc: '通知类型、事件开关与连接配置', url: '/pkg_system/notifications/notifications' },
        { title: '用户管理', desc: '账号与智能助手权限', url: '/pkg_system/users/users' },
        { title: '渠道授权', desc: '外部渠道成员绑定与审批', url: '/pkg_system/channel-auth/channel-auth' },
        { title: '插件中心', desc: '安装、配置与插件页面', url: '/pkg_system/plugins/plugins' },
        { title: '工作流', desc: '自动化流程与节点', url: '/pkg_system/workflows/workflows' },
        { title: '系统诊断', desc: '模块、日志、词表与网络工具', url: '/pkg_system/diagnostics/diagnostics' }
      ] },
      { title: '关于', items: [
        { title: 'MoviePilot 小程序', desc: '公共版 · 无播放 · 无上传', url: '' },
        { title: '当前版本', desc: '3.8.3 · Relay 端到端加密', url: '' }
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
