const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', items: [] },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/user/', { page: 1, count: 100 }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      this.setData({
        loading: false,
        items: arr.map((u, i) => {
          const p = u.permissions || {};
          const feats = p.features || {};
          const labels = [];
          if (p.agent) labels.push('智能助手');
          if (p.discovery) labels.push('发现');
          if (p.search) labels.push('搜索');
          if (p.subscribe) labels.push('订阅');
          if (p.manage) labels.push('管理');
          return {
            key: 'u:' + (u.id || i), id: u.id,
            name: u.name || u.username || '用户', initial: (u.name || '?').slice(0, 1),
            superUser: !!u.is_superuser, active: u.is_active !== false,
            avatar: fmt.absImage(u.avatar || ''),
            meta: [u.email || '', u.is_active === false ? '已停用' : '正常'].filter(Boolean).join(' · '),
            perms: labels.length ? labels.join(' / ') : '未开启额外权限',
            agent: !!p.agent, features: Object.keys(feats).filter((k) => feats[k]).length
          };
        })
      });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载用户失败' }));
  }
});
