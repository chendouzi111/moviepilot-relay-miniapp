const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '',
    storages: [], storage: 'local', storageIdx: 0, path: '/', items: [], stack: [], busy: false
  },
  onLoad() { mp.applyPage(this); this.init(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.list(this.data.path).then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  init() {
    this.setData({ loading: true, error: '' });
    api.get('/api/v1/storage/options').then((data) => {
      const list = Array.isArray(data) ? data : [];
      const storage = list[0] ? (list[0].id || list[0].name) : 'local';
      this.setData({ storages: list, storage, storageIdx: 0, stack: [] });
      return this.list('/');
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载存储失败' }));
  },
  onStorage(e) {
    const idx = Number(e.detail.value) || 0;
    const st = this.data.storages[idx]; if (!st) return;
    const storage = st.id || st.name;
    this.setData({ storageIdx: idx, storage, path: '/', stack: [], items: [] });
    this.list('/');
  },
  list(path) {
    this.setData({ loading: true, error: '' });
    return api.request({
      url: '/api/v1/storage/list?page=1&count=200', method: 'POST',
      data: { storage: this.data.storage, path, type: 'dir' }, timeout: 60000
    }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && data.items) || []);
      const items = arr.map((x, i) => ({
        key: 'f:' + (x.path || i), path: x.path || '', name: x.name || x.basename || x.path || '未命名',
        type: x.type || 'file', isDir: x.type === 'dir' || x.type === 'directory',
        size: fmt.formatSize(x.size || 0), sizeBytes: x.size || 0,
        modified: fmt.formatDate(x.modify_time || x.modified || x.updated_at || x.mtime || ''),
        extension: x.extension || '', initial: (x.name || x.basename || '?').slice(0, 1),
        raw: Object.assign({}, x, { storage: this.data.storage })
      })).sort((a, b) => (b.isDir ? 1 : 0) - (a.isDir ? 1 : 0) || a.name.localeCompare(b.name));
      this.setData({ loading: false, path, items });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '读取目录失败' }));
  },
  openItem(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    if (item.isDir) { this.setData({ stack: this.data.stack.concat([this.data.path]) }); this.list(item.path); }
    else this.fileInfo(item, false);
  },
  fileInfo(item, isDir) {
    const body = item.raw || { storage: this.data.storage, type: item.type, path: item.path, name: item.name };
    wx.showModal({
      title: item.name, showCancel: false, confirmText: '知道了',
      content: ['类型：' + (item.isDir ? '文件夹' : '文件'), '路径：' + item.path, '存储：' + this.data.storage, '大小：' + (item.size || '0 B'), item.modified ? ('修改：' + item.modified) : ''].filter(Boolean).join('\n')
    });
  },
  fileActions(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    wx.showActionSheet({ itemList: ['信息', '重命名', '新建子文件夹', '删除'], success: (res) => {
      if (res.tapIndex === 0) this.fileInfo(item);
      else if (res.tapIndex === 1) this.renameItem(item);
      else if (res.tapIndex === 2) { if (item.isDir) this.mkdirIn(item); else mp.toast('只有文件夹可新建子文件夹'); }
      else if (res.tapIndex === 3) this.deleteItem(item);
    } });
  },
  mkdir() {
    const name = (this.data.path.split('/').pop() || '/');
    const dir = { isDir: true, path: this.data.path, name, type: 'dir', raw: { storage: this.data.storage, type: 'dir', path: this.data.path, name } };
    this.mkdirIn(dir);
  },
  mkdirIn(dir) {
    wx.showModal({ title: '新建文件夹', editable: true, placeholderText: '文件夹名称', success: (r) => {
      if (!r.confirm) return;
      const name = String(r.content || '').trim();
      if (!name) { mp.toast('请输入名称'); return; }
      if (name.indexOf('/') >= 0 || name.indexOf('\\') >= 0) { mp.toast('名称不能包含路径分隔符'); return; }
      const body = dir.raw || { storage: this.data.storage, type: 'dir', path: dir.path, name: dir.name };
      api.request({ url: '/api/v1/storage/mkdir?name=' + encodeURIComponent(name), method: 'POST', data: body }).then(() => {
        mp.toast('已创建'); this.list(this.data.path);
      }).catch((err) => mp.toast((err && err.message) || '创建失败'));
    } });
  },
  renameItem(item) {
    wx.showModal({ title: '重命名', editable: true, value: item.name, placeholderText: '新名称', success: (r) => {
      if (!r.confirm) return;
      const newName = String(r.content || '').trim();
      if (!newName || newName === item.name) return;
      if (newName.indexOf('/') >= 0 || newName.indexOf('\\') >= 0) { mp.toast('名称不能包含路径分隔符'); return; }
      const body = item.raw || { storage: this.data.storage, type: item.type, path: item.path, name: item.name };
      const q = '?new_name=' + encodeURIComponent(newName) + (item.isDir ? '&recursive=true' : '');
      api.request({ url: '/api/v1/storage/rename' + q, method: 'POST', data: body, timeout: 180000 }).then(() => {
        mp.toast('已重命名'); this.list(this.data.path);
      }).catch((err) => mp.toast((err && err.message) || '重命名失败'));
    } });
  },
  deleteItem(item) {
    wx.showModal({ title: '删除' + (item.isDir ? '文件夹' : '文件'), content: '确定删除「' + item.name + '」吗？' + (item.isDir ? '目录内所有内容也会被删除，' : '') + '无法恢复。', confirmColor: '#EB6B9E', success: (r) => {
      if (!r.confirm) return;
      const body = item.raw || { storage: this.data.storage, type: item.type, path: item.path, name: item.name };
      api.request({ url: '/api/v1/storage/delete', method: 'POST', data: body, timeout: 120000 }).then(() => {
        mp.toast('已删除'); this.list(this.data.path);
      }).catch((err) => mp.toast((err && err.message) || '删除失败'));
    } });
  },
  upDir() {
    const stack = this.data.stack.slice();
    const prev = stack.pop();
    if (prev !== undefined) { this.setData({ stack }); this.list(prev || '/'); }
  }
});
