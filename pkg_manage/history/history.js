const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

function norm(x, i) {
  const src = x.src_fileitem || {};
  const dest = x.dest_fileitem || {};
  const path = dest.path || src.path || '';
  const name = src.name || (path ? String(path).split('/').pop() : '') || '整理记录';
  const ok = x.status === true || x.status === 'true' || x.status === 1 || x.status === '成功';
  return {
    key: 'h:' + (x.id || i), id: x.id,
    title: x.title || (x.registration && (x.registration.name || x.registration.title)) || name,
    fileName: name, path, destPath: dest.path || '', srcPath: src.path || '',
    time: fmt.formatDate(x.date || x.created_at || x.time || ''), timeText: fmt.timeAgo(x.date || x.created_at || x.time || ''),
    status: ok ? '成功' : '失败', ok, errmsg: x.errmsg || '',
    src: x.src_storage || src.storage || '', dest: x.dest_storage || dest.storage || '',
    size: fmt.formatSize((src.size || dest.size || 0)), raw: x
  };
}
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '', items: [], total: 0,
    filter: 'all', keyword: '', page: 1, hasMore: false, loadingMore: false
  },
  onLoad() { mp.applyPage(this); this.load(true); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load(true).then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  queryParams(page) {
    const q = { page, count: 30 };
    if (this.data.keyword) q.title = this.data.keyword;
    if (this.data.filter === 'success') q.status = 'true';
    else if (this.data.filter === 'fail') q.status = 'false';
    return q;
  },
  load(reset) {
    if (reset) this.setData({ loading: true, error: '' });
    const page = reset ? 1 : this.data.page;
    return api.get('/api/v1/history/transfer', this.queryParams(page)).then((data) => {
      const list = (data && (data.list || data.items)) || (Array.isArray(data) ? data : []);
      const total = (data && data.total) || list.length;
      const mapped = list.map(norm);
      const items = reset ? mapped : this.data.items.concat(mapped);
      this.setData({ loading: false, loadingMore: false, items, total, page: page + 1, hasMore: mapped.length >= 30 });
    }).catch((err) => this.setData({ loading: false, loadingMore: false, error: (err && err.message) || '加载失败' }));
  },
  onSearch(e) { this.setData({ keyword: String(e.detail.value || '').trim() }); },
  doSearch() { this.load(true); },
  onFilter(e) { this.setData({ filter: e.currentTarget.dataset.v }); this.load(true); },
  loadMore() { if (this.data.hasMore && !this.data.loadingMore) { this.setData({ loadingMore: true }); this.load(false); } },
  openItem(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    const content = ['状态：' + item.status + (item.errmsg ? (' - ' + item.errmsg) : ''), '源存储：' + (item.src || 'local'), '目标存储：' + (item.dest || 'local'), item.srcPath ? ('源：' + item.srcPath) : '', item.destPath ? ('目标：' + item.destPath) : '', item.time || ''].filter(Boolean).join('\n');
    wx.showModal({ title: item.title, content, showCancel: false, confirmText: '知道了' });
  },
  removeItem(e) {
    const item = e.currentTarget.dataset.item;
    if (!item) return;
    wx.showActionSheet({
      itemList: ['仅删除记录', '删除记录并删除源文件', '删除记录并删除目标文件', '删除记录及源/目标文件'],
      success: (res) => {
        const deleteSrc = res.tapIndex === 1 || res.tapIndex === 3;
        const deleteDest = res.tapIndex === 2 || res.tapIndex === 3;
        wx.showModal({
          title: '确认删除', content: (res.tapIndex === 0 ? '只删除这条整理记录？' : '将同时删除实际文件，无法恢复，确定继续？'), confirmColor: '#EB6B9E',
          success: (r) => {
            if (!r.confirm) return;
            api.del('/api/v1/history/transfer?deletesrc=' + deleteSrc + '&deletedest=' + deleteDest, item.raw || { id: item.id }).then(() => {
              mp.toast('已删除'); this.load(true);
            }).catch((err) => mp.toast((err && err.message) || '删除失败'));
          }
        });
      }
    });
  }
});
