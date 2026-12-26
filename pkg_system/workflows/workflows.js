const api = require('../../utils/api');
const mp = require('../../utils/mp');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '', tab: 'mine', items: [], shares: [],
    keyword: ''
  },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); if (!this.data.loading) this.load(); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  onTab(e) { const tab = e.currentTarget.dataset.tab; if (tab === this.data.tab) return; this.setData({ tab }); this.load(); },
  onSearch(e) { this.setData({ keyword: e.detail.value }); },
  load() {
    this.setData({ loading: true, error: '' });
    if (this.data.tab === 'shares') {
      return api.get('/api/v1/workflow/shares', { page: 1, count: 30, name: this.data.keyword || '' }).then((data) => {
        const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
        this.setData({
          loading: false, shares: arr.map((w, i) => ({
            key: 'ws:' + (w.id || i), id: w.id || 0, name: w.share_title || w.name || '工作流分享', desc: w.share_comment || w.description || '',
            user: w.share_user || '', count: w.count || 0, date: w.date || '', raw: w
          }))
        });
      }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载社区工作流失败' }));
    }
    return api.get('/api/v1/workflow/', { page: 1, count: 100 }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      this.setData({
        loading: false, items: arr.map((w, i) => ({
          key: 'wf:' + (w.id || i), id: w.id || 0, name: w.name || w.title || '未命名工作流', desc: w.description || w.desc || '',
          enabled: w.state !== 'P', state: w.state || 'W', runCount: w.run_count || 0,
          count: Array.isArray(w.actions) ? w.actions.length : ((w.nodes || w.steps || []).length), raw: w
        }))
      });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载工作流失败' }));
  },
  openItem(e) {
    const item = e.currentTarget.dataset.item; if (!item) return;
    const app = getApp(); if (app && app.globalData) app.globalData.workflowEditId = item.id;
    wx.navigateTo({ url: '/pkg_system/workflow-edit/workflow-edit?id=' + item.id });
  },
  create() {
    wx.showModal({ title: '新建工作流', editable: true, placeholderText: '工作流名称', success: (r) => {
      if (!r.confirm) return;
      const name = String(r.content || '').trim(); if (!name) { mp.toast('请输入名称'); return; }
      api.post('/api/v1/workflow/', { name, description: '', trigger_type: 'timer', timer: '', event_type: '', state: 'W', actions: [], flows: [] }).then((d) => {
        mp.toast('已创建工作流');
        const id = d && d.id ? d.id : 0;
        this.load();
        if (id) wx.navigateTo({ url: '/pkg_system/workflow-edit/workflow-edit?id=' + id });
      }).catch((err) => mp.toast((err && err.message) || '创建失败'));
    } });
  },
  run(e) {
    const id = e.currentTarget.dataset.id; if (!id) return;
    api.post('/api/v1/workflow/' + id + '/run?from_begin=true', {}).then((d) => { mp.toast((d && d.message) || '已开始执行'); this.load(); })
      .catch((err) => mp.toast((err && err.message) || '执行失败'));
  },
  toggle(e) {
    const item = e.currentTarget.dataset.item; if (!item) return;
    const act = item.enabled ? 'pause' : 'start';
    api.post('/api/v1/workflow/' + item.id + '/' + act, {}).then(() => { mp.toast(item.enabled ? '已暂停' : '已启用'); this.load(); })
      .catch((err) => mp.toast((err && err.message) || '操作失败'));
  },
  share(e) {
    const item = e.currentTarget.dataset.item; if (!item) return;
    api.post('/api/v1/workflow/share', { workflow_id: item.id, share_title: item.name, share_comment: item.desc || '' }).then(() => { mp.toast('已分享到社区'); })
      .catch((err) => mp.toast((err && err.message) || '分享失败'));
  },
  remove(e) {
    const item = e.currentTarget.dataset.item; if (!item) return;
    wx.showModal({ title: '删除工作流', content: '确定删除「' + item.name + '」吗？', confirmColor: '#EB6B9E', success: (r) => {
      if (!r.confirm) return;
      api.del('/api/v1/workflow/' + item.id).then(() => { mp.toast('已删除'); this.load(); }).catch((err) => mp.toast((err && err.message) || '删除失败'));
    } });
  },
  fork(e) {
    const item = e.currentTarget.dataset.item; if (!item) return;
    api.post('/api/v1/workflow/fork', item.raw || item).then(() => { mp.toast('已复用工作流'); this.setData({ tab: 'mine' }); this.load(); })
      .catch((err) => mp.toast((err && err.message) || '复用失败'));
  },
  doSearch() { this.load(); }
});
