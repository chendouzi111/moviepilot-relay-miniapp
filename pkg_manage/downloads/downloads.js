const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function norm(x, i) {
  const size = Number(x.size || x.total_size || 0);
  const done = Number(x.completed || x.completed_size || (x.progress ? size * x.progress / 100 : 0));
  const progress = x.progress !== undefined ? Math.max(0, Math.min(100, Number(x.progress) || 0)) : (size ? Math.round(done * 100 / size) : 0);
  const state = String(x.state || x.status || 'downloading');
  return {
    key: 'dl:' + (x.hashString || x.hash || x.id || i),
    hash: x.hashString || x.hash || x.id || '',
    title: x.title || x.name || x.media_name || '下载任务',
    site: x.site_name || x.site || '',
    state, stateText: ({ downloading: '下载中', seeding: '做种中', paused: '已暂停', stopped: '已暂停', completed: '已完成', error: '异常' })[state] || state,
    progress, progressText: progress + '%',
    sizeText: fmt.formatSize(size),
    doneText: fmt.formatSize(done),
    speed: x.dlspeed || x.download_speed || x.downloadSpeed || 0,
    meta: [x.media_type || x.type || '', x.season ? ('S' + x.season) : '', x.episode ? ('E' + x.episode) : ''].filter(Boolean).join(' ')
  };
}
Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', items: [], stats: { downloading: 0, seeding: 0, paused: 0 } },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/download/', { page: 1, count: 80 }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      const items = arr.map(norm);
      const stats = { downloading: items.filter((x) => x.state === 'downloading').length, seeding: items.filter((x) => x.state === 'seeding').length, paused: items.filter((x) => x.state === 'paused' || x.state === 'stopped').length };
      this.setData({ loading: false, items, stats });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载下载任务失败' }));
  },
  action(e) {
    const item = e.currentTarget.dataset.item;
    const act = e.currentTarget.dataset.act;
    if (!item || !item.hash) return;
    if (act === 'start') api.get('/api/v1/download/start/' + encodeURIComponent(item.hash)).then(() => { mp.toast('已开始'); this.load(); }).catch((err) => mp.toast((err && err.message) || '操作失败'));
    else if (act === 'stop') api.get('/api/v1/download/stop/' + encodeURIComponent(item.hash)).then(() => { mp.toast('已暂停'); this.load(); }).catch((err) => mp.toast((err && err.message) || '操作失败'));
    else if (act === 'delete') {
      wx.showModal({ title: '删除任务', content: '确定删除这个下载任务吗？', confirmColor: '#EB6B9E', success: (r) => {
        if (!r.confirm) return;
        api.del('/api/v1/download/' + encodeURIComponent(item.hash)).then(() => { mp.toast('已删除'); this.load(); }).catch((err) => mp.toast((err && err.message) || '删除失败'));
      } });
    }
  }
});
