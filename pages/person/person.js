const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', id: '', name: '', person: {}, works: [], keyword: '' },
  onLoad(o) { mp.applyPage(this); this.setData({ id: decodeURIComponent(o.id || ''), name: decodeURIComponent(o.name || '') }); this.load(); },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    const id = this.data.id;
    this.setData({ person: {}, works: [] });
    api.get('/api/v1/tmdb/person/' + encodeURIComponent(id)).then((p) => { if (p) this.setData({ person: this.normPerson(p, this.data.name) }); }).catch(() => {});
    return api.get('/api/v1/tmdb/person/credits/' + encodeURIComponent(id)).then((d) => {
      const arr = Array.isArray(d) ? d : [];
      const works = arr.filter((x) => x && (x.title || x.name)).map((x, i) => {
        const m = fmt.normalizeMedia(x);
        m.key = 'w:' + i + ':' + m.media_source + ':' + m.media_id;
        m.initial = (m.title || '?').slice(0, 1);
        m.meta = [m.year, m.type, m.vote ? ('★ ' + Number(m.vote).toFixed(1)) : ''].filter(Boolean).join(' · ');
        return m;
      });
      this.setData({ loading: false, works });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载人物信息失败' }));
  },
  normPerson(p, fallback) {
    const img = p.images || {};
    const path = (img.large || img.common || img.medium || img.normal || img.small || p.profile_path || '');
    return {
      name: p.name || fallback || '人物', initial: (p.name || fallback || '?').slice(0, 1),
      avatar: fmt.absImage(path || ''),
      meta: [p.known_for_department === 'Acting' ? '演员' : (p.known_for_department === 'Directing' ? '导演' : p.known_for_department || ''), p.birthday ? ('生于 ' + p.birthday) : '', p.place_of_birth || ''].filter(Boolean).join(' · '),
      biography: p.biography || p.overview || '暂无简介'
    };
  },
  openWork(e) { mp.openDetail(e.currentTarget.dataset.item); },
  onInput(e) { this.setData({ keyword: e.detail.value }); }
});
