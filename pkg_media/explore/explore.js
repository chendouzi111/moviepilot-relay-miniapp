const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function makeCard(m, idx) {
  const x = fmt.normalizeMedia(m);
  x.key = 'e:' + idx + ':' + x.media_source + ':' + x.media_id;
  x.initial = (x.title || '?').slice(0, 1);
  x.meta = [x.year, x.type, x.vote ? ('★ ' + Number(x.vote).toFixed(1)) : ''].filter(Boolean).join(' · ');
  return x;
}
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '', tab: 'movie', items: [],
    tabs: [{ id: 'movie', label: '电影' }, { id: 'tv', label: '剧集' }, { id: 'anime', label: '动漫' }]
  },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
  openSearch() { wx.navigateTo({ url: '/pages/search/search' }); },
  onTab(e) { const tab = e.currentTarget.dataset.tab; if (tab === this.data.tab) return; this.setData({ tab }); this.load(); },
  load() {
    this.setData({ loading: true, error: '' });
    const map = { movie: '/api/v1/discover/tmdb_movies', tv: '/api/v1/discover/tmdb_tvs', anime: '/api/v1/discover/bangumi' };
    api.get(map[this.data.tab] || map.movie, { page: 1 }).then((data) => {
      const arr = Array.isArray(data) ? data : (data && (data.items || data.list)) || [];
      this.setData({ loading: false, items: arr.filter((x) => x && (x.poster_path || x.poster || x.media_id)).slice(0, 30).map(makeCard) });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载失败' }));
  },
  openDetail(e) { mp.openDetail(e.currentTarget.dataset.item); }
});
