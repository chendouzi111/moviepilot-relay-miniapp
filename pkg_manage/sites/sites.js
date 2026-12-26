const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function norm(x, i, traffic, stats) {
  const t = traffic[x.domain] || {};
  const st = stats[x.domain] || {};
  const upload = Number(t.upload || x.upload || x.uploaded || 0);
  const download = Number(t.download || x.download || x.downloaded || 0);
  return {
    key: 'site:' + (x.id || i), id: x.id,
    name: x.name || x.domain || '站点', domain: x.domain || x.url || '',
    initial: (x.name || x.domain || '?').slice(0, 1),
    active: x.is_active !== false && x.is_active !== 0,
    meta: [x.pri ? ('优先级 ' + x.pri) : '', x.rss ? 'RSS' : '', x.downloader || '', x.proxy ? '代理' : ''].filter(Boolean).join(' · '),
    uploadText: upload ? fmt.formatSize(upload) : '—', downloadText: download ? fmt.formatSize(download) : '—',
    bonusText: t.bonus ? Number(t.bonus).toFixed(0) : '—',
    ratio: t.ratio !== undefined ? Number(t.ratio).toFixed(2) : '', seeding: t.seeding || 0, level: t.user_level || '',
    success: st.success || 0, fail: st.fail || 0,
    raw: x
  };
}
Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', items: [], all: [], keyword: '', testing: '', busy: '' },
  onLoad() { mp.applyPage(this); this.load(); },
  onShow() { mp.applyPage(this); if (!this.data.loading) this.load(); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  onInput(e) {
    const kw = String(e.detail.value || '').trim().toLowerCase();
    const items = this.data.all.filter((x) => !kw || x.name.toLowerCase().indexOf(kw) >= 0 || x.domain.toLowerCase().indexOf(kw) >= 0);
    this.setData({ keyword: e.detail.value, items });
  },
  load() {
    this.setData({ loading: true, error: '' });
    const safe = (p, d) => p.catch(() => d);
    return Promise.all([
      api.get('/api/v1/site/', { page: 1, count: 200 }),
      safe(api.get('/api/v1/site/userdata/latest'), []),
      safe(api.get('/api/v1/site/statistic'), [])
    ]).then((res) => {
      const list = Array.isArray(res[0]) ? res[0] : ((res[0] && (res[0].items || res[0].list)) || []);
      const traffic = {}; (Array.isArray(res[1]) ? res[1] : []).forEach((x) => { traffic[x.domain] = x; });
      const stats = {}; (Array.isArray(res[2]) ? res[2] : []).forEach((x) => { stats[x.domain] = x; });
      const all = list.map((x, i) => norm(x, i, traffic, stats));
      this.setData({ loading: false, all, items: all });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载站点失败' }));
  },
  openAdd() { const app = getApp(); if (app && app.globalData) app.globalData.siteEditDraft = null; wx.navigateTo({ url: '/pkg_manage/site-edit/site-edit' }); },
  openEdit(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.raw) return;
    const app = getApp(); if (app && app.globalData) app.globalData.siteEditDraft = item.raw;
    wx.navigateTo({ url: '/pkg_manage/site-edit/site-edit?mode=edit' });
  },
  trafficInfo(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    const content = ['等级：' + (item.level || '—'), '上传：' + item.uploadText + ' / 下载：' + item.downloadText, '分享率：' + (item.ratio || '—') + ' · 做种：' + (item.seeding || 0), '魔力：' + item.bonusText, '请求成功：' + item.success + ' · 失败：' + item.fail].join('\n');
    wx.showModal({ title: item.name + ' · 流量', content, showCancel: false, confirmText: '知道了' });
  },
  testSite(e) {
    const id = e.currentTarget.dataset.id;
    if (!id || this.data.testing) return;
    this.setData({ testing: String(id) });
    api.get('/api/v1/site/test/' + encodeURIComponent(id), null, { timeout: 120000 }).then(() => { mp.toast('连接正常'); this.setData({ testing: '' }); })
      .catch((err) => { mp.toast((err && err.message) || '连接失败'); this.setData({ testing: '' }); });
  },
  toggleSite(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.raw || this.data.busy) return;
    const body = Object.assign({}, item.raw, { is_active: !item.active });
    this.setData({ busy: 'toggle' });
    api.put('/api/v1/site/', body).then(() => { mp.toast(body.is_active ? '已启用' : '已停用'); this.setData({ busy: '' }); this.load(); })
      .catch((err) => { this.setData({ busy: '' }); mp.toast((err && err.message) || '操作失败'); });
  },
  deleteSite(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    wx.showModal({ title: '删除站点', content: '确定删除「' + item.name + '」吗？该站点的 Cookie/RSS 配置也会移除。', confirmColor: '#EB6B9E', success: (r) => {
      if (!r.confirm) return;
      api.del('/api/v1/site/' + encodeURIComponent(item.id)).then(() => { mp.toast('已删除'); this.load(); }).catch((err) => mp.toast((err && err.message) || '删除失败'));
    } });
  }
});
