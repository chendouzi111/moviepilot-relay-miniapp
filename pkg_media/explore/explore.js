const api = require('../../utils/api');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');

const G = {
  movie: [['全部', ''], ['动作', '28'], ['冒险', '12'], ['动画', '16'], ['喜剧', '35'], ['犯罪', '80'], ['纪录', '99'], ['剧情', '18'], ['家庭', '10751'], ['奇幻', '14'], ['历史', '36'], ['恐怖', '27'], ['悬疑', '9648'], ['爱情', '10749'], ['科幻', '878'], ['惊悚', '53'], ['战争', '10752']],
  tv: [['全部', ''], ['动作冒险', '10759'], ['动画', '16'], ['喜剧', '35'], ['犯罪', '80'], ['纪录', '99'], ['剧情', '18'], ['家庭', '10751'], ['悬疑', '9648'], ['科幻奇幻', '10765'], ['战争政治', '10768'], ['西部', '37']]
};
const LANG = [['全部', ''], ['中文', 'zh'], ['英语', 'en'], ['日语', 'ja'], ['韩语', 'ko'], ['法语', 'fr'], ['德语', 'de'], ['西班牙语', 'es']];
const TABS = [
  { id: 'tmdb_movies', label: '电影' }, { id: 'tmdb_tvs', label: '剧集' }, { id: 'douban_movies', label: '豆瓣电影' }, { id: 'douban_tvs', label: '豆瓣剧集' }, { id: 'bangumi', label: '番剧' }, { id: 'favorites', label: '收藏' }
];
function makeCard(m, idx) {
  const x = fmt.normalizeMedia(m);
  x.key = 'e:' + idx + ':' + x.media_source + ':' + x.media_id + ':' + (x.title || '');
  x.initial = (x.title || '?').slice(0, 1);
  x.meta = [x.year, x.type, x.vote ? ('★ ' + Number(x.vote).toFixed(1)) : ''].filter(Boolean).join(' · ');
  return x;
}
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '', tab: 'tmdb_movies', items: [], tabs: TABS, page: 1, hasMore: false, loadingMore: false,
    sorts: [{ label: '热门', v: 'hot' }, { label: '最新', v: 'new' }, { label: '高分', v: 'top' }], sortIdx: 0,
    genres: G.movie.map((x) => ({ label: x[0], v: x[1] })), genreIdx: 0,
    langs: LANG.map((x) => ({ label: x[0], v: x[1] })), langIdx: 0,
    showGenre: true, showLang: true
  },
  onLoad() { mp.applyPage(this); this.setupFilters(); this.load(true); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.load(true).then(() => wx.stopPullDownRefresh()); },
  onReachBottom() { this.loadMore(); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) }); },
  openSearch() { wx.navigateTo({ url: '/pages/search/search' }); },
  setupFilters() {
    const tab = this.data.tab;
    if (tab === 'favorites') this.setData({ showGenre: false, showLang: false });
    else if (tab === 'tmdb_movies' || tab === 'tmdb_tvs') {
      const g = (tab === 'tmdb_tvs' ? G.tv : G.movie).map((x) => ({ label: x[0], v: x[1] }));
      this.setData({ showGenre: true, showLang: true, genres: g, genreIdx: Math.min(this.data.genreIdx, g.length - 1) });
    } else if (tab === 'bangumi') {
      this.setData({ showGenre: true, showLang: false, genres: ['全部', '热血', '搞笑', '日常', '科幻', '恋爱', '奇幻', '治愈', '校园', '悬疑'].map((x) => ({ label: x, v: x === '全部' ? '' : x })), genreIdx: 0 });
    } else {
      this.setData({ showGenre: true, showLang: false, genres: ['全部', '喜剧', '爱情', '动作', '科幻', '动画', '悬疑', '惊悚', '犯罪', '冒险', '奇幻', '战争', '历史', '音乐', '家庭'].map((x) => ({ label: x, v: x === '全部' ? '' : x })), genreIdx: 0 });
    }
  },
  onTab(e) {
    const tab = e.currentTarget.dataset.tab; if (tab === this.data.tab) return;
    this.setData({ tab, items: [], page: 1, sortIdx: 0, genreIdx: 0, langIdx: 0 });
    this.setupFilters(); this.load(true);
  },
  onSort(e) { this.setData({ sortIdx: Number(e.detail.value) || 0 }); this.load(true); },
  onGenre(e) { this.setData({ genreIdx: Number(e.detail.value) || 0 }); this.load(true); },
  onLang(e) { this.setData({ langIdx: Number(e.detail.value) || 0 }); this.load(true); },
  endpointAndParams(page) {
    const tab = this.data.tab; const sort = this.data.sorts[this.data.sortIdx].v;
    if (tab === 'favorites') return { url: '/api/v1/mediaserver/favorites', q: { page, count: 30 } };
    if (tab === 'tmdb_movies' || tab === 'tmdb_tvs') {
      const q = { page };
      q.sort_by = sort === 'new' ? (tab === 'tmdb_tvs' ? 'first_air_date.desc' : 'release_date.desc') : (sort === 'top' ? 'vote_average.desc' : 'popularity.desc');
      const g = this.data.genres[this.data.genreIdx]; if (g && g.v) q.with_genres = g.v;
      const l = this.data.langs[this.data.langIdx]; if (l && l.v) q.with_original_language = l.v;
      return { url: '/api/v1/discover/' + tab, q };
    }
    if (tab === 'douban_movies' || tab === 'douban_tvs') {
      const q = { page, sort: sort === 'new' ? 'R' : (sort === 'top' ? 'S' : 'U') };
      const g = this.data.genres[this.data.genreIdx]; if (g && g.v) q.tags = g.v;
      return { url: '/api/v1/discover/' + tab, q };
    }
    const q = { type: 2, count: 30, page, sort: sort === 'top' ? 'rank' : (sort === 'new' ? 'date' : 'heat') };
    const g = this.data.genres[this.data.genreIdx]; if (g && g.v) q.cat = g.v;
    return { url: '/api/v1/discover/bangumi', q };
  },
  load(reset) {
    if (reset) this.setData({ loading: true, error: '', page: 1, items: [] });
    else this.setData({ loadingMore: true });
    const page = reset ? 1 : this.data.page;
    const ep = this.endpointAndParams(page);
    return api.get(ep.url, ep.q, { timeout: 45000 }).then((data) => {
      let arr = Array.isArray(data) ? data : ((data && (data.items || data.list || data.results)) || []);
      if (this.data.tab === 'favorites' && data && Array.isArray(data.items)) arr = data.items;
      const base = reset ? 0 : this.data.items.length;
      const mapped = arr.map((x, i) => makeCard(x, base + i));
      const items = reset ? mapped : this.data.items.concat(mapped);
      this.setData({ loading: false, loadingMore: false, items, page: page + 1, hasMore: mapped.length >= 20 });
    }).catch((err) => this.setData({ loading: false, loadingMore: false, error: (err && err.message) || '加载失败' }));
  },
  loadMore() { if (!this.data.hasMore || this.data.loadingMore || this.data.loading) return; this.load(false); },
  openDetail(e) { mp.openDetail(e.currentTarget.dataset.item); }
});
