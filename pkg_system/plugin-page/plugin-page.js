const api = require('../../utils/api');
const mp = require('../../utils/mp');
const render = require('../../utils/plugin-render');

Page({
  data: { night: true, theme: 'night', mpStyle: '', loading: true, error: '', id: '', blocks: [], renderMode: '' },
  onLoad(options) {
    mp.applyPage(this);
    this.setData({ id: decodeURIComponent(options.id || '') });
    this.load();
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/plugin/page/' + encodeURIComponent(this.data.id)).then((data) => {
      const d = data || {};
      const blocks = render.flattenPage(d.page || d.elements || []);
      this.setData({ loading: false, blocks, renderMode: d.render_mode || '', error: blocks.length ? '' : '该插件页面没有可原生渲染的内容' });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载插件页面失败' }));
  },
  onBlockTap(e) {
    const idx = e.currentTarget.dataset.index;
    const block = this.data.blocks[idx];
    if (!block || block.type !== 'button' || !block.api) return;
    const url = block.api.indexOf('/') === 0 ? block.api : '/api/v1/' + block.api;
    const opts = { url, method: String(block.method || 'get').toUpperCase(), timeout: 60000 };
    api.request(opts).then(() => { mp.toast('操作完成'); this.load(); }).catch((err) => mp.toast((err && err.message) || '操作失败'));
  }
});
