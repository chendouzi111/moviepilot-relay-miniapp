const api = require('../../utils/api');
const mp = require('../../utils/mp');

function norm(x, i) {
  const status = String(x.status || '').toLowerCase();
  const statusText = ({ approved: '已授权', pending: '待审批', disabled: '已停用', rejected: '已拒绝', denied: '已拒绝' })[status] || status || '未知';
  return {
    key: 'a:' + (x.id || x.sender_id || i), id: x.id || '', channel: x.channel || x.notification_id || '渠道',
    sender: x.sender_id || '', name: x.display_name || x.sender_id || '未命名用户', linked: x.linked_username || '',
    status, statusText, pending: status === 'pending', approved: status === 'approved',
    role: x.role || 'member', scopes: Array.isArray(x.scopes) ? x.scopes : [], scopesText: (Array.isArray(x.scopes) && x.scopes.length ? x.scopes.join(' / ') : '—'),
    raw: x, updatedAt: x.updated_at || 0
  };
}
Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', items: [], channels: [], binding: null, busy: '' },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/authorization/').then((d) => {
      const data = d || {};
      const arr = Array.isArray(data.members) ? data.members : [];
      this.setData({ loading: false, items: arr.map(norm), channels: Array.isArray(data.channels) ? data.channels : [] });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载渠道授权失败' }));
  },
  bindingCode() {
    if (this.data.busy) return;
    this.setData({ busy: 'binding' });
    api.post('/api/v1/authorization/binding', {}).then((d) => {
      const code = (d && d.code) || '';
      if (!code) { mp.toast('未生成关联码'); this.setData({ busy: '' }); return; }
      this.setData({ busy: '', binding: { code } });
      wx.setClipboardData({ data: code, success: () => mp.toast('关联码已复制') });
      wx.showModal({ title: '渠道绑定码', content: '在已绑定的通知渠道中发送：绑定账号 ' + code + '\n\n关联码 10 分钟内有效，已复制到剪贴板。', showCancel: false, confirmText: '知道了' });
    }).catch((err) => { this.setData({ busy: '' }); mp.toast((err && err.message) || '生成失败'); });
  },
  setStatus(e) {
    const id = e.currentTarget.dataset.id; const status = e.currentTarget.dataset.status;
    const item = this.data.items.filter((x) => String(x.id) === String(id))[0]; if (!item) return;
    const body = { status, role: item.role || 'member', scopes: item.scopes || [] };
    api.put('/api/v1/authorization/' + encodeURIComponent(id), body).then(() => { mp.toast(status === 'approved' ? '已授权' : (status === 'rejected' ? '已拒绝' : '已停用')); this.load(); })
      .catch((err) => mp.toast((err && err.message) || '操作失败'));
  },
  detail(e) {
    const item = e.currentTarget.dataset.item; if (!item) return;
    const content = ['渠道：' + item.channel, '发送者：' + item.sender, '状态：' + item.statusText, '角色：' + item.role, '权限：' + (item.scopesText || '—'), item.linked ? ('绑定账号：' + item.linked) : ''].filter(Boolean).join('\n');
    wx.showModal({ title: item.name, content, showCancel: false, confirmText: '知道了' });
  }
});
