const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '',
    clients: [], current: '', currentType: '', libraries: [], recent: [], playing: [],
    tab: 'libs', tabs: [{ id: 'libs', label: '媒体库' }, { id: 'recent', label: '最近入库' }, { id: 'playing', label: '正在观看' }]
  },
  onLoad() { mp.applyPage(this); this.loadClients(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.reload().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
  loadClients() {
    this.setData({ loading: true, error: '' });
    api.get('/api/v1/mediaserver/clients').then((data) => {
      const clients = Array.isArray(data) ? data : [];
      const cur = clients[0] || null;
      this.setData({ clients, current: cur ? cur.name : '', currentType: cur ? (cur.type || '') : '' });
      if (!cur) { this.setData({ loading: false }); return; }
      return this.loadAll(cur.name);
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载失败' }));
  },
  reload() {
    if (!this.data.current) return this.loadClients();
    return this.loadAll(this.data.current);
  },
  loadAll(server) {
    this.setData({ loading: true, error: '', current: server });
    const safe = (p, d) => p.catch(() => d);
    return Promise.all([
      api.get('/api/v1/mediaserver/library', { server, page: 1, count: 100 }),
      safe(api.get('/api/v1/mediaserver/latest', { server }), []),
      safe(api.get('/api/v1/mediaserver/playing', { server }), [])
    ]).then((res) => {
      const arr = Array.isArray(res[0]) ? res[0] : ((res[0] && res[0].items) || []);
      const libs = arr.map((x, i) => ({
        key: 'lib:' + (x.id || x.item_id || i), id: x.id || x.item_id || '', name: x.name || '媒体库', type: x.type || '', count: x.item_count || 0,
        image: fmt.absImage((x.image_list && x.image_list[0]) || x.image || ''), path: Array.isArray(x.path) ? x.path.join(' · ') : (x.path || '')
      }));
      const mapCard = (x, i) => ({ key: 'mc:' + i + ':' + (x.item_id || x.id || x.title), title: x.title || x.name || '未命名', subtitle: x.subtitle || x.episode_title || x.year || '', image: fmt.absImage(x.image || x.backdrop_path || x.poster || ''), initial: (x.title || x.name || '?').slice(0, 1), percent: Math.round(Number(x.percent || 0)), server: x.server || server, type: x.type || '', raw: x });
      this.setData({ loading: false, libraries: libs, recent: (Array.isArray(res[1]) ? res[1] : []).map(mapCard), playing: (Array.isArray(res[2]) ? res[2] : []).map(mapCard) });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载媒体库失败' }));
  },
  onClient(e) { const name = e.currentTarget.dataset.name; const c = this.data.clients.filter((x) => x.name === name)[0]; if (name && name !== this.data.current) { this.setData({ currentType: c ? (c.type || '') : '' }); this.loadAll(name); } },
  onTab(e) { this.setData({ tab: e.currentTarget.dataset.tab }); },
  openLibrary(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    wx.navigateTo({ url: '/pkg_media/library-detail/library-detail?server=' + encodeURIComponent(this.data.current) + '&libraryId=' + encodeURIComponent(item.id) + '&name=' + encodeURIComponent(item.name) + '&image=' + encodeURIComponent(item.image || '') });
  },
  openMedia(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    wx.showModal({ title: item.title, content: [item.subtitle || '', item.percent ? ('观看进度 ' + item.percent + '%') : '', '服务器：' + item.server].filter(Boolean).join('\n'), showCancel: false, confirmText: '知道了' });
  }
});
