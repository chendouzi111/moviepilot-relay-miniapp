const api = require('../../utils/api');
const mp = require('../../utils/mp');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: false, saving: false, error: '', editing: false,
    form: { name: '', url: '', pri: '0', timeout: '15', rss: '', downloader: '', cookie: '', ua: '', apikey: '', token: '', filter: '', is_active: true, proxy: false, render: false, limited: false, limit_interval: '', limit_count: '', limit_seconds: '' },
    downloaders: [{ name: '默认下载器' }], dlText: '默认下载器'
  },
  onLoad(o) {
    mp.applyPage(this);
    const app = getApp();
    const raw = (app && app.globalData && app.globalData.siteEditDraft) || null;
    if (app && app.globalData) app.globalData.siteEditDraft = null;
    const editing = !!(raw && raw.id);
    this.raw = raw || {};
    const r = raw || {};
    const form = {
      name: r.name || '', url: r.url || '', pri: String(r.pri !== undefined ? r.pri : 0), timeout: String(r.timeout !== undefined && r.timeout !== null ? r.timeout : 15),
      rss: r.rss || '', downloader: r.downloader || '', cookie: r.cookie || '', ua: r.ua || '', apikey: r.apikey || r.api_key || '', token: r.token || '', filter: r.filter || '',
      is_active: r.is_active !== false && r.is_active !== 0, proxy: !!(r.proxy === 1 || r.proxy === true), render: !!(r.render === 1 || r.render === true),
      limited: Number(r.limit_interval || 0) > 0 || Number(r.limit_count || 0) > 0 || Number(r.limit_seconds || 0) > 0,
      limit_interval: r.limit_interval ? String(r.limit_interval) : '', limit_count: r.limit_count ? String(r.limit_count) : '', limit_seconds: r.limit_seconds ? String(r.limit_seconds) : ''
    };
    this.setData({ editing, form, dlText: form.downloader || '默认下载器', timeout: r.timeout });
    api.get('/api/v1/download/clients').catch(() => []).then((list) => {
      const downloaders = [{ name: '默认下载器' }].concat((Array.isArray(list) ? list : []).map((x) => ({ name: x.name })));
      this.setData({ downloaders });
    });
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.navigateBack({ delta: 1 }) }); },
  onInput(e) { const key = e.currentTarget.dataset.key; const form = Object.assign({}, this.data.form); form[key] = e.detail.value; this.setData({ form }); },
  onSwitch(e) { const key = e.currentTarget.dataset.key; const form = Object.assign({}, this.data.form); form[key] = !!e.detail.value; this.setData({ form }); },
  onDownloader(e) { const idx = Number(e.detail.value) || 0; const name = idx === 0 ? '' : (this.data.downloaders[idx] || {}).name || ''; const form = Object.assign({}, this.data.form, { downloader: name }); this.setData({ form, dlText: name || '默认下载器' }); },
  save() {
    if (this.data.saving) return;
    const f = this.data.form;
    if (!String(f.url || '').trim()) { mp.toast('请填写站点地址'); return; }
    if (this.data.editing && !String(f.name || '').trim()) { mp.toast('请填写站点名称'); return; }
    const num = (v) => String(v || '').trim() === '' ? null : Number(v);
    const payload = {
      url: String(f.url).trim(), pri: Number(f.pri) || 0, timeout: num(f.timeout), rss: String(f.rss || '').trim(), downloader: String(f.downloader || '').trim(),
      cookie: String(f.cookie || '').trim(), ua: String(f.ua || '').trim(), apikey: String(f.apikey || '').trim(), token: String(f.token || '').trim(),
      filter: String(f.filter || '').trim(), is_active: !!f.is_active, proxy: f.proxy ? 1 : 0, render: f.render ? 1 : 0,
      limit_interval: f.limited ? (num(f.limit_interval) || 0) : 0, limit_count: f.limited ? (num(f.limit_count) || 0) : 0, limit_seconds: f.limited ? (num(f.limit_seconds) || 0) : 0
    };
    if (!this.data.editing || f.name) payload.name = String(f.name || '').trim();
    else if (this.data.editing) payload.name = String(f.name || '').trim();
    const body = Object.assign({}, this.raw || {}, payload);
    if (!this.data.editing) delete body.id;
    this.setData({ saving: true });
    const req = this.data.editing ? api.put('/api/v1/site/', body) : api.post('/api/v1/site/', body);
    req.then(() => { this.setData({ saving: false }); mp.toast(this.data.editing ? '站点已保存' : '站点已添加'); wx.navigateBack({ delta: 1 }); })
      .catch((err) => { this.setData({ saving: false }); mp.toast((err && err.message) || '保存失败'); });
  }
});
