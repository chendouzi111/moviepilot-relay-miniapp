const api = require('../../utils/api');
const auth = require('../../utils/auth');
const relay = require('../../utils/relay');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

const CACHE_PREFIX = 'mp_discover_cache_v2_';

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
function slimMedia(item) {
  const m = fmt.normalizeMedia(item);
  const title = m.title || '未命名';
  const overview = String(m.overview || '').replace(/\s+/g, ' ').slice(0, 110);
  return {
    media_source: m.media_source,
    media_id: m.media_id,
    title,
    year: m.year,
    type: m.type,
    type_name: m.type_name,
    poster: m.poster,
    backdrop: m.backdrop,
    overview,
    vote: m.vote,
    release_date: m.release_date,
    genresText: genresText(item),
    initial: title.slice(0, 1),
    metaText: [m.year, m.type, m.vote ? ('★ ' + Number(m.vote).toFixed(1)) : ''].filter(Boolean).join(' · '),
    voteText: m.vote ? Number(m.vote).toFixed(1) : '',
    key: [m.media_source, m.media_id, m.type].join(':')
  };
}
function heroItem(item) {
  const m = slimMedia(item);
  m.metaLine = [m.genresText, m.release_date].filter(Boolean).join(' · ');
  return m;
}
function safe(p) { return p.catch(() => []); }

Page({
  data: {
    night: true, theme: 'night', mpStyle: '',
    loading: true, hero: [], heroIndex: 0,
    sections: [], allSections: [], error: '',
    moduleSheet: { show: false, items: [] }
  },

  onLoad() {
    mp.applyPage(this);
    this._data = { trend: [], douban: [], subs: [], plugins: [] };
    this._coreDone = false;
    this._allDone = false;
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
  cacheKey() {
    let scope = 'local';
    try {
      if (relay.isRelayMode()) {
        const site = relay.currentSite();
        scope = (site && site.site_id) || 'relay';
      }
    } catch (e) { scope = 'local'; }
    const user = auth.getUser() || {};
    return CACHE_PREFIX + scope + '_' + (user.user_name || 'user');
  },
  readCache() {
    try {
      const raw = wx.getStorageSync(this.cacheKey());
      if (!raw) return null;
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!data || !Array.isArray(data.sections) || !Array.isArray(data.hero)) return null;
      return data;
    } catch (e) { return null; }
  },
  saveCache(hero, sections) {
    if (this._cacheTimer) clearTimeout(this._cacheTimer);
    this._cacheTimer = setTimeout(() => {
      try {
        const payload = JSON.stringify({ hero: hero || [], sections: sections || [], t: Date.now() });
        if (payload.length < 240000) wx.setStorageSync(this.cacheKey(), payload);
      } catch (e) { /* ignore cache write failure */ }
    }, 80);
  },
  applyCache() {
    const cache = this.readCache();
    if (!cache || (!cache.sections.length && !cache.hero.length)) return false;
    const hero = cache.hero || [];
    this.applyModules(cache.sections || []);
    this.setData({ hero, heroIndex: 0, currentHero: hero[0] || {}, loading: false, error: '' });
    return true;
  },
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

  renderFromState(forceDone) {
    const d = this._data || { trend: [], douban: [], subs: [], plugins: [] };
    const trend = d.trend || []; const douban = d.douban || []; const subs = d.subs || [];
    const heroSrc = (trend.length ? trend : douban).filter((x) => x && (x.backdrop_path || x.backdrop || x.poster_path || x.poster)).slice(0, 6);
    const hero = heroSrc.map(heroItem);
    const sections = [];
    if (trend.length) sections.push({ id: 'trend', title: '热门趋势', items: trend.slice(0, 12).map(slimMedia) });
    if (douban.length) sections.push({ id: 'douban', title: '豆瓣热映', items: douban.slice(0, 12).map(slimMedia) });
    if (subs.length) sections.push({ id: 'subs', title: '我的订阅', items: subs.slice(0, 12).map(slimMedia) });
    (d.plugins || []).forEach((p) => { sections.push({ id: p.id, title: p.title, items: p.items.slice(0, 12).map(slimMedia) }); });
    if (!sections.length && !hero.length && ((this.data.sections || []).length || (this.data.hero || []).length)) {
      // 已有缓存/旧内容时，某次刷新失败不清空首屏
      this.setData({ loading: false });
      return;
    }
    const ready = this._coreDone || sections.length > 0 || hero.length > 0;
    if (!ready && !forceDone) return;
    this.applyModules(sections);
    this.setData({ hero, heroIndex: 0, currentHero: hero[0] || {}, loading: false, error: sections.length || hero.length ? '' : '加载失败，下拉重试' });
    if (sections.length || hero.length) this.saveCache(hero, sections);
  },

  load() {
    const hadCache = this.applyCache();
    if (!hadCache) this.setData({ loading: true, error: '' });
    this._data = { trend: [], douban: [], subs: [], plugins: [] };
    this._coreDone = false;
    this._allDone = false;
    const trendP = safe(api.get('/api/v1/recommend/tmdb_trending'));
    const doubanP = safe(api.get('/api/v1/recommend/douban_showing'));
    const subsP = safe(api.get('/api/v1/subscribe/', { page: 1, count: 12 }));
    const sourceP = safe(api.get('/api/v1/recommend/source'));

    // 第一阶段：热门/豆瓣返回就立即渲染首屏，不再等待订阅、插件源
    Promise.all([trendP, doubanP]).then((res) => {
      this._data.trend = arrOf(res[0]);
      this._data.douban = arrOf(res[1]);
      this._coreDone = true;
      this.renderFromState(!hadCache);
    });

    // 第二阶段：我的订阅、插件推荐源各自返回后增量补上
    subsP.then((data) => { this._data.subs = arrOf(data); this.renderFromState(false); });
    sourceP.then((data) => {
      const sources = arrOf(data).filter((s) => s && s.api_path).slice(0, 2);
      if (!sources.length) return;
      const quote = (p) => p.split('?')[0].split('/').map(encodeURIComponent).join('/') + (p.indexOf('?') >= 0 ? '?' + p.split('?').slice(1).join('?') : '');
      return Promise.all(sources.map((s) => safe(api.get('/api/v1/' + quote(s.api_path))))).then((pluginData) => {
        const plugins = [];
        pluginData.forEach((pd, idx) => {
          const list = arrOf(pd);
          if (list.length) plugins.push({ id: 'src' + idx, title: sources[idx].name || '推荐', items: list });
        });
        this._data.plugins = plugins;
        this.renderFromState(false);
      });
    }).catch(() => {});

    return Promise.all([trendP, doubanP, subsP, sourceP]).then(() => {
      this._allDone = true;
      this.renderFromState(true);
      wx.stopPullDownRefresh();
    }).catch(() => { wx.stopPullDownRefresh(); });
  }
});
