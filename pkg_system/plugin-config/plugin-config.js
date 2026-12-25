const api = require('../../utils/api');
const mp = require('../../utils/mp');
const render = require('../../utils/plugin-render');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, error: '', id: '', name: '',
    fields: [], alerts: [], saving: false
  },
  onLoad(options) {
    mp.applyPage(this);
    this.setData({ id: decodeURIComponent(options.id || '') });
    this.load();
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  load() {
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/plugin/form/' + encodeURIComponent(this.data.id)).then((data) => {
      const d = data || {};
      if (d.render_mode && String(d.render_mode).indexOf('vue') >= 0) {
        this.setData({ loading: false, error: '该插件使用自定义 Vue 页面，可在插件页面查看原生信息页' });
        return;
      }
      const conf = d.conf || d.form || [];
      const result = render.flattenForm(conf);
      render.fillForm(result, d.model || {});
      this.model = Object.assign({}, d.model || {});
      this.setData({ loading: false, fields: result.fields, alerts: result.alerts });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载配置失败' }));
  },
  setField(key, value) {
    const fields = this.data.fields.map((f) => {
      if (f.key !== key) return f;
      const next = Object.assign({}, f, { value });
      if (f.kind === 'select' && !f.multiple) next.selectedText = (f.items.filter((it) => it.value === value)[0] || {}).title || '';
      if (f.kind === 'select' && f.multiple) {
        next.items = f.items.map((it) => Object.assign({}, it, { selected: (value || []).indexOf(it.value) >= 0 }));
        next.selectedText = next.items.filter((it) => it.selected).map((it) => it.title).join('、');
      }
      return next;
    });
    this.setData({ fields });
  },
  onInput(e) { const key = e.currentTarget.dataset.key; this.setField(key, e.detail.value); },
  onSwitch(e) { const key = e.currentTarget.dataset.key; this.setField(key, !!e.detail.value); },
  onPicker(e) {
    const key = e.currentTarget.dataset.key; const idx = Number(e.detail.value);
    const field = this.data.fields.filter((f) => f.key === key)[0];
    if (!field || !field.items[idx]) return;
    this.setField(key, field.items[idx].value);
  },
  onSlider(e) { this.setField(e.currentTarget.dataset.key, Number(e.detail.value)); },
  toggleOption(e) {
    const key = e.currentTarget.dataset.key; const value = e.currentTarget.dataset.value;
    const field = this.data.fields.filter((f) => f.key === key)[0];
    if (!field) return;
    const arr = Array.isArray(field.value) ? field.value.slice() : [];
    const at = arr.indexOf(value);
    if (at >= 0) arr.splice(at, 1); else arr.push(value);
    this.setField(key, arr);
  },
  save() {
    if (this.data.saving) return;
    const full = Object.assign({}, this.model || {});
    this.data.fields.forEach((f) => { full[f.key] = f.value; });
    this.setData({ saving: true });
    api.put('/api/v1/plugin/' + encodeURIComponent(this.data.id), full).then(() => {
      this.setData({ saving: false });
      mp.toast('已保存');
      this.load();
    }).catch((err) => { this.setData({ saving: false }); mp.toast((err && err.message) || '保存失败'); });
  }
});
