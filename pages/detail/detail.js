const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function castOf(data, key) {
  const arr = fmt.safeArray(data[key] || []);
  return arr.slice(0, 16).map((p, i) => ({
    key: key + ':' + i,
    id: p.id || p.person_id || '',
    name: p.name || p.original_name || p.character || '演员',
    role: p.character || p.role || p.job || (key === 'directors' ? '导演' : ''),
    avatar: fmt.absImage(p.profile_path || p.avatar || p.image || ''),
    initial: (p.name || '?').slice(0, 1),
    clickable: !!(p.id || p.person_id)
  }));
}
function seasonsOf(data, selectedNumber) {
  let arr = fmt.safeArray(data.season_info || []);
  if (!arr.length) {
    const map = data.seasons && typeof data.seasons === 'object' && !Array.isArray(data.seasons) ? data.seasons : null;
    if (map) arr = Object.keys(map).map((k) => ({ season_number: Number(k), name: Number(k) === 0 ? '特别篇' : ('第 ' + k + ' 季'), episodes: map[k] }));
    else arr = fmt.safeArray(data.seasons || []);
  }
  return arr.slice(0, 30).map((s, i) => {
    const num = Number(s.season_number !== undefined ? s.season_number : (i + 1));
    const eps = Array.isArray(s.episodes) ? s.episodes : (s.episodes && typeof s.episodes === 'object' ? Object.keys(s.episodes).map((k) => s.episodes[k]) : []);
    return {
      key: 'season:' + num + ':' + i, number: num,
      name: s.name || (num === 0 ? '特别篇' : ('第 ' + num + ' 季')),
      episodes: s.episode_count || eps.length || 0, epList: eps,
      air: s.air_date || s.release_date || (data.season_years && data.season_years[num]) || '',
      selected: Number(selectedNumber) === num,
      poster: fmt.absImage(s.poster_path || '')
    };
  });
}
function tagsOf(data) {
  const g = data.genres || data.genre || [];
  if (Array.isArray(g)) return g.map((x) => (typeof x === 'string' ? x : (x && x.name) || '')).filter(Boolean).slice(0, 8);
  if (typeof g === 'string') return g.split(/[,\/]/).map((x) => x.trim()).filter(Boolean).slice(0, 8);
  return [];
}
function cardsOf(data) {
  return (Array.isArray(data) ? data : []).filter((x) => x && (x.poster_path || x.poster || x.media_id || x.title)).slice(0, 20).map((x, i) => {
    const m = fmt.normalizeMedia(x);
    m.key = 'rel:' + i + ':' + m.media_source + ':' + m.media_id;
    m.initial = (m.title || '?').slice(0, 1);
    m.meta = [m.year, m.type, m.vote ? ('★ ' + Number(m.vote).toFixed(1)) : ''].filter(Boolean).join(' · ');
    return m;
  });
}

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '',
    source: '', id: '', typeName: '电影', media: {}, tags: [], cast: [], directors: [],
    seasons: [], episodes: [], epLoading: false, selectedSeason: 0,
    related: [], libraryStatus: '', subscribed: false, subLoading: false
  },
  onLoad(options) {
    mp.applyPage(this);
    this.setData({
      source: decodeURIComponent(options.source || ''),
      id: decodeURIComponent(options.id || ''),
      typeName: decodeURIComponent(options.type || '电影')
    });
    this.load();
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    const q = '?media_source=' + encodeURIComponent(this.data.source) + '&type_name=' + encodeURIComponent(this.data.typeName);
    Promise.all([
      api.get('/api/v1/media/' + encodeURIComponent(this.data.id) + q),
      api.get('/api/v1/subscribe/media/' + encodeURIComponent(this.data.id)).catch(() => null)
    ]).then((res) => {
      const raw = res[0] || {};
      const media = fmt.normalizeMedia(raw, this.data.source);
      media.title = media.title === '未命名' ? (raw.name || raw.title || '未命名') : media.title;
      media.initial = (media.title || '?').slice(0, 1);
      media.meta = [media.year, media.type, raw.number_of_seasons ? (raw.number_of_seasons + ' 季') : '', raw.number_of_episodes ? (raw.number_of_episodes + ' 集') : '', media.runtime ? (media.runtime + ' 分钟') : '', media.release_date || raw.first_air_date || ''].filter(Boolean).join(' · ');
      media.voteText = media.vote ? Number(media.vote).toFixed(1) : '';
      media.overview = media.overview || raw.overview || '暂无简介';
      const sub = res[1];
      const subscribed = !!(sub && (sub.id || sub.media_id));
      const cast = castOf(raw, 'actors');
      const directors = castOf(raw, 'directors');
      const sel = Number(raw.season || 1);
      const seasons = seasonsOf(raw, sel);
      const chosen = seasons.filter((s) => s.selected)[0] || seasons[0] || null;
      this.setData({
        loading: false, media, tags: tagsOf(raw), cast, directors, seasons, subscribed,
        selectedSeason: chosen ? chosen.number : 0, episodes: chosen ? this.mapEpisodes(chosen.epList) : [],
        raw, rawSub: sub || {}
      });
      this.loadRelated(raw);
      this.loadLibraryStatus(raw, media, sel);
      if (chosen && !chosen.epList.length && raw.tmdb_id) this.loadEpisodes(chosen.number, true);
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载详情失败' }));
  },
  loadRelated(raw) {
    const tmdb = raw.tmdb_id || (this.data.source === 'themoviedb' ? this.data.id : '');
    if (!tmdb) return;
    const mtype = (this.data.media.type || this.data.typeName) === '电视剧' ? 'tv' : 'movie';
    Promise.all([
      api.get('/api/v1/tmdb/similar/' + encodeURIComponent(tmdb) + '/' + mtype).catch(() => []),
      api.get('/api/v1/tmdb/recommend/' + encodeURIComponent(tmdb) + '/' + mtype).catch(() => [])
    ]).then((res) => {
      const seen = {}; const list = [];
      cardsOf(res[0]).concat(cardsOf(res[1])).forEach((x) => { const k = String(x.media_id) + ':' + x.title; if (seen[k]) return; seen[k] = 1; list.push(x); });
      this.setData({ related: list.slice(0, 16) });
    });
  },
  loadLibraryStatus(raw, media, season) {
    const mtype = media.type || this.data.typeName;
    const body = [{
      mtype, media_source: media.media_source || this.data.source, media_id: String(media.media_id || this.data.id),
      title: media.title || raw.title || raw.name, year: media.year || raw.year || ''
    }];
    if (mtype === '电视剧') body[0].season = season || 1;
    api.post('/api/v1/media/status', body).then((d) => {
      const row = Array.isArray(d) ? d[0] : d;
      if (!row) return;
      const inLib = !!(row.in_library || row.inLibrary || row.item_id || row.itemid);
      const sub = !!row.subscribed;
      let text = inLib ? '已入库' : (sub ? '已订阅' : '未入库');
      if (inLib && row.server) text += ' · ' + row.server;
      this.setData({ libraryStatus: text, subscribed: this.data.subscribed || sub });
    }).catch(() => {});
  },
  mapEpisodes(list) {
    return (Array.isArray(list) ? list : []).map((e, i) => ({
      key: 'ep:' + (e.episode_number || i), number: e.episode_number || (i + 1),
      title: e.name || e.title || ('第 ' + (e.episode_number || (i + 1)) + ' 集'),
      air: e.air_date || '', overview: e.overview || '', still: fmt.absImage(e.still_path || '')
    })).sort((a, b) => a.number - b.number);
  },
  onSeason(e) {
    const number = Number(e.currentTarget.dataset.number);
    const seasons = this.data.seasons.map((s) => Object.assign({}, s, { selected: s.number === number }));
    const chosen = seasons.filter((s) => s.selected)[0];
    this.setData({ seasons, selectedSeason: number, episodes: chosen ? this.mapEpisodes(chosen.epList) : [] });
    if (chosen && !chosen.epList.length) this.loadEpisodes(number, false);
  },
  loadEpisodes(season, silent) {
    const raw = this.data.raw || {};
    const tmdb = raw.tmdb_id || (this.data.source === 'themoviedb' ? this.data.id : '');
    if (!tmdb) return;
    if (!silent) this.setData({ epLoading: true });
    api.get('/api/v1/tmdb/' + encodeURIComponent(tmdb) + '/' + season).then((d) => {
      const arr = Array.isArray(d) ? d : [];
      const seasons = this.data.seasons.map((s) => s.number === season ? Object.assign({}, s, { epList: arr, episodes: s.episodes || arr.length }) : s);
      this.setData({ seasons, episodes: season === this.data.selectedSeason ? this.mapEpisodes(arr) : this.data.episodes, epLoading: false });
    }).catch(() => this.setData({ epLoading: false }));
  },
  openPerson(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.id) return;
    wx.navigateTo({ url: '/pages/person/person?id=' + encodeURIComponent(item.id) + '&name=' + encodeURIComponent(item.name || '') });
  },
  openRelated(e) { mp.openDetail(e.currentTarget.dataset.item); },
  openAdvancedSubscribe() {
    const app = getApp(); const raw = this.data.raw || {}; const m = this.data.media || {};
    if (app && app.globalData) {
      app.globalData.subEditDraft = {
        raw: Object.assign({}, raw, { name: m.title, year: m.year, type: m.type || this.data.typeName }),
        name: m.title, year: m.year, type: m.type || this.data.typeName, season: raw.season || 1
      };
    }
    wx.navigateTo({ url: '/pages/sub-edit/sub-edit?mode=new&type=' + encodeURIComponent(m.type || this.data.typeName) });
  },
  toggleSubscribe() {
    if (this.data.subLoading) return;
    const m = this.data.media || {};
    const raw = this.data.raw || {};
    if (this.data.subscribed) {
      const sub = this.data.rawSub || {};
      const id = sub.id || raw.subscribe_id;
      if (!id) { mp.toast('未找到订阅记录'); return; }
      this.setData({ subLoading: true });
      api.del('/api/v1/subscribe/' + id).then(() => { this.setData({ subscribed: false, subLoading: false }); mp.toast('已取消订阅'); })
        .catch((err) => { this.setData({ subLoading: false }); mp.toast((err && err.message) || '操作失败'); });
      return;
    }
    this.openAdvancedSubscribe();
  }
});
