const api = require('../../utils/api');
const mp = require('../../utils/mp');

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, saving: false, error: '', id: 0,
    name: '', description: '', triggerType: 'timer', timer: '', eventType: '', triggerIdx: 0,
    triggers: [{ v: 'timer', t: '定时触发' }, { v: 'event', t: '事件触发' }],
    actions: [], flows: [], catalog: [], catalogNames: [], addIdx: 0,
    actionSheet: { show: false, idx: -1, name: '', description: '', dataText: '' },
    flowSheet: { show: false, sourceIdx: 0, targetIdx: 0, condition: '' }
  },
  onLoad(o) {
    mp.applyPage(this);
    this.setData({ id: Number(o.id || 0) });
    this.loadCatalog(); this.load();
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  loadCatalog() {
    api.get('/api/v1/workflow/actions').then((d) => {
      const arr = Array.isArray(d) ? d : ((d && d.actions) || []);
      const catalog = arr.map((x) => ({ type: x.type, name: x.name || x.type, description: x.description || '', data: x.data || {} }));
      this.setData({ catalog, catalogNames: catalog.map((x) => ({ label: x.name })) });
    }).catch(() => {});
  },
  load() {
    const id = this.data.id; if (!id) { this.setData({ loading: false, error: '缺少工作流编号' }); return; }
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/workflow/' + id).then((w) => {
      this.raw = w || {};
      this.revision = w && w.definition_revision !== undefined ? w.definition_revision : null;
      const actions = (Array.isArray(w.actions) ? w.actions : []).map((a, i) => this.normAction(a, i));
      const flows = (Array.isArray(w.flows) ? w.flows : []).map((f, i) => Object.assign({}, f, { key: 'fl:' + (f.id || i), raw: f }));
      this.setData({
        loading: false, name: w.name || '', description: w.description || '', triggerType: w.trigger_type || 'timer', timer: w.timer || '', eventType: w.event_type || '',
        triggerIdx: (w.trigger_type || 'timer') === 'event' ? 1 : 0, actions, flows: this.decorateFlows(flows, actions)
      });
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载工作流详情失败' }));
  },
  normAction(a, i) {
    const pos = a.position || {};
    return {
      key: 'act:' + (a.id || i), id: a.id || ('act_' + Date.now() + '_' + i), type: a.type || 'Action', name: a.name || a.type || '动作节点',
      description: a.description || '', x: Number(pos.x !== undefined ? pos.x : (40 + i * 30)), y: Number(pos.y !== undefined ? pos.y : (40 + i * 110)),
      dataText: JSON.stringify(a.data || {}, null, 2), raw: a
    };
  },
  decorateFlows(flows, actions) {
    const map = {}; (actions || this.data.actions || []).forEach((a) => { map[a.id] = a.name; });
    return flows.map((f) => Object.assign({}, f, { sourceName: map[f.source] || f.source, targetName: map[f.target] || f.target }));
  },
  onName(e) { this.setData({ name: e.detail.value }); },
  onDesc(e) { this.setData({ description: e.detail.value }); },
  onTimer(e) { this.setData({ timer: e.detail.value }); },
  onEvent(e) { this.setData({ eventType: e.detail.value }); },
  onTrigger(e) { const idx = Number(e.detail.value) || 0; const t = this.data.triggers[idx] || this.data.triggers[0]; this.setData({ triggerIdx: idx, triggerType: t.v }); },
  onNodeMove(e) {
    const id = e.currentTarget.dataset.id; if (!id) return;
    const x = Math.round(e.detail.x || 0); const y = Math.round(e.detail.y || 0);
    const actions = this.data.actions.map((a) => a.id === id ? Object.assign({}, a, { x, y }) : a);
    this.setData({ actions });
  },
  addAction() {
    const cat = this.data.catalog[this.data.addIdx] || this.data.catalog[0];
    if (!cat) { mp.toast('动作目录为空'); return; }
    const n = this.data.actions.length;
    const action = {
      key: 'act:new:' + Date.now(), id: 'act_' + Date.now() + '_' + Math.floor(Math.random() * 1000), type: cat.type, name: cat.name, description: cat.description || '',
      x: 40 + (n % 2) * 160, y: 40 + n * 100, dataText: JSON.stringify(cat.data || {}, null, 2), raw: { id: '', type: cat.type, name: cat.name, description: cat.description || '' }
    };
    this.setData({ actions: this.data.actions.concat([action]) });
  },
  onAddPick(e) { this.setData({ addIdx: Number(e.detail.value) || 0 }); },
  editAction(e) {
    const idx = Number(e.currentTarget.dataset.idx); const a = this.data.actions[idx]; if (!a) return;
    this.setData({ actionSheet: { show: true, idx, name: a.name, description: a.description || '', dataText: a.dataText || '{}' } });
  },
  onActionName(e) { this.setData({ 'actionSheet.name': e.detail.value }); },
  onActionDesc(e) { this.setData({ 'actionSheet.description': e.detail.value }); },
  onActionData(e) { this.setData({ 'actionSheet.dataText': e.detail.value }); },
  closeActionSheet() { this.setData({ 'actionSheet.show': false }); },
  saveActionSheet() {
    const s = this.data.actionSheet; let data;
    try { data = JSON.parse(s.dataText || '{}'); } catch (err) { mp.toast('参数 JSON 格式不正确'); return; }
    const actions = this.data.actions.map((a, i) => i === s.idx ? Object.assign({}, a, { name: s.name, description: s.description, dataText: JSON.stringify(data, null, 2), raw: Object.assign({}, a.raw, { data }) }) : a);
    this.setData({ actions, flows: this.decorateFlows(this.data.flows, actions) });
    this.closeActionSheet();
  },
  deleteAction(e) {
    const idx = Number(e.currentTarget.dataset.idx); const a = this.data.actions[idx]; if (!a) return;
    wx.showModal({ title: '删除节点', content: '删除「' + a.name + '」及其连线？', confirmColor: '#EB6B9E', success: (r) => {
      if (!r.confirm) return;
      const actions = this.data.actions.filter((x, i) => i !== idx);
      const flows = this.data.flows.filter((f) => f.source !== a.id && f.target !== a.id);
      this.setData({ actions, flows: this.decorateFlows(flows, actions) });
    } });
  },
  addFlow() {
    if (this.data.actions.length < 2) { mp.toast('至少需要两个节点'); return; }
    this.setData({ flowSheet: { show: true, sourceIdx: 0, targetIdx: 1, condition: '' } });
  },
  onFlowSource(e) { this.setData({ 'flowSheet.sourceIdx': Number(e.detail.value) || 0 }); },
  onFlowTarget(e) { this.setData({ 'flowSheet.targetIdx': Number(e.detail.value) || 0 }); },
  onFlowCondition(e) { this.setData({ 'flowSheet.condition': e.detail.value }); },
  closeFlowSheet() { this.setData({ 'flowSheet.show': false }); },
  saveFlowSheet() {
    const s = this.data.flowSheet; const a = this.data.actions[s.sourceIdx]; const b = this.data.actions[s.targetIdx];
    if (!a || !b || a.id === b.id) { mp.toast('请选择不同的起点和终点'); return; }
    if (this.data.flows.some((f) => f.source === a.id && f.target === b.id)) { mp.toast('连线已存在'); return; }
    const flow = { key: 'fl:new:' + Date.now(), id: 'edge_' + a.id + '_' + b.id, source: a.id, target: b.id, condition: s.condition || '', animated: true, raw: { source: a.id, target: b.id, animated: true, condition: s.condition || null } };
    const flows = this.data.flows.concat([flow]);
    this.setData({ flows: this.decorateFlows(flows, this.data.actions) });
    this.closeFlowSheet();
  },
  deleteFlow(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const flows = this.data.flows.filter((x, i) => i !== idx);
    this.setData({ flows: this.decorateFlows(flows, this.data.actions) });
  },
  buildBody() {
    const base = {};
    Object.keys(this.raw || {}).forEach((k) => {
      if (['state', 'result', 'run_count', 'current_action', 'context', 'execution_state', 'add_time', 'last_time', 'definition_revision', 'expected_definition_revision'].indexOf(k) < 0) base[k] = this.raw[k];
    });
    base.id = this.data.id; base.name = String(this.data.name || '').trim(); base.description = String(this.data.description || '').trim();
    base.trigger_type = this.data.triggerType; base.timer = this.data.triggerType === 'timer' ? String(this.data.timer || '').trim() : '';
    base.event_type = this.data.triggerType === 'event' ? String(this.data.eventType || '').trim() : '';
    if (this.revision !== null) base.expected_definition_revision = this.revision;
    base.actions = this.data.actions.map((a) => {
      const prev = a.raw || {};
      let data = {};
      try { data = JSON.parse(a.dataText || '{}'); } catch (err) { data = prev.data || {}; }
      const out = Object.assign({}, prev, { id: a.id, type: a.type, name: a.name, description: a.description || '', position: { x: a.x, y: a.y }, data });
      return out;
    });
    base.flows = this.data.flows.map((f) => Object.assign({}, f.raw || {}, { id: f.id, source: f.source, target: f.target, animated: f.animated !== false, condition: f.condition ? f.condition : null }));
    return base;
  },
  save() {
    if (this.data.saving) return;
    if (!String(this.data.name || '').trim()) { mp.toast('请填写工作流名称'); return; }
    this.setData({ saving: true });
    api.put('/api/v1/workflow/' + this.data.id, this.buildBody()).then(() => {
      this.setData({ saving: false }); mp.toast('工作流已保存'); this.load();
    }).catch((err) => { this.setData({ saving: false }); mp.toast((err && err.message) || '保存失败'); });
  },
  run() {
    api.post('/api/v1/workflow/' + this.data.id + '/run?from_begin=true', {}).then((d) => mp.toast((d && d.message) || '已开始执行'))
      .catch((err) => mp.toast((err && err.message) || '执行失败'));
  },
  reset() {
    wx.showModal({ title: '重置执行状态', content: '仅重置工作流运行状态，不修改节点与连线。', success: (r) => {
      if (!r.confirm) return;
      api.post('/api/v1/workflow/' + this.data.id + '/reset', {}).then(() => { mp.toast('已重置'); this.load(); }).catch((err) => mp.toast((err && err.message) || '重置失败'));
    } });
  },
  share() {
    api.post('/api/v1/workflow/share', { workflow_id: this.data.id, share_title: this.data.name, share_comment: this.data.description || '' }).then(() => mp.toast('已分享到社区'))
      .catch((err) => mp.toast((err && err.message) || '分享失败'));
  },
  noop() {}
});
