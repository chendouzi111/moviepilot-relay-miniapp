const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function norm(x, i) {
  const src = x.src_fileitem || {};
  const dest = x.dest_fileitem || {};
  const path = dest.path || src.path || '';
  const name = src.name || (path ? String(path).split('/').pop() : '') || '整理记录';
  return {
    key: 'h:' + (x.id || i),
    id: x.id,
    title: x.registration && (x.registration.name || x.registration.title) ? (x.registration.name || x.registration.title) : name,
    fileName: name,
    path,
    time: fmt.formatDate(x.date || x.created_at || x.time || ''),
    timeText: fmt.timeAgo(x.date || x.created_at || x.time || ''),
    status: x.status || x.state || '成功',
    src: x.src_storage || '', dest: x.dest_storage || '',
    size: fmt.formatSize((src.size || dest.size || 0))
  };
}
Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', items: [], total: 0 },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/history/transfer', { page: 1, count: 40 }).then((data) => {
      const list = (data && (data.list || data.items)) || (Array.isArray(data) ? data : []);
      this.setData({ loading: false, items: list.map(norm), total: (data && data.total) || list.length });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载失败' }));
  }
});
