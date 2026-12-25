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
  return m;
}

Page({
  data: {
    night: true, theme: 'night', mpStyle: '',
    loading: true, error: '', items: [], all: [], filter: 'all',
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
    if (filter === 'all') return all;
    if (filter === 'P') return all.filter((x) => x.state === 'P' || x.state === 'S');
    return all.filter((x) => x.state === 'R');
  },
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
