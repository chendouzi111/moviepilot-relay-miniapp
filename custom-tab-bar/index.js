Component({
  data: {
    selected: 0,
    items: [
      { pagePath: '/pages/discover/discover', text: '发现', icon: '✦' },
      { pagePath: '/pages/subs/subs', text: '订阅', icon: '♡' },
      { pagePath: '/pages/mine/mine', text: '我的', icon: '◉' },
      { pagePath: '/pages/more/more', text: '更多', icon: '▦' }
    ]
  },
  methods: {
    onTap(e) {
      const idx = Number(e.currentTarget.dataset.index);
      const item = this.data.items[idx];
      if (!item) return;
      this.setData({ selected: idx });
      wx.switchTab({ url: item.pagePath });
    },
    onSearch() {
      wx.navigateTo({ url: '/pages/search/search' });
    }
  }
});
