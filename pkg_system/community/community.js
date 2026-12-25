const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function card(m, i) {
  const x = fmt.normalizeMedia(m);
  x.key = 'cp:' + i + ':' + x.media_source + ':' + x.media_id;
  x.initial = (x.title || '?').slice(0, 1);
  x.meta = [x.year, x.type, x.vote ? ('★ ' + Number(x.vote).toFixed(1)) : ''].filter(Boolean).join(' · ');
  x.subCount = m.count || m.sub_count || 0;
  return x;
}
Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', tab: 'movie', items: [], tabs: [{ id: 'movie', label: '热门电影' }, { id: 'tv', label: '热门剧集' }] },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  onTab(e) { const tab = e.currentTarget.dataset.tab; if (tab === this.data.tab) return; this.setData({ tab, items: [] }); this.load(); },
  load() {
    this.setData({ loading: true, error: '' });
    const stype = this.data.tab === 'tv' ? '电视剧' : '电影';
    return api.get('/api/v1/subscribe/popular', { stype, page: 1, count: 30 }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      this.setData({ loading: false, items: arr.map(card) });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载社区热门失败' }));
  },
  openDetail(e) { mp.openDetail(e.currentTarget.dataset.item); },
  toSearch() { wx.navigateTo({ url: '/pages/search/search' }); }
});
