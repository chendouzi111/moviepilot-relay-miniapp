const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', clients: [], current: '', libraries: [] },
  onLoad() { mp.applyPage(this); this.loadClients(); },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
  loadClients() {
    this.setData({ loading: true, error: '' });
    api.get('/api/v1/mediaserver/clients').then((data) => {
      const clients = Array.isArray(data) ? data : [];
      const cur = clients[0] ? clients[0].name : '';
      this.setData({ clients, current: cur });
      if (!cur) { this.setData({ loading: false }); return; }
      return this.loadLibraries(cur);
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载失败' }));
  },
  loadLibraries(server) {
    this.setData({ loading: true, current: server, error: '' });
    return api.get('/api/v1/mediaserver/library', { server, page: 1, count: 50 }).then((data) => {
      const arr = Array.isArray(data) ? data : [];
      this.setData({
        loading: false,
        libraries: arr.map((x, i) => ({
          key: 'lib:' + (x.id || i),
          name: x.name || '媒体库',
          type: x.type || '',
          count: x.item_count || 0,
          image: fmt.absImage((x.image_list && x.image_list[0]) || x.image || ''),
          path: Array.isArray(x.path) ? x.path.join(' · ') : (x.path || '')
        }))
      });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载媒体库失败' }));
  },
  onClient(e) { const name = e.currentTarget.dataset.name; if (name && name !== this.data.current) this.loadLibraries(name); }
});
