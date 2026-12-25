const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');
const sse = require('../../utils/sse');

function listOf(data) {
  if (Array.isArray(data)) return data;
  if (!data) return [];
  return data.items || data.results || data.list || [];
}
function mediaItem(item) {
  const m = fmt.normalizeMedia(item);
  m.key = [m.media_source, m.media_id, m.type].join(':');
  m.initial = (m.title || '?').slice(0, 1);
  m.meta = [m.year, m.type, m.vote ? ('★ ' + Number(m.vote).toFixed(1)) : ''].filter(Boolean).join(' · ');
  return m;
}
function resourceItem(ctx, idx) {
  const meta = (ctx && ctx.meta_info) || {};
  const torrent = (ctx && ctx.torrent_info) || ctx || {};
  const title = torrent.title || meta.title || meta.name || meta.org_string || '资源';
  const size = Number(torrent.size) || 0;
  const res = String(torrent.resource_pix || meta.resource_pix || title).match(/2160p|4K/i) ? '4K' : (/1080[pi]/i.test(title + ' ' + (torrent.resource_pix || '')) ? '1080P' : (/720[pi]/i.test(title + ' ' + (torrent.resource_pix || '')) ? '720P' : '其他'));
  const dv = Number(torrent.downloadvolumefactor);
  const free = torrent.downloadvolumefactor === 0 || dv === 0;
  const siteIds = torrent.site_id ? [String(torrent.site_id)] : [];
  return {
    key: 'r:' + idx + ':' + title,
    title,
    site: torrent.site_name || meta.resource_team || '站点资源',
    siteId: siteIds[0] || '',
    meta: [torrent.resource_pix || meta.resource_pix, torrent.resource_type || meta.resource_type, meta.resource_effect || torrent.resource_effect].filter(Boolean).join(' · '),
    desc: meta.subtitle || torrent.description || '',
    size: fmt.formatSize(size),
    sizeBytes: size,
    seeders: Number(torrent.seeders || torrent.upload_count) || 0,
    leechers: Number(torrent.leechers) || 0,
    free,
    res,
    publish: torrent.pubdate || torrent.publish_time || '',
    raw: ctx,
    torrent: torrent
  };
}

Page({
  data: {
    night: true, theme: 'night', mpStyle: '',
    keyword: '', tab: 'media', loading: false, error: '', searched: false,
    media: [], resources: [], allResources: [], resourceCount: 0, page: 1,
    resFilter: 'all', sort: 'seed', freeOnly: false, site: '', siteIdx: 0,
    sites: [{ id: 0, name: '全部站点' }],
    dlSheet: { show: false, item: null, downloader: '默认下载器', savePath: '' },
    downloaders: [{ name: '默认下载器' }], paths: [''],
    dlIdx: 0, pathIdx: 0
  },
  onLoad(options) {
    mp.applyPage(this);
    if (options && options.keyword) this.setData({ keyword: decodeURIComponent(options.keyword) });
    this.loadOptions();
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
  loadOptions() {
    Promise.all([
      api.get('/api/v1/site/', { page: 1, count: 100 }).catch(() => []),
      api.get('/api/v1/download/clients').catch(() => []),
      api.get('/api/v1/download/paths').catch(() => [])
    ]).then((res) => {
      const sites = [{ id: 0, name: '全部站点' }].concat((Array.isArray(res[0]) ? res[0] : []).map((s) => ({ id: s.id, name: s.name || s.domain || ('站点 ' + s.id) })));
      const downloaders = [{ name: '默认下载器' }].concat((Array.isArray(res[1]) ? res[1] : []).map((x) => ({ name: x.name })));
      const paths = [''].concat((Array.isArray(res[2]) ? res[2] : []).map((x) => x.save_path || x.path).filter(Boolean));
      this.setData({ sites, downloaders, paths });
    });
  },
  onInput(e) { this.setData({ keyword: e.detail.value, error: '' }); },
  onSubmit() {
    const kw = String(this.data.keyword || '').trim();
    if (!kw) { mp.toast('请输入片名'); return; }
    this.search();
  },
  onTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ tab });
    if (!this.data.searched) return;
    if (tab === 'resource' && !this.data.resources.length) this.searchResources(true);
  },
  search() {
    const kw = String(this.data.keyword || '').trim();
    this.setData({ loading: true, error: '', searched: true, media: [], resources: [], allResources: [], resourceCount: 0, page: 1 });
    if (this.data.tab === 'resource') { this.searchResources(true); return; }
    api.get('/api/v1/media/search', { title: kw, page: 1, count: 30 }).then((data) => {
      const arr = listOf(data).map(mediaItem);
      this.setData({ media: arr, loading: false });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '搜索失败' }));
  },
  searchResources(reset) {
    const kw = String(this.data.keyword || '').trim();
    if (!kw) return;
    const page = reset ? 0 : this.data.page;
    const site = this.data.sites[this.data.siteIdx] || {};
    const siteIds = site && site.id ? [site.id] : [];
    this.setData({ loading: true, error: '', tab: 'resource' });
    let items = reset ? [] : this.data.allResources.slice();
    let parser;
    let gotEnd = false;
    const finish = () => {
      if (gotEnd) return; gotEnd = true;
      this.setData({ page: page + 1, loading: false });
      this.applyResourceView(items);
    };
    parser = sse.createParser({
      onMessage: (ev) => {
        const batch = (ev && (ev.items || ev.results || ev.data)) || [];
        if (Array.isArray(batch)) batch.forEach((ctx) => { items.push(resourceItem(ctx, items.length)); });
        this.applyResourceView(items);
      }
    });
    const q = 'keyword=' + encodeURIComponent(kw) + '&page=' + page + '&manual_paging=' + (page > 0 ? 'true' : 'false') + (siteIds.length ? '&sites=' + siteIds.join(',') : '');
    api.stream({ url: '/api/v1/search/title/stream?' + q, method: 'GET', timeout: 180000 }, {
      onStart: () => {},
      onChunk: (bytes) => { try { parser.feed(bytes); } catch (e) { /* ignore */ } },
      onEnd: () => { try { parser.end(); } catch (e) { /* ignore */ } finish(); },
      onFail: (err) => {
        try { parser.end(); } catch (e) { /* ignore */ }
        if (items.length) { this.applyResourceView(items); this.setData({ loading: false }); return; }
        api.get('/api/v1/search/title', { keyword: kw, page, count: 30 }).then((data) => {
          const arr = listOf(data).map(resourceItem);
          this.applyResourceView(arr);
          this.setData({ loading: false, page: page + 1 });
        }).catch(() => this.setData({ loading: false, error: (err && err.message) || '资源搜索失败' }));
      }
    });
  },
  applyResourceView(all) {
    const f = this.data.resFilter;
    const freeOnly = this.data.freeOnly;
    let list = all.filter((x) => (!freeOnly || x.free) && (f === 'all' || x.res === f));
    if (this.data.sort === 'size') list = list.sort((a, b) => b.sizeBytes - a.sizeBytes);
    else if (this.data.sort === 'free') list = list.sort((a, b) => (b.free ? 1 : 0) - (a.free ? 1 : 0) || b.seeders - a.seeders);
    else list = list.sort((a, b) => b.seeders - a.seeders);
    this.setData({ allResources: all, resources: list, resourceCount: all.length });
  },
  setResFilter(e) { this.setData({ resFilter: e.currentTarget.dataset.v }); this.applyResourceView(this.data.allResources); },
  toggleFree() { this.setData({ freeOnly: !this.data.freeOnly }); this.applyResourceView(this.data.allResources); },
  setSort(e) { this.setData({ sort: e.currentTarget.dataset.v }); this.applyResourceView(this.data.allResources); },
  onSite(e) { const idx = Number(e.detail.value) || 0; this.setData({ siteIdx: idx, site: (this.data.sites[idx] || {}).name || '' }); if (this.data.searched) this.searchResources(true); },
  openDetail(e) { mp.openDetail(e.currentTarget.dataset.item); },
  copyTitle(e) {
    const text = e.currentTarget.dataset.text || '';
    if (!text) return;
    wx.setClipboardData({ data: text, success: () => mp.toast('已复制资源标题') });
  },
  openDownload(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    let pref = {};
    try { pref = JSON.parse(wx.getStorageSync('mp_dl_pref') || '{}'); } catch (err) { pref = {}; }
    const dlIdx = Math.max(0, this.data.downloaders.findIndex((d) => d.name === pref.downloader));
    const pathIdx = Math.max(0, this.data.paths.indexOf(pref.savePath || ''));
    this.setData({ dlSheet: { show: true, item, downloader: this.data.downloaders[dlIdx] ? this.data.downloaders[dlIdx].name : '默认下载器', savePath: this.data.paths[pathIdx] || '' }, dlIdx, pathIdx });
  },
  closeDownload() { this.setData({ 'dlSheet.show': false }); },
  noop() {},
  onDlPicker(e) {
    const idx = Number(e.detail.value) || 0;
    this.setData({ dlIdx: idx, 'dlSheet.downloader': (this.data.downloaders[idx] || {}).name || '默认下载器' });
  },
  onPathPicker(e) {
    const idx = Number(e.detail.value) || 0;
    this.setData({ pathIdx: idx, 'dlSheet.savePath': this.data.paths[idx] || '' });
  },
  confirmDownload() {
    const sheet = this.data.dlSheet || {};
    const item = sheet.item;
    if (!item) return;
    const downloader = sheet.downloader && sheet.downloader !== '默认下载器' ? sheet.downloader : '';
    const savePath = sheet.savePath || '';
    const torrent = (item.raw && item.raw.torrent_info) || item.raw || item.torrent || {};
    const body = { torrent_in: torrent };
    if (downloader) body.downloader = downloader;
    if (savePath) body.save_path = savePath;
    mp.loading('正在添加下载…');
    api.post('/api/v1/download/add', body).then(() => {
      mp.hideLoading(); mp.toast('已添加下载'); this.setData({ 'dlSheet.show': false });
      wx.setStorageSync('mp_dl_pref', { downloader, savePath });
    }).catch((err) => { mp.hideLoading(); mp.toast((err && err.message) || '添加下载失败'); });
  }
});
