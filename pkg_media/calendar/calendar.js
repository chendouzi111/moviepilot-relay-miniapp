const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function ymd(d) {
  const y = d.getFullYear(); const m = ('0' + (d.getMonth() + 1)).slice(-2); const day = ('0' + d.getDate()).slice(-2);
  return y + '-' + m + '-' + day;
}
Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', days: [], selected: '' },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + 28 * 86400000);
    const q = { start: ymd(start), end: ymd(end), page: 1, count: 200 };
    api.get('/api/v1/subscribe/calendar', q).then((data) => {
      const items = (data && (data.items || data.list)) || [];
      const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      const map = {};
      items.forEach((it) => {
        if (!it || !it.date) return;
        if (!map[it.date]) map[it.date] = { date: it.date, label: weekNames[new Date(it.date + 'T00:00:00').getDay()], day: it.date.slice(8), month: it.date.slice(5, 7), episodes: [] };
        const sub = it.subscribe || {};
        (it.episodes || []).forEach((ep) => {
          map[it.date].episodes.push({
            key: it.date + ':' + (sub.id || sub.media_id) + ':' + (ep.episode_number || 0),
            title: sub.name || sub.title || '订阅作品',
            episode: ep.name || (ep.episode_number ? ('第 ' + ep.episode_number + ' 集') : ''),
            poster: fmt.absImage(sub.poster || sub.poster_path || ''),
            initial: (sub.name || sub.title || '?').slice(0, 1),
            media: { media_source: sub.media_source, media_id: sub.media_id || sub.tmdb_id, type: sub.type || '电视剧', title: sub.name || sub.title }
          });
        });
      });
      const today = ymd(start);
      const days = Object.keys(map).sort().map((k) => map[k]);
      this.setData({ loading: false, days, selected: map[today] ? today : (days[0] ? days[0].date : '') });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载日历失败' }));
  },
  onSelect(e) { this.setData({ selected: e.currentTarget.dataset.date }); },
  openDetail(e) { mp.openDetail(e.currentTarget.dataset.item); }
});
