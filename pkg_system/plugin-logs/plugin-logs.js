const api = require('../../utils/api');
const mp = require('../../utils/mp');

Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', id: '', name: '', lines: [], keyword: '', all: [] },
  onLoad(o) { mp.applyPage(this); this.setData({ id: decodeURIComponent(o.id || ''), name: decodeURIComponent(o.name || o.id || '') }); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    const id = String(this.data.id || '').trim().toLowerCase();
    return api.get('/api/v1/plugin/AgentTrustRelay/admin/logs', { length: 300, logfile: 'plugins/' + id + '.log' }, { timeout: 30000, noAuthRedirect: true }).then((data) => {
      let lines = [];
      if (data && Array.isArray(data.lines)) lines = data.lines;
      else {
        let text = '';
        if (typeof data === 'string') text = data;
        else if (data && typeof data === 'object') text = data.data || data.log || data.text || '';
        lines = String(text || '').split(/\r?\n/);
      }
      const all = lines.filter((x) => String(x).trim()).slice(-300).reverse();
      this.setData({ loading: false, all, lines: all, keyword: '' });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '读取日志失败' }));
  },
  onInput(e) { const kw = String(e.detail.value || '').toLowerCase(); this.setData({ keyword: e.detail.value, lines: this.data.all.filter((l) => !kw || l.toLowerCase().indexOf(kw) >= 0) }); },
  refresh() { this.load(); }
});
