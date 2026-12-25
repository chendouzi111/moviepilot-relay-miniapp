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
  const torrent = (ctx && ctx.torrent_info) || {};
  const title = meta.title || meta.name || meta.org_string || '资源';
  const size = Number(torrent.size) || 0;
  return {
    key: 'r:' + idx + ':' + title,
    title,
    site: torrent.site_name || meta.resource_team || '站点资源',
    meta: [torrent.resource_pix || meta.resource_pix, torrent.resource_type || meta.resource_type, meta.resource_effect || torrent.resource_effect].filter(Boolean).join(' · '),
    desc: meta.subtitle || '',
    size: fmt.formatSize(size),
    seeders: torrent.seeders || torrent.upload_count || 0,
    leechers: torrent.leechers || 0,
    raw: ctx
  };
}

Page({
  data: {
    night: true, theme: 'night', mpStyle: '',
    keyword: '', tab: 'media', loading: false, error: '', searched: false,
    media: [], resources: [], resourceCount: 0, page: 1
  },
  onLoad(options) {
    mp.applyPage(this);
    if (options && options.keyword) this.setData({ keyword: decodeURIComponent(options.keyword) });
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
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
    this.setData({ loading: true, error: '', searched: true, media: [], resources: [], resourceCount: 0, page: 1 });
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
    this.setData({ loading: true, error: '', tab: 'resource' });
    let items = reset ? [] : this.data.resources.slice();
    let parser;
    let gotEnd = false;
    const finish = () => {
      if (gotEnd) return; gotEnd = true;
      this.setData({ page: page + 1, resources: items, resourceCount: items.length, loading: false });
    };
    parser = sse.createParser({
      onMessage: (ev) => {
        const batch = (ev && (ev.items || ev.results || ev.data)) || [];
        if (Array.isArray(batch)) batch.forEach((ctx) => { items.push(resourceItem(ctx, items.length)); });
        this.setData({ resources: items, resourceCount: items.length });
      }
    });
    const url = '/api/v1/search/title/stream?keyword=' + encodeURIComponent(kw) + '&page=' + page + '&manual_paging=' + (page > 0 ? 'true' : 'false');
    let started = false;
    api.stream({ url, method: 'GET', timeout: 180000 }, {
      onStart: () => { started = true; },
      onChunk: (bytes) => { try { parser.feed(bytes); } catch (e) { /* ignore */ } },
      onEnd: () => { try { parser.end(); } catch (e) { /* ignore */ } finish(); },
      onFail: (err) => {
        try { parser.end(); } catch (e) { /* ignore */ }
        if (items.length) { this.setData({ resources: items, resourceCount: items.length, loading: false }); return; }
        // 回退到非流式接口
        api.get('/api/v1/search/title', { keyword: kw, page, count: 30 }).then((data) => {
          const arr = listOf(data).map(resourceItem);
          this.setData({ resources: arr, resourceCount: arr.length, loading: false, page: page + 1 });
        }).catch(() => this.setData({ loading: false, error: (err && err.message) || '资源搜索失败' }));
      }
    });
  },
  openDetail(e) { mp.openDetail(e.currentTarget.dataset.item); },
  copyTitle(e) {
    const text = e.currentTarget.dataset.text || '';
    if (!text) return;
    wx.setClipboardData({ data: text, success: () => mp.toast('已复制资源标题') });
  }
});
