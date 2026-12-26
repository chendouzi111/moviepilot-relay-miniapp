const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function loadRead() { try { return JSON.parse(wx.getStorageSync('mp_msg_read') || '[]') || []; } catch (e) { return []; } }
function saveRead(ids) { try { wx.setStorageSync('mp_msg_read', JSON.stringify(ids.slice(-600))); } catch (e) {} }
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '', items: [], all: [], filter: 'all', keyword: '',
    filters: [{ id: 'all', label: '全部' }, { id: 'unread', label: '未读' }, { id: '整理入库', label: '入库' }, { id: '订阅', label: '订阅' }, { id: '站点', label: '站点' }, { id: 'other', label: '其他' }],
    unread: 0
  },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/message/notification', { page: 1, count: 80 }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      const read = loadRead();
      const all = arr.map((x, i) => ({
        key: 'n:' + (x.id || i), id: x.id || 0, title: x.title || x.mtype || '通知', text: x.text || x.content || '',
        mtype: x.mtype || '其它', time: fmt.formatDate(x.reg_time || x.created_at || x.time || ''), timeText: fmt.timeAgo(x.reg_time || x.created_at || x.time || ''),
        image: fmt.absImage(x.image || x.poster || ''), link: x.link || '', raw: x, read: read.indexOf(String(x.id)) >= 0
      }));
      this.setData({ loading: false, all });
      this.apply();
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载消息失败' }));
  },
  apply() {
    const kw = String(this.data.keyword || '').trim().toLowerCase();
    const f = this.data.filter;
    const list = (this.data.all || []).filter((x) => {
      if (kw && String(x.title + ' ' + x.text).toLowerCase().indexOf(kw) < 0) return false;
      if (f === 'all') return true;
      if (f === 'unread') return !x.read;
      if (f === 'other') return ['整理入库', '订阅', '站点'].indexOf(x.mtype) < 0;
      return String(x.mtype).indexOf(f) >= 0;
    });
    this.setData({ items: list, unread: (this.data.all || []).filter((x) => !x.read).length });
  },
  onFilter(e) { this.setData({ filter: e.currentTarget.dataset.v }); this.apply(); },
  onSearch(e) { this.setData({ keyword: e.detail.value }); this.apply(); },
  markRead(item) {
    if (!item || !item.id) return;
    const read = loadRead();
    if (read.indexOf(String(item.id)) >= 0) return;
    read.push(String(item.id)); saveRead(read);
    const all = this.data.all.map((x) => x.id === item.id ? Object.assign({}, x, { read: true }) : x);
    this.setData({ all }); this.apply();
  },
  openItem(e) {
    const item = e.currentTarget.dataset.item; if (!item) return;
    this.markRead(item);
    wx.showModal({ title: item.title, content: (item.text || item.mtype).slice(0, 1600), showCancel: !!item.text, cancelText: '关闭', confirmText: item.text ? '复制内容' : '知道了', success: (r) => { if (r.confirm && item.text) wx.setClipboardData({ data: item.title + '\n' + item.text }); } });
  },
  markAllRead() {
    const ids = (this.data.all || []).map((x) => String(x.id)); saveRead(ids);
    this.setData({ all: (this.data.all || []).map((x) => Object.assign({}, x, { read: true })) }); this.apply(); mp.toast('已全部标记为已读');
  }
});
