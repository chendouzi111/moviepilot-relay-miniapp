const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function arrOf(data) {
  if (Array.isArray(data)) return data;
  if (!data) return [];
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.list)) return data.list;
  if (Array.isArray(data.results)) return data.results;
  return [];
}
function genresText(item) {
  const g = item.genres || item.genre || [];
  if (Array.isArray(g)) return g.map((x) => (typeof x === 'string' ? x : (x && (x.name || x.title)) || '')).filter(Boolean).slice(0, 3).join(' ');
  if (typeof g === 'string') return g;
  return '';
}
function mediaCard(item) {
  const m = fmt.normalizeMedia(item);
  m.initial = (m.title || '?').slice(0, 1);
  m.metaText = [m.year, m.type, m.vote ? ('★ ' + Number(m.vote).toFixed(1)) : ''].filter(Boolean).join(' · ');
  m.voteText = m.vote ? Number(m.vote).toFixed(1) : '';
  m.key = [m.media_source, m.media_id, m.type].join(':');
  return m;
}
function heroItem(item) {
  const m = mediaCard(item);
  m.genresText = genresText(item);
  m.metaLine = [m.genresText, m.release_date].filter(Boolean).join(' · ');
  return m;
}

Page({
  data: {
    night: true, theme: 'night', mpStyle: '',
    loading: true, hero: [], heroIndex: 0,
    sections: [], error: ''
  },

  onLoad() {
    mp.applyPage(this);
    this.load();
  },
  onShow() {
    mp.applyPage(this);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 0 });
  },
  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh());
  },
  onHeroChange(e) { const idx = Number(e.detail.current) || 0; this.setData({ heroIndex: idx, currentHero: this.data.hero[idx] || {} }); },
  openSearch() { wx.navigateTo({ url: '/pages/search/search' }); },
  openDetail(e) {
    const item = (e.currentTarget.dataset.item) || (this.data.hero || [])[this.data.heroIndex];
    mp.openDetail(item);
  },

  load() {
    this.setData({ loading: true, error: '' });
    const safe = (p) => p.catch(() => []);
    return Promise.all([
      safe(api.get('/api/v1/recommend/tmdb_trending')),
      safe(api.get('/api/v1/recommend/douban_showing')),
      safe(api.get('/api/v1/recommend/source')),
      safe(api.get('/api/v1/subscribe/', { page: 1, count: 12 }))
    ]).then((res) => {
      const trend = arrOf(res[0]);
      const douban = arrOf(res[1]);
      const sources = arrOf(res[2]);
      const subs = arrOf(res[3]);
      const heroSrc = (trend.length ? trend : douban).filter((x) => x && (x.backdrop_path || x.backdrop || x.poster_path)).slice(0, 6);
      const hero = heroSrc.map(heroItem);
      const sections = [];
      if (trend.length) sections.push({ id: 'trend', title: '热门趋势', items: trend.slice(0, 12).map(mediaCard) });
      if (douban.length) sections.push({ id: 'douban', title: '豆瓣热映', items: douban.slice(0, 12).map(mediaCard) });
      if (subs.length) sections.push({ id: 'subs', title: '我的订阅', items: subs.slice(0, 12).map(mediaCard) });
      const pluginSources = sources.filter((s) => s && s.api_path).slice(0, 2);
      const quote = (p) => p.split('?')[0].split('/').map(encodeURIComponent).join('/') + (p.indexOf('?') >= 0 ? '?' + p.split('?').slice(1).join('?') : '');
      const pluginPromise = pluginSources.length
        ? Promise.all(pluginSources.map((s) => safe(api.get('/api/v1/' + quote(s.api_path)))))
        : Promise.resolve([]);
      return pluginPromise.then((pluginData) => {
        pluginData.forEach((data, idx) => {
          const list = arrOf(data);
          if (list.length) sections.push({ id: 'src' + idx, title: pluginSources[idx].name || '推荐', items: list.slice(0, 12).map(mediaCard) });
        });
        this.setData({ hero, heroIndex: 0, currentHero: hero[0] || {}, sections, loading: false });
      });
    }).catch((err) => {
      this.setData({ loading: false, error: (err && err.message) || '加载失败' });
    }).then(() => { wx.stopPullDownRefresh(); });
  }
});
