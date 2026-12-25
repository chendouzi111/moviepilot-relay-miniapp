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
      const conf = render.asList(d.conf || d.form || []);
      const model = Object.assign({}, d.model || {});
      // 只有真正没有 JSON 表单时才走通用字段兜底；vuetify/vue 只要有 conf 就正常渲染
      const result = conf.length ? render.flattenForm(conf) : render.formFromModel(model);
      if (!conf.length && conf.length === 0 && String(d.render_mode || '').toLowerCase() === 'vue') {
        if (!result.alerts.some((a) => a.text.indexOf('通用字段') >= 0)) {
          result.alerts.unshift({ type: 'info', text: '该插件使用自定义 Vue 配置页，小程序已按通用字段提供替代编辑；复杂配置可到 MoviePilot Web 端调整。' });
        }
      }
      render.fillForm(result, model);
      this.model = model;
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
    const nextModel = Object.assign({}, this.model || {});
    const changed = this.data.fields.filter((f) => f.key === key)[0];
    if (changed) nextModel[key] = value;
    render.refreshVisibility({ fields }, nextModel);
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
    let invalid = '';
    this.data.fields.forEach((f) => {
      if (invalid) return;
      let v = f.value;
      if (f.kind === 'tags') {
        const arr = String(v || '').split(/[,，\n]/).map((x) => x.trim()).filter(Boolean);
        v = f.items && f.items.length ? arr : arr;
      } else if (f.kind === 'text' && f.inputType === 'number') {
        if (String(v).trim() !== '') { const n = Number(v); v = isNaN(n) ? v : n; }
      } else if (f.kind === 'textarea' && this.model && this.model[f.key] && typeof this.model[f.key] === 'object') {
        const t = String(v || '').trim();
        if (t) { try { v = JSON.parse(t); } catch (e) { invalid = f.label + ' 需要合法 JSON'; return; } }
      }
      full[f.key] = v;
    });
    if (invalid) { mp.toast(invalid); return; }
    this.setData({ saving: true });
    api.put('/api/v1/plugin/' + encodeURIComponent(this.data.id), full).then(() => {
      this.setData({ saving: false });
      mp.toast('已保存');
      this.load();
    }).catch((err) => { this.setData({ saving: false }); mp.toast((err && err.message) || '保存失败'); });
  }
});
