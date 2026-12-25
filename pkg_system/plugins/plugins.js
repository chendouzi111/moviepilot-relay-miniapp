const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function norm(x, i) {
  return {
    key: 'p:' + (x.id || i),
    id: x.id || '',
    name: x.plugin_name || x.name || x.id || '插件',
    desc: x.plugin_desc || x.description || '',
    version: x.plugin_version || x.version || '',
    author: x.plugin_author || x.author || '',
    icon: fmt.absImage(x.plugin_icon || x.icon || ''),
    state: x.state === true || x.state === 'enabled' || x.enabled === true,
    enabledText: (x.state === true || x.enabled === true) ? '已启用' : '已停用',
    installing: false
  };
}
Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', tab: 'installed', items: [], keyword: '' },
  onLoad(options) { mp.applyPage(this); if (options && options.tab) this.setData({ tab: options.tab }); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  onTab(e) { const tab = e.currentTarget.dataset.tab; if (tab === this.data.tab) return; this.setData({ tab, items: [] }); this.load(); },
  onInput(e) { this.setData({ keyword: e.detail.value }); this.filter(); },
  filter() {
    const kw = String(this.data.keyword || '').toLowerCase();
    const all = this.data.all || [];
    this.setData({ items: all.filter((x) => !kw || x.name.toLowerCase().indexOf(kw) >= 0 || x.desc.toLowerCase().indexOf(kw) >= 0) });
  },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/plugin/', { state: this.data.tab, page: 1, count: 100 }, { timeout: 60000 }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      const all = arr.map(norm);
      this.setData({ loading: false, all, items: all });
      this.filter();
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载插件失败' }));
  },
  openConfig(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pkg_system/plugin-config/plugin-config?id=' + encodeURIComponent(id) });
  },
  openPage(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pkg_system/plugin-page/plugin-page?id=' + encodeURIComponent(id) });
  },
  install(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    mp.loading('正在安装插件…');
    api.get('/api/v1/plugin/install/' + encodeURIComponent(id), { force: true }, { timeout: 180000 }).then(() => {
      mp.hideLoading(); mp.toast('安装成功'); this.load();
    }).catch((err) => { mp.hideLoading(); mp.toast((err && err.message) || '安装失败'); });
  },
  toggle(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.id) return;
    api.get('/api/v1/plugin/' + encodeURIComponent(item.id)).then((cfg) => {
      const full = Object.assign({}, cfg || {});
      full.enabled = !(full.enabled === true || item.state);
      return api.put('/api/v1/plugin/' + encodeURIComponent(item.id), full).then(() => { mp.toast(full.enabled ? '已启用' : '已停用'); this.load(); });
    }).catch((err) => mp.toast((err && err.message) || '操作失败'));
  }
});
