const api = require('../../utils/api');
const mp = require('../../utils/mp');

Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', items: [] },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/workflow/', { page: 1, count: 100 }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      this.setData({ loading: false, items: arr.map((w, i) => ({ key: 'wf:' + (w.id || i), id: w.id, name: w.name || w.title || '未命名工作流', desc: w.description || w.desc || '', enabled: w.enabled !== false, count: (w.nodes || w.steps || []).length, updated: w.updated_at || w.update_time || '' })) });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载工作流失败' }));
  },
  openItem(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    wx.showModal({ title: item.name, content: item.desc || ('共 ' + item.count + ' 个节点'), showCancel: false, confirmText: '知道了' });
  }
});
