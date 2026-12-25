const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function mapSub(item) {
  const m = fmt.normalizeMedia(item);
  const state = String(item.state || 'R').toUpperCase();
  m.key = 'sub:' + (item.id || m.media_id);
  m.id = item.id;
  m.state = state;
  m.stateText = state === 'P' || state === 'S' ? '已暂停' : '追更中';
  m.seasonText = item.season ? ('第 ' + item.season + ' 季') : '';
  m.meta = [m.year, m.type, m.seasonText, m.vote ? ('★ ' + Number(m.vote).toFixed(1)) : ''].filter(Boolean).join(' · ');
  m.initial = (m.title || '?').slice(0, 1);
  m.raw = item;
  return m;
}

Page({
  data: {
    night: true, theme: 'night', mpStyle: '',
    loading: true, error: '', items: [], all: [], filter: 'all', keyword: '',
    filesSheet: { show: false, title: '', loading: false, episodes: [] },
    tabs: [{ id: 'all', label: '全部' }, { id: 'R', label: '追更中' }, { id: 'P', label: '已暂停' }]
  },
  onLoad() {
    mp.applyPage(this);
    this.load();
  },
  onShow() {
    mp.applyPage(this);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 1 });
  },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  openSearch() { wx.navigateTo({ url: '/pages/search/search' }); },
  onTab(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ filter: id, items: this.applyFilter(this.data.all, id) });
  },
  applyFilter(all, filter) {
    const kw = String(this.data.keyword || '').trim().toLowerCase();
    const list = kw ? all.filter((x) => String(x.title || '').toLowerCase().indexOf(kw) >= 0) : all;
    if (filter === 'all') return list;
    if (filter === 'P') return list.filter((x) => x.state === 'P' || x.state === 'S');
    return list.filter((x) => x.state === 'R');
  },
  onSearch(e) { this.setData({ keyword: e.detail.value }); this.setData({ items: this.applyFilter(this.data.all, this.data.filter) }); },
  openNew() {
    const app = getApp(); if (app && app.globalData) app.globalData.subEditDraft = null;
    wx.navigateTo({ url: '/pages/sub-edit/sub-edit?mode=new' });
  },
  openDefault() { wx.navigateTo({ url: '/pages/sub-edit/sub-edit?mode=default&type=' + encodeURIComponent('电影') }); },
  openEdit(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.raw) return;
    const app = getApp(); if (app && app.globalData) app.globalData.subEditDraft = { raw: item.raw, name: item.title, year: item.year, type: item.type, season: item.raw.season };
    wx.navigateTo({ url: '/pages/sub-edit/sub-edit?mode=edit&id=' + item.id });
  },
  openFiles(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.id) return;
    this.setData({ filesSheet: { show: true, title: item.title, loading: true, episodes: [] } });
    api.get('/api/v1/subscribe/files/' + item.id, null, { timeout: 60000 }).then((d) => {
      const eps = (d && d.episodes) || {};
      const list = Object.keys(eps).map((k) => {
        const ep = eps[k] || {};
        const dl = (ep.download || []).map((f) => ({ name: f.name || f.file_name || String(f), meta: f.size ? ('下载 ' + fmt.formatSize(f.size)) : '已下载', path: f.path || f.file_path || '' }));
        const lib = (ep.library || []).map((f) => ({ name: f.name || f.file_name || String(f), meta: '已入库', path: f.path || f.file_path || '' }));
        return { key: 'ep:' + k, no: Number(k), title: ep.title || ('第 ' + k + ' 集'), files: dl.concat(lib) };
      }).sort((a, b) => a.no - b.no);
      this.setData({ filesSheet: { show: true, title: item.title, loading: false, episodes: list } });
    }).catch((err) => { mp.toast((err && err.message) || '读取文件失败'); this.setData({ 'filesSheet.loading': false }); });
  },
  closeFiles() { this.setData({ 'filesSheet.show': false }); },
  noop() {},
  copyPath(e) { const p = e.currentTarget.dataset.path || ''; if (p) wx.setClipboardData({ data: p, success: () => mp.toast('已复制路径') }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/subscribe/', { page: 1, count: 60 }).then((data) => {
      const list = Array.isArray(data) ? data : (data && (data.items || data.list)) || [];
      const all = list.map(mapSub);
      this.setData({ all, items: this.applyFilter(all, this.data.filter), loading: false });
    }).catch((err) => {
      this.setData({ loading: false, error: (err && err.message) || '加载失败' });
    });
  },
  openDetail(e) {
    const item = e.currentTarget.dataset.item;
    if (item) mp.openDetail(item);
  },
  toggleState(e) {
    const item = e.currentTarget.dataset.item;
    const next = (item.state === 'R') ? 'P' : 'R';
    api.put('/api/v1/subscribe/status/' + item.id + '?state=' + next).then(() => {
      mp.toast(next === 'P' ? '已暂停' : '已恢复');
      this.load();
    }).catch((err) => mp.toast((err && err.message) || '操作失败'));
  },
  removeItem(e) {
    const item = e.currentTarget.dataset.item;
    wx.showModal({
      title: '删除订阅',
      content: '确定删除「' + item.title + '」的订阅吗？',
      confirmColor: '#EB6B9E',
      success: (res) => {
        if (!res.confirm) return;
        api.del('/api/v1/subscribe/' + item.id).then(() => {
          mp.toast('已删除');
          this.load();
        }).catch((err) => mp.toast((err && err.message) || '删除失败'));
      }
    });
  }
});
