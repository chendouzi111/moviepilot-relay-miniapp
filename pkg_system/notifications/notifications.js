const api = require('../../utils/api');
const mp = require('../../utils/mp');

const DEFAULT_NEW = {
  id: '', name: '新通知渠道', type: 'webpush', enabled: true,
  switchs: ['资源下载', '整理入库', '订阅', '站点', '媒体服务器', '手动处理', '插件', '智能体', '其它'], config: {}
};
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, saving: false, error: '',
    items: [], sheet: { show: false, idx: -1, title: '', text: '', isNew: false }
  },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/system/setting/Notifications').then((d) => {
      const val = d && d.value !== undefined ? d.value : [];
      const arr = Array.isArray(val) ? val : [];
      this.rawList = arr;
      this.setData({
        loading: false,
        items: arr.map((x, i) => ({
          key: 'n:' + (x.id || i), idx: i, name: x.name || x.type || ('渠道 ' + (i + 1)), type: x.type || '',
          enabled: x.enabled !== false, id: x.id || '', configCount: Object.keys(x.config || {}).length,
          switches: (x.switchs || []).join('、')
        }))
      });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载通知渠道失败' }));
  },
  saveList(arr, msg) {
    this.setData({ saving: true });
    return api.post('/api/v1/system/setting/Notifications', JSON.stringify(arr)).then(() => {
      this.setData({ saving: false }); mp.toast(msg || '已保存'); this.load();
    }).catch((err) => { this.setData({ saving: false }); mp.toast((err && err.message) || '保存失败'); });
  },
  toggleItem(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const arr = (this.rawList || []).map((x, i) => i === idx ? Object.assign({}, x, { enabled: !(x.enabled !== false) }) : x);
    this.saveList(arr, '已更新启用状态');
  },
  editItem(e) {
    const idx = Number(e.currentTarget.dataset.idx); const x = (this.rawList || [])[idx]; if (!x) return;
    this.setData({ sheet: { show: true, idx, title: this.data.items[idx].name, text: JSON.stringify(x, null, 2), isNew: false } });
  },
  addItem() {
    this.setData({ sheet: { show: true, idx: -1, title: '新增通知渠道', text: JSON.stringify(DEFAULT_NEW, null, 2), isNew: true } });
  },
  onSheetInput(e) { this.setData({ 'sheet.text': e.detail.value }); },
  closeSheet() { this.setData({ 'sheet.show': false }); },
  noop() {},
  saveSheet() {
    let obj;
    try { obj = JSON.parse(this.data.sheet.text || ''); } catch (e) { mp.toast('JSON 格式不正确'); return; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { mp.toast('必须是一个渠道对象'); return; }
    const arr = (this.rawList || []).slice();
    if (this.data.sheet.isNew) arr.push(obj); else arr[this.data.sheet.idx] = obj;
    this.saveList(arr, this.data.sheet.isNew ? '已新增通知渠道' : '已保存').then(() => this.closeSheet());
  },
  deleteItem(e) {
    const idx = Number(e.currentTarget.dataset.idx); const x = (this.rawList || [])[idx]; if (!x) return;
    wx.showModal({ title: '删除通知渠道', content: '确定删除「' + (x.name || x.type) + '」吗？', confirmColor: '#EB6B9E', success: (r) => {
      if (!r.confirm) return;
      const arr = (this.rawList || []).slice(); arr.splice(idx, 1); this.saveList(arr, '已删除');
    } });
  }
});
