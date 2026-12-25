const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function castOf(data) {
  const arr = fmt.safeArray(data.cast || data.actors || (data.credits && data.credits.cast) || []);
  return arr.slice(0, 12).map((p, i) => ({
    key: 'cast:' + i,
    name: p.name || p.original_name || p.character || '演员',
    role: p.character || p.role || p.job || '',
    avatar: fmt.absImage(p.profile_path || p.avatar || p.image || ''),
    initial: (p.name || '?').slice(0, 1)
  }));
}
function seasonsOf(data) {
  const arr = fmt.safeArray(data.seasons || data.season_info || []);
  return arr.slice(0, 20).map((s, i) => ({
    key: 'season:' + (s.season_number || i),
    name: s.name || (s.season_number ? ('第 ' + s.season_number + ' 季') : '正片'),
    number: s.season_number || i + 1,
    episodes: s.episode_count || s.episodes || 0,
    air: s.air_date || s.release_date || ''
  }));
}
function tagsOf(data) {
  const g = data.genres || data.genre || [];
  if (Array.isArray(g)) return g.map((x) => (typeof x === 'string' ? x : (x && x.name) || '')).filter(Boolean).slice(0, 8);
  if (typeof g === 'string') return g.split(/[,\/]/).map((x) => x.trim()).filter(Boolean).slice(0, 8);
  return [];
}

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '',
    source: '', id: '', typeName: '电影', media: {}, tags: [], cast: [], seasons: [],
    subscribed: false, subLoading: false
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
      media.meta = [media.year, media.type, media.runtime ? (media.runtime + ' 分钟') : '', media.release_date].filter(Boolean).join(' · ');
      media.voteText = media.vote ? Number(media.vote).toFixed(1) : '';
      media.overview = media.overview || '暂无简介';
      const sub = res[1];
      const subscribed = !!(sub && (sub.id || sub.media_id));
      this.setData({
        loading: false, media, tags: tagsOf(raw), cast: castOf(raw), seasons: seasonsOf(raw), subscribed,
        raw: raw, rawSub: sub || {}
      });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载详情失败' }));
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
    const payload = {
      name: m.title || raw.title || raw.name,
      year: m.year || raw.year || '',
      type: m.type || raw.type || this.data.typeName,
      media_source: m.media_source || this.data.source || raw.media_source || 'themoviedb',
      media_id: String(m.media_id || this.data.id),
      season: raw.season || m.season || 1,
      poster: m.poster || raw.poster_path || '',
      backdrop: m.backdrop || raw.backdrop_path || '',
      description: m.overview || raw.overview || '',
      vote: m.vote || raw.vote_average || 0
    };
    this.setData({ subLoading: true });
    api.post('/api/v1/subscribe/', payload).then(() => { this.setData({ subscribed: true, subLoading: false }); mp.toast('订阅成功'); })
      .catch((err) => { this.setData({ subLoading: false }); mp.toast((err && err.message) || '订阅失败'); });
  }
});
