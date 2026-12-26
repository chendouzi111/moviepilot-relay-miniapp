const mp = require('../../utils/mp');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '',
    groups: [
      {
        title: '资源与媒体流转',
        items: [
          { title: '探索发现', desc: '分类浏览与媒体源', icon: '✦', color: '#6C8DFF', url: '/pkg_media/explore/explore' },
          { title: '站点管理', desc: '站点配置与连通性', icon: '◎', color: '#47C7E8', url: '/pkg_manage/sites/sites' },
          { title: '下载管理', desc: '队列监控与操作', icon: '↓', color: '#3DC78F', url: '/pkg_manage/downloads/downloads' },
          { title: '文件管理', desc: '多存储浏览整理', icon: '▤', color: '#FFB44C', url: '/pkg_manage/files/files' },
          { title: '整理历史', desc: '入库记录与重整理', icon: '◷', color: '#8A7BFF', url: '/pkg_manage/history/history' },
          { title: '媒体库管理', desc: '媒体服务器与库', icon: '▥', color: '#EB6B9E', url: '/pkg_media/media-library/media-library' }
        ]
      },
      {
        title: '插件与自动化',
        items: [
          { title: '插件中心', desc: '已安装管理与插件市场', icon: '🧩', color: '#47C7E8', url: '/pkg_system/plugins/plugins' },
          { title: '工作流', desc: '自动化流程与节点', icon: '⌘', color: '#9E7AF5', url: '/pkg_system/workflows/workflows' }
        ]
      },
      {
        title: '追剧与社区',
        items: [
          { title: '追剧日历', desc: '订阅排期与更新', icon: '▦', color: '#D26A7E', url: '/pkg_media/calendar/calendar' },
          { title: '订阅社区', desc: '热门分享与复用', icon: '♨', color: '#FF8A5C', url: '/pkg_system/community/community' },
          { title: '消息中心', desc: '订阅、入库与任务通知', icon: '✉', color: '#EB6B9E', url: '/pkg_system/messages/messages' },
          { title: '用户管理', desc: '账号与权限（管理员）', icon: '♙', color: '#9E7AF5', url: '/pkg_system/users/users' }
        ]
      },
      {
        title: '快捷工具与系统',
        items: [
          { title: '返回配对', desc: '返回 NAS 扫码绑定页', img: '/assets/icons/return-pair.png', color: '#6C8DFF', url: '/pages/relay/relay' },
          { title: '智能助手', desc: '智能体会话与历史记录', icon: '✧', color: '#9E7AF5', url: '/pages/agent/agent?mode=agent' },
          { title: '订阅助手', desc: '搜索片名并管理订阅', icon: '📺', color: '#6C8DFF', url: '/pages/agent/agent?mode=basic' },
          { title: '系统设置', desc: '外观、主题与服务设置', icon: '⚙', color: '#FFB44C', url: '/pkg_system/settings/settings' },
          { title: '高级系统设置', desc: '常规、网络、备份与实验功能', icon: '⚙', color: '#FFB44C', url: '/pkg_system/system-settings/system-settings' },
          { title: '通知渠道', desc: '企业微信、WebPush 等通知', icon: '✉', color: '#EB6B9E', url: '/pkg_system/notifications/notifications' },
          { title: '渠道授权', desc: '外部渠道成员审批', icon: '♙', color: '#9E7AF5', url: '/pkg_system/channel-auth/channel-auth' },
          { title: '系统诊断', desc: '模块、日志与诊断工具', icon: '◇', color: '#3DC78F', url: '/pkg_system/diagnostics/diagnostics' }
        ]
      }
    ]
  },
  onLoad() { mp.applyPage(this); },
  onShow() {
    mp.applyPage(this);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 3 });
  },
  openSettings() { wx.navigateTo({ url: '/pkg_system/settings/settings' }); },
  openSearch() { wx.navigateTo({ url: '/pages/search/search' }); },
  go(e) {
    const url = e.currentTarget.dataset.url;
    if (!url) return;
    if (url === '/pages/relay/relay') { wx.reLaunch({ url }); return; }
    wx.navigateTo({ url });
  }
});
