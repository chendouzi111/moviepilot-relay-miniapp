const api = require('../../utils/api');
const mp = require('../../utils/mp');

const META = {
  Downloaders: { title: '下载器管理', desc: '下载器连接与路径映射', add: '新增下载器' },
  MediaServers: { title: '媒体服务器', desc: 'Emby / Jellyfin / 飞牛影视等', add: '新增媒体服务器' },
  Directories: { title: '目录与整理', desc: '下载目录、媒体库目录与整理策略', add: '新增目录配置' }
};
const TEMPLATES = {
  Downloaders: [
    { name: 'qBittorrent', type: 'qbittorrent', enabled: true, default: false, config: { host: 'http://host:8080', username: 'admin', password: '' }, path_mapping: [] },
    { name: 'Transmission', type: 'transmission', enabled: true, default: false, config: { host: 'http://host:9091', username: '', password: '' }, path_mapping: [] }
  ],
  MediaServers: [
    { name: 'Emby', type: 'emby', enabled: true, config: { host: 'http://host:8096', api_key: '' } },
    { name: 'Jellyfin', type: 'jellyfin', enabled: true, config: { host: 'http://host:8096', api_key: '' } },
    { name: 'Plex', type: 'plex', enabled: true, config: { host: 'http://host:32400', token: '' } }
  ],
  Directories: [
    { name: '', storage: 'local', download_path: '/media', priority: 0, monitor_type: 'downloader', media_type: '', media_category: '', transfer_type: 'copy', library_storage: 'local', download_category_folder: true, library_path: '/media', overwrite_mode: 'latest', library_type_folder: true, renaming: true, library_category_folder: true, scraping: true, notify: true, download_type_folder: true }
  ]
};
function labelOf(kind, x, i) {
  if (kind === 'Directories') return x.library_path || x.download_path || ('目录 ' + (i + 1));
  return x.name || x.type || ('配置 ' + (i + 1));
}
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, saving: false, error: '', kind: 'Downloaders',
    title: '', desc: '', addText: '', items: [], sheet: { show: false, idx: -1, title: '', text: '', isNew: false }, typeIdx: 0,
    templates: []
  },
  onLoad(o) {
    mp.applyPage(this);
    const kind = o.kind || 'Downloaders';
    const meta = META[kind] || META.Downloaders;
    this.setData({ kind, title: meta.title, desc: meta.desc, addText: meta.add, templates: (TEMPLATES[kind] || []).map((t) => ({ label: t.name || '配置' })) });
    this.load();
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/system/setting/' + this.data.kind).then((d) => {
      const val = d && d.value !== undefined ? d.value : [];
      const arr = Array.isArray(val) ? val : [];
      this.rawList = arr;
      const items = arr.map((x, i) => ({
        key: 'c:' + i, idx: i, name: labelOf(this.data.kind, x, i),
        meta: [x.type || '', x.enabled === false ? '已停用' : '已启用', x.default ? '默认' : ''].filter(Boolean).join(' · '),
        enabled: x.enabled !== false, raw: x,
        sub: this.data.kind === 'Directories' ? [x.download_path ? ('下载 ' + x.download_path) : '', x.library_path ? ('入库 ' + x.library_path) : '', x.transfer_type || ''].filter(Boolean).join(' → ') : Object.keys(x.config || {}).filter((k) => !/pass|token|key|cookie|secret/i.test(k)).map((k) => k + '=' + x.config[k]).slice(0, 3).join(' · ')
      }));
      this.setData({ loading: false, items });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载配置失败' }));
  },
  saveList(arr, msg) {
    this.setData({ saving: true });
    return api.post('/api/v1/system/setting/' + this.data.kind, JSON.stringify(arr)).then(() => {
      this.setData({ saving: false }); mp.toast(msg || '已保存'); this.load();
    }).catch((err) => { this.setData({ saving: false }); mp.toast((err && err.message) || '保存失败'); });
  },
  toggleItem(e) {
    if (this.data.kind === 'Directories') { mp.toast('目录配置请在编辑中修改'); return; }
    const idx = Number(e.currentTarget.dataset.idx);
    const arr = (this.rawList || []).map((x, i) => i === idx ? Object.assign({}, x, { enabled: !(x.enabled !== false) }) : x);
    this.saveList(arr, '已更新启用状态');
  },
  editItem(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const arr = this.rawList || []; const x = arr[idx]; if (!x) return;
    this.setData({ sheet: { show: true, idx, title: this.data.items[idx].name, text: JSON.stringify(x, null, 2), isNew: false }, typeIdx: 0 });
  },
  addItem() {
    const list = TEMPLATES[this.data.kind] || [];
    if (!list.length) return;
    const tpl = list[this.data.typeIdx] || list[0];
    this.setData({ sheet: { show: true, idx: -1, title: '新增：' + (tpl.name || '配置'), text: JSON.stringify(tpl, null, 2), isNew: true }, typeIdx: this.data.typeIdx || 0 });
  },
  onTemplate(e) {
    const idx = Number(e.detail.value) || 0; const list = TEMPLATES[this.data.kind] || []; const tpl = list[idx]; if (!tpl) return;
    this.setData({ typeIdx: idx, 'sheet.title': '新增：' + (tpl.name || '配置'), 'sheet.text': JSON.stringify(tpl, null, 2) });
  },
  onSheetInput(e) { this.setData({ 'sheet.text': e.detail.value }); },
  closeSheet() { this.setData({ 'sheet.show': false }); },
  noop() {},
  saveSheet() {
    let obj;
    try { obj = JSON.parse(this.data.sheet.text || ''); } catch (e) { mp.toast('JSON 格式不正确'); return; }
    const arr = (this.rawList || []).slice();
    if (this.data.sheet.isNew) arr.push(obj); else arr[this.data.sheet.idx] = obj;
    this.saveList(arr, this.data.sheet.isNew ? '已新增' : '已保存').then(() => this.closeSheet());
  },
  deleteItem(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const arr = (this.rawList || []).slice(); const x = arr[idx]; if (!x) return;
    wx.showModal({ title: '删除配置', content: '确定删除「' + labelOf(this.data.kind, x, idx) + '」吗？', confirmColor: '#EB6B9E', success: (r) => {
      if (!r.confirm) return;
      arr.splice(idx, 1);
      this.saveList(arr, '已删除');
    } });
  }
});
