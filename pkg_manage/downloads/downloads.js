const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function norm(x, i) {
  const size = Number(x.size || x.total_size || 0);
  const rawP = Number(x.progress || 0);
  const progress = Math.max(0, Math.min(100, rawP <= 1 && rawP > 0 ? Math.round(rawP * 100) : Math.round(rawP)));
  const done = Number(x.completed || x.completed_size || (size * progress / 100));
  const state = String(x.state || x.status || 'downloading');
  const media = x.media || {};
  return {
    key: 'dl:' + (x.hash || x.hashString || x.id || i),
    hash: x.hash || x.hashString || x.id || '',
    downloader: x.downloader || '',
    title: x.title || x.name || media.title || '下载任务',
    site: x.site_name || x.site || media.site_name || '',
    state, stateText: ({ downloading: '下载中', seeding: '做种中', paused: '已暂停', stopped: '已暂停', completed: '已完成', uploading: '做种中', error: '异常' })[state] || state,
    progress, progressText: progress + '%',
    sizeText: fmt.formatSize(size), doneText: fmt.formatSize(done),
    dlSpeed: x.dlspeed || '0 B/s', upSpeed: x.upspeed || '0 B/s', leftTime: x.left_time || '',
    speed: x.dlspeed || x.download_speed || x.downloadSpeed || 0,
    meta: [media.type || x.media_type || x.type || '', x.season_episode || (x.season ? ('S' + x.season) : '') || '', x.year || ''].filter(Boolean).join(' · '),
    poster: fmt.absImage(x.poster || media.poster || ''),
    initial: (x.title || x.name || '?').slice(0, 1)
  };
}
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '',
    items: [], all: [], filter: 'all', downloader: '', downloaders: [{ name: '全部下载器' }], dlIdx: 0,
    stats: { downloading: 0, seeding: 0, paused: 0, dlSpeed: '0 B/s', upSpeed: '0 B/s' }
  },
  onLoad() { mp.applyPage(this); this.loadClients(); this.load(); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  loadClients() {
    api.get('/api/v1/download/clients').catch(() => []).then((list) => {
      const downloaders = [{ name: '全部下载器' }].concat((Array.isArray(list) ? list : []).map((x) => ({ name: x.name || x.id })));
      this.setData({ downloaders });
    });
  },
  load() {
    this.setData({ loading: true, error: '' });
    const params = { page: 1, count: 100 };
    if (this.data.downloader) params.name = this.data.downloader;
    return api.get('/api/v1/download/', params).then((data) => {
      const arr = Array.isArray(data) ? data : ((data && (data.items || data.list)) || []);
      const all = arr.map(norm);
      this.setData({ loading: false, all });
      this.apply();
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载下载任务失败' }));
  },
  apply() {
    const all = this.data.all || [];
    let items = all;
    if (this.data.filter === 'downloading') items = all.filter((x) => x.state === 'downloading' || x.state === 'uploading');
    else if (this.data.filter === 'seeding') items = all.filter((x) => x.state === 'seeding');
    else if (this.data.filter === 'paused') items = all.filter((x) => x.state === 'paused' || x.state === 'stopped');
    else if (this.data.filter === 'error') items = all.filter((x) => x.state === 'error');
    items = items.slice().sort((a, b) => (b.state === 'downloading' ? 1 : 0) - (a.state === 'downloading' ? 1 : 0) || b.progress - a.progress);
    const active = all.filter((x) => x.state === 'downloading');
    const stats = {
      downloading: active.length, seeding: all.filter((x) => x.state === 'seeding').length,
      paused: all.filter((x) => x.state === 'paused' || x.state === 'stopped').length,
      dlSpeed: active[0] ? active[0].dlSpeed : '0 B/s',
      upSpeed: all.filter((x) => x.state === 'seeding' || x.state === 'downloading')[0] ? all.filter((x) => x.state === 'seeding' || x.state === 'downloading')[0].upSpeed : '0 B/s'
    };
    this.setData({ items, stats });
  },
  onFilter(e) { this.setData({ filter: e.currentTarget.dataset.v }); this.apply(); },
  onDownloader(e) {
    const idx = Number(e.detail.value) || 0;
    const name = idx === 0 ? '' : (this.data.downloaders[idx] || {}).name || '';
    this.setData({ dlIdx: idx, downloader: name });
    this.load();
  },
  openTask(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    const content = [item.title, item.downloader ? ('下载器：' + item.downloader) : '', '状态：' + item.stateText + ' · ' + item.progressText, '速度：↓' + item.dlSpeed + ' ↑' + item.upSpeed + (item.leftTime ? (' · 剩余 ' + item.leftTime) : ''), '大小：' + item.doneText + ' / ' + item.sizeText, item.hash ? ('Hash：' + item.hash) : ''].filter(Boolean).join('\n');
    wx.showModal({ title: '任务详情', content, showCancel: false, confirmText: '知道了' });
  },
  action(e) {
    const item = e.currentTarget.dataset.item;
    const act = e.currentTarget.dataset.act;
    if (!item || !item.hash) return;
    const q = item.downloader ? ('?name=' + encodeURIComponent(item.downloader)) : '';
    if (act === 'start') api.get('/api/v1/download/start/' + encodeURIComponent(item.hash) + q).then(() => { mp.toast('已开始'); this.load(); }).catch((err) => mp.toast((err && err.message) || '操作失败'));
    else if (act === 'stop') api.get('/api/v1/download/stop/' + encodeURIComponent(item.hash) + q).then(() => { mp.toast('已暂停'); this.load(); }).catch((err) => mp.toast((err && err.message) || '操作失败'));
    else if (act === 'delete') {
      wx.showModal({ title: '删除任务', content: '确定删除「' + item.title + '」的下载任务吗？', confirmColor: '#EB6B9E', success: (r) => {
        if (!r.confirm) return;
        api.del('/api/v1/download/' + encodeURIComponent(item.hash) + q).then(() => { mp.toast('已删除'); this.load(); }).catch((err) => mp.toast((err && err.message) || '删除失败'));
      } });
    }
  }
});
