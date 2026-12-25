const api = require('../../utils/api');
const mp = require('../../utils/mp');
const FORM = require('../../utils/system-form');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, saving: false, error: '',
    groups: [], groupIdx: 0, fields: [], dirtyCount: 0
  },
  onLoad() {
    mp.applyPage(this);
    const groups = [];
    FORM.fields.forEach((f) => { if (groups.indexOf(f.group) < 0) groups.push(f.group); });
    this.setData({ groups, groupIdx: 0 });
    this.env = {};
    api.get('/api/v1/system/env').catch(() => ({})).then((env) => { this.env = env || {}; return this.loadGroup(0); })
      .catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载设置失败' }));
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  onGroup(e) {
    const idx = Number(e.currentTarget.dataset.idx) || 0;
    if (idx === this.data.groupIdx) return;
    this.setData({ groupIdx: idx });
    this.loadGroup(idx);
  },
  loadGroup(idx) {
    const group = this.data.groups[idx];
    const rawFields = FORM.fields.filter((f) => f.group === group);
    this.setData({ loading: true, error: '', dirtyCount: 0 });
    return Promise.all(rawFields.map((f) => api.get('/api/v1/system/setting/' + encodeURIComponent(f.key)).then((d) => (d && d.value !== undefined ? d.value : null)).catch(() => null))).then((vals) => {
      this.origin = {}; this.values = {};
      const fields = rawFields.map((f, i) => {
        const v = vals[i];
        this.origin[f.key] = JSON.stringify(v);
        this.values[f.key] = v;
        const choices = (f.choices || []).map((c) => ({ value: c[0], label: c[1] }));
        let text = v === null || v === undefined ? '' : (Array.isArray(v) ? v.join(', ') : String(v));
        if (choices.length) { const hit = choices.filter((c) => String(c.value) === String(v))[0]; text = hit ? hit.label : String(v === null || v === undefined ? '' : v); }
        return {
          key: f.key, title: f.title, kind: f.kind, choices, choiceText: text,
          value: f.kind === 'toggle' ? !!v : text,
          rawValue: v, visible: true,
          placeholder: f.kind === 'list' ? '多个值用逗号分隔' : (f.kind === 'integer' || f.kind === 'decimal' ? ((f.min !== undefined ? ('最小 ' + f.min) : '') + (f.max !== undefined ? (' 最大 ' + f.max) : '')) : '')
        };
      });
      this.setData({ loading: false, fields });
      this.refreshVisibility();
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载分组失败' }));
  },
  allValues() { return Object.assign({}, this.env || {}, this.values || {}); },
  refreshVisibility() {
    const group = this.data.groups[this.data.groupIdx];
    const rawFields = FORM.fields.filter((f) => f.group === group);
    const vals = this.allValues();
    const byKey = {}; rawFields.forEach((f) => { byKey[f.key] = f; });
    const fields = this.data.fields.map((f, i) => {
      const spec = rawFields[i] || {};
      let visible = true;
      if (spec.when) visible = Object.keys(spec.when).every((k) => String(vals[k]) === String(spec.when[k]));
      return Object.assign({}, f, { visible });
    });
    this.setData({ fields });
  },
  changedKeys() {
    const keys = [];
    this.data.fields.forEach((f) => {
      if (f.kind === 'toggle') { if (JSON.stringify(!!this.values[f.key]) !== this.origin[f.key]) keys.push(f.key); }
      else if (JSON.stringify(this.values[f.key]) !== this.origin[f.key]) keys.push(f.key);
    });
    return keys;
  },
  markChanged() { this.setData({ dirtyCount: this.changedKeys().length }); },
  onToggle(e) {
    const key = e.currentTarget.dataset.key;
    const val = !!e.detail.value;
    this.values[key] = val;
    const fields = this.data.fields.map((f) => f.key === key ? Object.assign({}, f, { value: val }) : f);
    this.setData({ fields });
    this.refreshVisibility(); this.markChanged();
  },
  onInput(e) {
    const key = e.currentTarget.dataset.key;
    const f = this.data.fields.filter((x) => x.key === key)[0]; if (!f) return;
    const text = e.detail.value;
    let val = text;
    if (f.kind === 'integer') val = text === '' ? null : parseInt(text, 10);
    else if (f.kind === 'decimal') val = text === '' ? null : Number(text);
    else if (f.kind === 'list') val = text.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean);
    else val = text;
    this.values[key] = val;
    const fields = this.data.fields.map((x) => x.key === key ? Object.assign({}, x, { value: text }) : x);
    this.setData({ fields });
    this.refreshVisibility(); this.markChanged();
  },
  onPicker(e) {
    const key = e.currentTarget.dataset.key; const idx = Number(e.detail.value) || 0;
    const f = this.data.fields.filter((x) => x.key === key)[0]; if (!f) return;
    const c = f.choices[idx]; if (!c) return;
    this.values[key] = c.value;
    const fields = this.data.fields.map((x) => x.key === key ? Object.assign({}, x, { value: c.value === true, choiceText: c.label }) : x);
    this.setData({ fields });
    this.refreshVisibility(); this.markChanged();
  },
  save() {
    if (this.data.saving) return;
    const keys = this.changedKeys();
    if (!keys.length) { mp.toast('没有需要保存的修改'); return; }
    this.setData({ saving: true });
    let chain = Promise.resolve();
    keys.forEach((key) => {
      const val = this.values[key];
      chain = chain.then(() => api.post('/api/v1/system/setting/' + encodeURIComponent(key), JSON.stringify(val)));
    });
    chain.then(() => {
      this.setData({ saving: false });
      mp.toast('已保存 ' + keys.length + ' 项设置');
      this.loadGroup(this.data.groupIdx);
    }).catch((err) => { this.setData({ saving: false }); mp.toast((err && err.message) || '保存失败'); });
  }
});
