const api = require('../../utils/api');
const mp = require('../../utils/mp');

Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', schedules: [], processes: [] },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    const safe = (p) => p.catch(() => []);
    return Promise.all([
      safe(api.get('/api/v1/dashboard/schedule', { page: 1, count: 60 })),
      safe(api.get('/api/v1/dashboard/processes', { page: 1, count: 30 }))
    ]).then((res) => {
      const s = Array.isArray(res[0]) ? res[0] : ((res[0] && res[0].items) || []);
      const p = Array.isArray(res[1]) ? res[1] : ((res[1] && res[1].items) || []);
      this.setData({
        loading: false,
        schedules: s.map((x, i) => ({ key: 's:' + (x.id || i), name: x.name || x.id || '后台服务', provider: x.provider || '', status: x.status || '等待', next: x.next_run || '', progress: Number(x.progress) || 0 })),
        processes: p.map((x, i) => ({ key: 'p:' + (x.pid || i), name: x.name || x.cmd || '进程', pid: x.pid || '', cpu: x.cpu || 0, memory: x.memory || x.mem || 0 }))
      });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载诊断信息失败' }));
  }
});
