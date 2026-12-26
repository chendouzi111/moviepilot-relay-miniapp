const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function norm(x, i) {
  const labels = String(x.plugin_label || x.labels || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
  return {
    key: 'p:' + (x.id || i),
    id: x.id || '',
    name: x.plugin_name || x.name || x.id || '插件',
    desc: x.plugin_desc || x.description || '',
    version: x.plugin_version || x.version || '',
    author: x.plugin_author || x.author || '',
    icon: fmt.absImage(x.plugin_icon || x.icon || ''),
    state: x.state === true || x.state === 'enabled' || x.enabled === true,
    enabledText: (x.state === true || x.state === 'enabled' || x.enabled === true) ? '停用' : '启用',
    installed: x.installed === true,
    hasPage: !!x.has_page,
    hasUpdate: !!x.has_update,
    runtime: x.runtime_status || '',
    labels,
    installCount: x.install_count || 0,
    rating: x.average_rating ? Number(x.average_rating).toFixed(1) : '',
    repoUrl: x.repo_url || '',
    sourceId: x.source_plugin_id || '',
    busy: false
  };
}
Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', tab: 'installed', items: [], all: [], keyword: '', label: '', labels: [] },
  onLoad(options) { mp.applyPage(this); if (options && options.tab) this.setData({ tab: options.tab }); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  onTab(e) { const tab = e.currentTarget.dataset.tab; if (tab === this.data.tab) return; this.setData({ tab, items: [], all: [], label: '' }); this.load(); },
  onInput(e) { this.setData({ keyword: e.detail.value }); this.filter(); },
  onLabel(e) { const label = e.currentTarget.dataset.label || ''; this.setData({ label: this.data.label === label ? '' : label }); this.filter(); },
  filter() {
    const kw = String(this.data.keyword || '').toLowerCase();
    const label = this.data.label;
    const all = this.data.all || [];
    this.setData({
      items: all.filter((x) => (!kw || x.name.toLowerCase().indexOf(kw) >= 0 || x.desc.toLowerCase().indexOf(kw) >= 0 || x.author.toLowerCase().indexOf(kw) >= 0) && (!label || x.labels.indexOf(label) >= 0))
    });
  },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/plugin/', { state: this.data.tab, page: 1, count: 200 }, { timeout: 60000 }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      const all = arr.map(norm);
      const labelSet = {};
      all.forEach((x) => x.labels.forEach((l) => { labelSet[l] = (labelSet[l] || 0) + 1; }));
      const labels = Object.keys(labelSet).sort((a, b) => labelSet[b] - labelSet[a]).slice(0, 16);
      this.setData({ loading: false, all, labels });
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
  openLogs(e) {
    const id = e.currentTarget.dataset.id;
    const name = e.currentTarget.dataset.name || id;
    wx.navigateTo({ url: '/pkg_system/plugin-logs/plugin-logs?id=' + encodeURIComponent(id) + '&name=' + encodeURIComponent(name) });
  },
  install(e) {
    const id = e.currentTarget.dataset.id;
    const force = e.currentTarget.dataset.force === '1';
    if (!id) return;
    mp.loading(force ? '正在更新插件…' : '正在安装插件…');
    api.get('/api/v1/plugin/install/' + encodeURIComponent(id), { force: true }, { timeout: 180000 }).then(() => {
      mp.hideLoading(); mp.toast(force ? '更新成功' : '安装成功'); this.load();
    }).catch((err) => { mp.hideLoading(); mp.toast((err && err.message) || '安装失败'); });
  },
  reload(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    api.post('/api/v1/plugin/reload/' + encodeURIComponent(id), {}, { timeout: 60000 }).then((d) => {
      mp.toast((d && d.message) || '已重载'); this.load();
    }).catch((err) => mp.toast((err && err.message) || '重载失败'));
  },
  reset(e) {
    const id = e.currentTarget.dataset.id;
    const name = e.currentTarget.dataset.name || id;
    wx.showModal({ title: '重置插件', content: '将清空「' + name + '」的配置与运行数据，确定继续？', confirmColor: '#EB6B9E', success: (r) => {
      if (!r.confirm) return;
      api.get('/api/v1/plugin/reset/' + encodeURIComponent(id)).then(() => { mp.toast('已重置'); this.load(); }).catch((err) => mp.toast((err && err.message) || '重置失败'));
    } });
  },
  uninstall(e) {
    const id = e.currentTarget.dataset.id;
    const name = e.currentTarget.dataset.name || id;
    wx.showModal({ title: '卸载插件', content: '确定卸载「' + name + '」吗？配置会被保留或按服务端规则清理。', confirmColor: '#EB6B9E', success: (r) => {
      if (!r.confirm) return;
      api.del('/api/v1/plugin/' + encodeURIComponent(id)).then(() => { mp.toast('已卸载'); this.load(); }).catch((err) => mp.toast((err && err.message) || '卸载失败'));
    } });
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
