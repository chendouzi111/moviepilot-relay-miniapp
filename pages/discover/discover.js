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
    sections: [], allSections: [], error: '',
    moduleSheet: { show: false, items: [] }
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
  loadModulePrefs() {
    try {
      const p = JSON.parse(wx.getStorageSync('mp_discover_modules') || '{}');
      return { order: Array.isArray(p.order) ? p.order : [], hidden: p.hidden || {} };
    } catch (e) { return { order: [], hidden: {} }; }
  },
  applyModules(all) {
    const prefs = this.loadModulePrefs();
    const map = {}; all.forEach((s) => { map[s.id] = s; });
    const ordered = [];
    prefs.order.forEach((id) => { if (map[id] && ordered.indexOf(map[id]) < 0) ordered.push(map[id]); });
    all.forEach((s) => { if (ordered.indexOf(s) < 0) ordered.push(s); });
    const visible = ordered.filter((s) => !prefs.hidden[s.id]);
    this.setData({ allSections: all, sections: visible, 'moduleSheet.items': ordered.map((s) => ({ id: s.id, title: s.title, visible: !prefs.hidden[s.id] })) });
  },
  openModules() {
    if (this.data.moduleSheet.show) { this.setData({ 'moduleSheet.show': false }); return; }
    this.setData({ 'moduleSheet.show': true, 'moduleSheet.items': this.data.allSections.map((s) => ({ id: s.id, title: s.title, visible: this.data.sections.some((x) => x.id === s.id) })) });
  },
  closeModules() { this.setData({ 'moduleSheet.show': false }); },
  noop() {},
  toggleModule(e) {
    const id = e.currentTarget.dataset.id;
    const items = this.data.moduleSheet.items.map((x) => x.id === id ? Object.assign({}, x, { visible: !x.visible }) : x);
    const prefs = this.loadModulePrefs();
    items.forEach((x) => { if (x.visible) delete prefs.hidden[x.id]; else prefs.hidden[x.id] = true; });
    prefs.order = items.map((x) => x.id);
    wx.setStorageSync('mp_discover_modules', prefs);
    this.setData({ 'moduleSheet.items': items });
    this.applyModules(this.data.allSections);
  },
  moveModule(e) {
    const id = e.currentTarget.dataset.id; const dir = Number(e.currentTarget.dataset.dir);
    const items = this.data.moduleSheet.items.slice(); const at = items.findIndex((x) => x.id === id);
    const to = at + dir; if (at < 0 || to < 0 || to >= items.length) return;
    const tmp = items[at]; items[at] = items[to]; items[to] = tmp;
    const prefs = this.loadModulePrefs(); prefs.order = items.map((x) => x.id);
    wx.setStorageSync('mp_discover_modules', prefs);
    this.setData({ 'moduleSheet.items': items });
    this.applyModules(this.data.allSections);
  },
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
        this.applyModules(sections);
        this.setData({ hero, heroIndex: 0, currentHero: hero[0] || {}, loading: false });
      });
    }).catch((err) => {
      this.setData({ loading: false, error: (err && err.message) || '加载失败' });
    }).then(() => { wx.stopPullDownRefresh(); });
  }
});
