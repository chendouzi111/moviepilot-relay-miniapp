const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', items: [] },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/message/notification', { page: 1, count: 50 }).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      this.setData({
        loading: false,
        items: arr.map((x, i) => ({
          key: 'n:' + (x.id || i),
          title: x.title || x.mtype || '通知',
          text: x.text || x.content || '',
          mtype: x.mtype || '通知',
          time: fmt.formatDate(x.reg_time || x.created_at || x.time || ''),
          timeText: fmt.timeAgo(x.reg_time || x.created_at || x.time || ''),
          image: fmt.absImage(x.image || x.poster || '')
        }))
      });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载消息失败' }));
  },
  openItem(e) {
    const item = e.currentTarget.dataset.item;
    if (item) wx.showModal({ title: item.title, content: item.text || item.mtype, showCancel: false, confirmText: '知道了' });
  }
});
