const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function card(x, i) {
  const id = x.item_id || x.id || x.ItemId || '';
  const title = x.title || x.name || x.Name || '未命名';
  const year = x.year || x.production_year || x.productionYear || x.subtitle || '';
  return {
    key: 'm:' + i + ':' + id + ':' + title, id, title, year: String(year || '').slice(0, 12),
    type: x.type || x.item_type || x.ItemType || '',
    overview: x.overview || x.subtitle || '',
    poster: fmt.absImage(x.image || x.poster || x.image_url || ''),
    initial: title.slice(0, 1),
    played: !!x.played, favorite: !!x.favorite, unplayed: x.unplayed_count,
    server: x.server || '', raw: x
  };
}
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '', loadingMore: false,
    server: '', libraryId: '', name: '', image: '', keyword: '', sort: 'date_created', sortText: '最近添加',
    items: [], total: 0, startIndex: 0, hasMore: false,
    sorts: [{ v: 'date_created', t: '最近添加' }, { v: 'sort_name', t: '名称' }, { v: 'year', t: '年份' }, { v: 'rating', t: '评分' }]
  },
  onLoad(o) {
    mp.applyPage(this);
    this.setData({
      server: decodeURIComponent(o.server || ''), libraryId: decodeURIComponent(o.libraryId || ''),
      name: decodeURIComponent(o.name || '媒体库'), image: decodeURIComponent(o.image || '')
    });
    this.load(true);
  },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load(true).then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
  load(reset) {
    if (reset) this.setData({ loading: true, error: '', startIndex: 0 });
    else this.setData({ loadingMore: true });
    const q = {
      server: this.data.server, sort_by: this.data.sort, sort_order: 'desc',
      start_index: reset ? 0 : this.data.startIndex, limit: 36
    };
    if (this.data.libraryId) q.library_id = this.data.libraryId;
    if (this.data.keyword) q.keyword = this.data.keyword;
    return api.get('/api/v1/mediaserver/browse', q, { timeout: 60000 }).then((d) => {
      const raw = Array.isArray(d) ? { items: d } : (d || {});
      const arr = raw.items || raw.list || [];
      const mapped = arr.map((x, i) => card(x, (reset ? 0 : this.data.items.length) + i));
      const total = Number(raw.total_count || raw.total || (reset ? mapped.length : this.data.total)) || mapped.length;
      const items = reset ? mapped : this.data.items.concat(mapped);
      const next = Number(raw.next_start_index !== undefined ? raw.next_start_index : (reset ? mapped.length : this.data.startIndex + mapped.length));
      this.setData({ loading: false, loadingMore: false, items, total, startIndex: next, hasMore: raw.has_more !== undefined ? !!raw.has_more : mapped.length >= 36 });
    }).catch((err) => this.setData({ loading: false, loadingMore: false, error: (err && err.message) || '加载媒体库失败' }));
  },
  onSearch(e) { this.setData({ keyword: e.detail.value }); },
  doSearch() { this.load(true); },
  onSort(e) {
    const idx = Number(e.detail.value) || 0; const s = this.data.sorts[idx] || this.data.sorts[0];
    this.setData({ sort: s.v, sortText: s.t }); this.load(true);
  },
  loadMore() { if (this.data.hasMore && !this.data.loadingMore) this.load(false); },
  openItem(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    const content = [item.year ? ('年份：' + item.year) : '', item.type ? ('类型：' + item.type) : '', item.overview || '', item.played ? '已观看' : '未观看'].filter(Boolean).join('\n');
    wx.showModal({ title: item.title, content: content || '媒体库条目', showCancel: false, confirmText: '知道了' });
  }
});
