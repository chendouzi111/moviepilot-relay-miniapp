const api = require('../../utils/api');
const auth = require('../../utils/auth');
const relay = require('../../utils/relay');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '',
    loading: true, user: {}, siteName: '',
    stats: [
      { key: 'movie_count', label: '电影', value: 0, delta: '', icon: '🎬', color: '#6C8DFF' },
      { key: 'tv_count', label: '剧集', value: 0, delta: '', icon: '📺', color: '#9E7AF5' },
      { key: 'episode_count', label: '集数', value: 0, delta: '', icon: '🎞️', color: '#3DC78F' },
      { key: 'music_count', label: '音乐', value: 0, delta: '', icon: '🎵', color: '#EB6B9E' }
    ],
    month: { movie: 0, tv: 0, episode: 0 },
    shortcuts: [
      { title: '下载管理', desc: '队列与进度', icon: '↓', color: '#3DC78F', url: '/pkg_manage/downloads/downloads' },
      { title: '整理历史', desc: '入库记录', icon: '◷', color: '#6C8DFF', url: '/pkg_manage/history/history' },
      { title: '站点管理', desc: '站点与连通性', icon: '◎', color: '#47C7E8', url: '/pkg_manage/sites/sites' },
      { title: '插件中心', desc: '安装与配置', icon: '🧩', color: '#47C7E8', url: '/pkg_system/plugins/plugins' },
      { title: '系统设置', desc: '外观与服务', icon: '⚙', color: '#FFB44C', url: '/pkg_system/settings/settings' },
      { title: '消息中心', desc: '订阅与入库通知', icon: '✉', color: '#EB6B9E', url: '/pkg_system/messages/messages' }
    ]
  },
  onLoad() {
    mp.applyPage(this);
    this.load();
  },
  onShow() {
    mp.applyPage(this);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 2 });
    this.load();
  },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  load() {
    this.setData({ loading: true });
    const user = auth.getUser() || {};
    const site = relay.currentSite && relay.currentSite();
    this.setData({ user: Object.assign({}, user, { initial: (user.user_name || 'M').slice(0, 1), avatar: fmt.absImage(user.avatar || '') }), siteName: site ? (site.name || site.site_id) : '' });
    return Promise.all([
      api.get('/api/v1/user/current').catch(() => null),
      api.get('/api/v1/dashboard/statistic').catch(() => null)
    ]).then((res) => {
      const u = res[0] || user;
      const d = res[1] || {};
      const stats = this.data.stats.map((s) => Object.assign({}, s, { value: Number(d[s.key] || 0) }));
      this.setData({
        loading: false,
        user: Object.assign({}, this.data.user, { user_name: u.name || u.user_name || this.data.user.user_name || 'MoviePilot 用户', super_user: !!u.is_superuser || !!u.super_user, initial: String(u.name || u.user_name || this.data.user.user_name || 'M').slice(0, 1) }),
        stats,
        month: { movie: d.movie_count_month || 0, tv: d.tv_count_month || 0, episode: d.episode_count_month || 0 }
      });
    });
  },
  go(e) {
    const url = e.currentTarget.dataset.url;
    if (url) wx.navigateTo({ url });
  },
  openAgent() { wx.navigateTo({ url: '/pages/agent/agent' }); },
  openSettings() { wx.navigateTo({ url: '/pkg_system/settings/settings' }); },
  logout() {
    wx.showModal({
      title: '退出登录',
      content: '确定退出当前 MoviePilot 账号吗？不会解除 NAS 绑定。',
      confirmColor: '#EB6B9E',
      success: (res) => {
        if (!res.confirm) return;
        relay.clearActiveMpAuth();
        wx.reLaunch({ url: '/pages/login/login' });
      }
    });
  }
});
