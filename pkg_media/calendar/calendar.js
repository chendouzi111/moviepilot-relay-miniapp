const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function ymd(d) {
  const y = d.getFullYear(); const m = ('0' + (d.getMonth() + 1)).slice(-2); const day = ('0' + d.getDate()).slice(-2);
  return y + '-' + m + '-' + day;
}
function mondayOf(d) {
  const x = new Date(d.getTime()); const day = x.getDay() || 7; x.setDate(x.getDate() - (day - 1)); x.setHours(0, 0, 0, 0); return x;
}
Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', days: [], selected: '', weekLabel: '', today: '', isThisWeek: true },
  onLoad() {
    mp.applyPage(this);
    const now = new Date(); now.setHours(0, 0, 0, 0);
    this.todayStr = ymd(now);
    this.weekStart = mondayOf(now);
    this.setData({ today: this.todayStr });
    this.load();
  },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    const start = this.weekStart; const end = new Date(start.getTime() + 6 * 86400000);
    const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const map = {};
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getTime() + i * 86400000); const ds = ymd(d);
      map[ds] = { date: ds, label: i === 0 ? '周一' : weekNames[d.getDay()], day: ds.slice(8), month: ds.slice(5, 7), isToday: ds === this.todayStr, episodes: [] };
    }
    const label = (start.getMonth() + 1) + '月' + start.getDate() + '日 - ' + (end.getMonth() + 1) + '月' + end.getDate() + '日';
    this.setData({ weekLabel: label, isThisWeek: ymd(start) === ymd(mondayOf(new Date())) });
    return api.get('/api/v1/subscribe/calendar', { start: ymd(start), end: ymd(end), page: 1, count: 200 }).then((data) => {
      const items = (data && (data.items || data.list)) || [];
      items.forEach((it) => {
        if (!it || !it.date || !map[it.date]) return;
        const sub = it.subscribe || {};
        const eps = (it.episodes || []);
        if (!eps.length) {
          map[it.date].episodes.push({ key: it.date + ':movie:' + (sub.id || sub.media_id), title: sub.name || sub.title || '订阅作品', episode: '上映', poster: fmt.absImage(sub.poster || sub.poster_path || ''), initial: (sub.name || sub.title || '?').slice(0, 1), media: { media_source: sub.media_source, media_id: sub.media_id || sub.tmdb_id, type: sub.type || '电影', title: sub.name || sub.title } });
          return;
        }
        eps.forEach((ep) => {
          map[it.date].episodes.push({
            key: it.date + ':' + (sub.id || sub.media_id) + ':' + (ep.episode_number || 0),
            title: sub.name || sub.title || '订阅作品', episode: ep.name || (ep.episode_number ? ('第 ' + ep.episode_number + ' 集') : ''),
            poster: fmt.absImage(sub.poster || sub.poster_path || ''), initial: (sub.name || sub.title || '?').slice(0, 1),
            media: { media_source: sub.media_source, media_id: sub.media_id || sub.tmdb_id, type: sub.type || '电视剧', title: sub.name || sub.title }
          });
        });
      });
      const days = Object.keys(map).sort().map((k) => map[k]);
      let selected = this.data.selected;
      if (!selected || !map[selected]) {
        const firstWith = days.filter((d) => d.episodes.length)[0];
        selected = map[this.todayStr] ? this.todayStr : (firstWith ? firstWith.date : days[0].date);
      }
      this.setData({ loading: false, days, selected });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载日历失败' }));
  },
  prevWeek() { this.weekStart = new Date(this.weekStart.getTime() - 7 * 86400000); this.setData({ selected: '' }); this.load(); },
  nextWeek() { this.weekStart = new Date(this.weekStart.getTime() + 7 * 86400000); this.setData({ selected: '' }); this.load(); },
  thisWeek() { const now = new Date(); now.setHours(0, 0, 0, 0); this.weekStart = mondayOf(now); this.setData({ selected: '' }); this.load(); },
  onSelect(e) { this.setData({ selected: e.currentTarget.dataset.date }); },
  openDetail(e) { mp.openDetail(e.currentTarget.dataset.item); }
});
