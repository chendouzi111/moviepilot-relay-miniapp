const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function norm(x, i) {
  const upload = Number(x.upload || x.uploaded || 0); const download = Number(x.download || x.downloaded || 0);
  return {
    key: 'site:' + (x.id || i), id: x.id,
    name: x.name || x.domain || '站点', domain: x.domain || x.url || '',
    initial: (x.name || x.domain || '?').slice(0, 1),
    active: x.is_active !== false && x.active !== false,
    userCount: x.user_count || 0,
    meta: [x.pri ? ('优先级 ' + x.pri) : '', x.rss ? 'RSS' : ''].filter(Boolean).join(' · '),
    uploadText: upload ? fmt.formatSize(upload) : '—',
    downloadText: download ? fmt.formatSize(download) : '—',
    bonusText: x.bonus ? Number(x.bonus).toFixed(0) : '—',
    raw: x
  };
}
Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', items: [], all: [], keyword: '', testing: '' },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  onInput(e) { const kw = String(e.detail.value || '').trim().toLowerCase(); const items = this.data.all.filter((x) => !kw || x.name.toLowerCase().indexOf(kw) >= 0 || x.domain.toLowerCase().indexOf(kw) >= 0); this.setData({ keyword: e.detail.value, items }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/site/', { page: 1, count: 100 }).then((data) => {
      const list = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      const all = list.map(norm);
      this.setData({ loading: false, all, items: all });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载站点失败' }));
  },
  testSite(e) {
    const id = e.currentTarget.dataset.id;
    if (!id || this.data.testing) return;
    this.setData({ testing: String(id) });
    api.get('/api/v1/site/test/' + encodeURIComponent(id), null, { timeout: 120000 }).then(() => { mp.toast('连接正常'); this.setData({ testing: '' }); })
      .catch((err) => { mp.toast((err && err.message) || '连接失败'); this.setData({ testing: '' }); });
  }
});
