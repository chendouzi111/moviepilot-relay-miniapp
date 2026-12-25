const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function card(m, i) {
  const x = fmt.normalizeMedia(m);
  x.key = 'cp:' + i + ':' + x.media_source + ':' + x.media_id;
  x.initial = (x.title || '?').slice(0, 1);
  x.meta = [x.year, x.type, x.vote ? ('★ ' + Number(x.vote).toFixed(1)) : ''].filter(Boolean).join(' · ');
  x.subCount = m.count || m.sub_count || m.popularity || 0;
  x.raw = m;
  return x;
}
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '', tab: 'movie', keyword: '',
    items: [], shares: [], history: [], medals: [], medalState: '',
    tabs: [{ id: 'movie', label: '热门电影' }, { id: 'tv', label: '热门剧集' }, { id: 'shares', label: '社区分享' }, { id: 'history', label: '订阅历史' }, { id: 'medals', label: '社区勋章' }]
  },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  onTab(e) { const tab = e.currentTarget.dataset.tab; if (tab === this.data.tab) return; this.setData({ tab, items: [], shares: [], history: [], medals: [] }); this.load(); },
  onSearch(e) { this.setData({ keyword: e.detail.value }); },
  doSearch() { this.load(); },
  load() {
    this.setData({ loading: true, error: '' });
    const tab = this.data.tab;
    if (tab === 'medals') {
      return api.get('/api/v1/github/community').then((d) => {
        const data = d || {};
        const arr = Array.isArray(data.medals) ? data.medals : [];
        this.setData({
          loading: false, medalState: data.state || '',
          medals: arr.map((m, i) => ({
            key: 'md:' + i, name: m.name || m.title || m.id || '社区勋章', desc: m.description || m.desc || '',
            tier: m.tier || m.level || '', icon: m.icon || m.image || m.medal_icon || '', raw: m
          }))
        });
      }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载社区勋章失败' }));
    }
    if (tab === 'shares') {
      return api.get('/api/v1/subscribe/shares', { page: 1, count: 40, name: this.data.keyword || '' }).then((data) => {
        const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
        this.setData({
          loading: false, shares: arr.map((x, i) => {
            const m = fmt.normalizeMedia(x);
            return {
              key: 'sh:' + i + ':' + (x.id || m.title), title: x.share_title || m.title || '订阅分享', user: x.share_user || x.username || '',
              desc: x.share_comment || m.overview || '', year: m.year, type: m.type, poster: m.poster || fmt.absImage(x.poster || x.poster_path || ''), initial: (x.share_title || m.title || '?').slice(0, 1), raw: x
            };
          })
        });
      }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载社区分享失败' }));
    }
    if (tab === 'history') {
      const safe = (p) => p.catch(() => []);
      return Promise.all([safe(api.get('/api/v1/subscribe/history/' + encodeURIComponent('电影'), { page: 1, count: 40 })), safe(api.get('/api/v1/subscribe/history/' + encodeURIComponent('电视剧'), { page: 1, count: 40 }))]).then((res) => {
        const list = (Array.isArray(res[0]) ? res[0] : []).concat(Array.isArray(res[1]) ? res[1] : []);
        const kw = String(this.data.keyword || '').trim().toLowerCase();
        const history = list.filter((x) => !kw || String(x.name || '').toLowerCase().indexOf(kw) >= 0).map((x, i) => ({
          key: 'hs:' + (x.id || i), id: x.id, name: x.name || '订阅记录', type: x.type || '', year: x.year || '',
          season: x.season ? ('第 ' + x.season + ' 季') : '', poster: fmt.absImage(x.poster || x.poster_path || ''), initial: (x.name || '?').slice(0, 1), raw: x
        }));
        this.setData({ loading: false, history });
      }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载订阅历史失败' }));
    }
    const stype = tab === 'tv' ? '电视剧' : '电影';
    return api.get('/api/v1/subscribe/popular', { stype, page: 1, count: 30 }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      const kw = String(this.data.keyword || '').trim().toLowerCase();
      this.setData({ loading: false, items: arr.map(card).filter((x) => !kw || String(x.title || '').toLowerCase().indexOf(kw) >= 0) });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载社区热门失败' }));
  },
  openDetail(e) { mp.openDetail(e.currentTarget.dataset.item); },
  toSearch() { wx.navigateTo({ url: '/pages/search/search' }); },
  forkShare(e) {
    const item = e.currentTarget.dataset.item; if (!item) return;
    wx.showModal({ title: '复用订阅', content: '将「' + item.title + '」的订阅规则添加到我的订阅？', success: (r) => {
      if (!r.confirm) return;
      api.post('/api/v1/subscribe/fork', item.raw || item).then(() => { mp.toast('已复用订阅'); this.setData({ tab: 'movie' }); this.load(); })
        .catch((err) => mp.toast((err && err.message) || '复用失败'));
    } });
  },
  resubscribe(e) {
    const item = e.currentTarget.dataset.item; if (!item || !item.raw) return;
    const body = Object.assign({}, item.raw || {});
    ['id', 'poster', 'backdrop', 'vote', 'description', 'lack_episode', 'completed_episode', 'completed_tracks', 'note', 'state', 'last_update', 'username', 'current_priority', 'episode_priority', 'date', 'execution_status', 'last_search'].forEach((k) => delete body[k]);
    api.post('/api/v1/subscribe/', body).then(() => { mp.toast('已重新订阅'); this.load(); }).catch((err) => mp.toast((err && err.message) || '订阅失败'));
  },
  deleteHistory(e) {
    const item = e.currentTarget.dataset.item; if (!item) return;
    wx.showModal({ title: '删除订阅历史', content: '确定删除「' + item.name + '」的历史记录吗？', confirmColor: '#EB6B9E', success: (r) => {
      if (!r.confirm) return;
      api.del('/api/v1/subscribe/history/' + item.id).then(() => { mp.toast('已删除'); this.load(); }).catch((err) => mp.toast((err && err.message) || '删除失败'));
    } });
  }
});
