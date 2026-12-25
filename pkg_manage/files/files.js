const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '',
    storages: [], storage: 'local', path: '/', items: [], stack: []
  },
  onLoad() { mp.applyPage(this); this.init(); },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  init() {
    this.setData({ loading: true, error: '' });
    api.get('/api/v1/storage/options').then((data) => {
      const list = Array.isArray(data) ? data : [];
      const storage = list[0] ? (list[0].id || list[0].name) : 'local';
      this.setData({ storages: list, storage });
      return this.list('/');
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载存储失败' }));
  },
  list(path) {
    this.setData({ loading: true, error: '' });
    const q = { page: 1, count: 100 };
    return api.request({
      url: '/api/v1/storage/list' + '?page=1&count=100',
      method: 'POST',
      data: { storage: this.data.storage, path, type: 'dir' },
      timeout: 60000
    }).then((data) => {
      const arr = Array.isArray(data) ? data : [];
      const items = arr.map((x, i) => ({
        key: 'f:' + (x.path || i),
        path: x.path || '',
        name: x.name || x.basename || x.path || '未命名',
        type: x.type || 'file',
        isDir: x.type === 'dir' || x.type === 'directory',
        size: fmt.formatSize(x.size || 0),
        modified: fmt.formatDate(x.modified || x.updated_at || x.mtime || ''),
        initial: (x.name || x.basename || '?').slice(0, 1)
      }));
      this.setData({ loading: false, path, items });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '读取目录失败' }));
  },
  openItem(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    if (item.isDir) { this.setData({ stack: this.data.stack.concat([this.data.path]) }); this.list(item.path); }
    else {
      wx.showModal({ title: item.name, content: item.path + '\n' + item.size, showCancel: false, confirmText: '知道了' });
    }
  },
  upDir() {
    const stack = this.data.stack.slice();
    const prev = stack.pop();
    if (prev) { this.setData({ stack }); this.list(prev); }
  }
});
