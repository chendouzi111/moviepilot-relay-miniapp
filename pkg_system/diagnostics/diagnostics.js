const api = require('../../utils/api');
const mp = require('../../utils/mp');

const WORD_TABS = [
  { id: 'identifiers', label: '识别词', key: 'identifiers' },
  { id: 'releaseGroups', label: '制作组', key: 'CustomReleaseGroups' },
  { id: 'customization', label: '占位符', key: 'Customization' },
  { id: 'excludeWords', label: '屏蔽词', key: 'TransferExcludeWords' }
];
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', tab: 'health', loadingTab: false, error: '',
    tabs: [{ id: 'health', label: '系统检查' }, { id: 'logs', label: '实时日志' }, { id: 'words', label: '词表' }, { id: 'test', label: '识别/规则' }, { id: 'net', label: '网络' }, { id: 'schedule', label: '任务' }],
    modules: [], filteredModules: [], moduleFilter: '', testingId: '', moduleResult: '',
    logs: [], logAll: [], logKeyword: '', logLoading: false,
    wordTabs: WORD_TABS, wordTab: 'identifiers', wordText: '', wordLoading: false, wordSaving: false, wordOriginal: [],
    testMode: 'recognize', testTitle: '', testSubtitle: '', testResult: '', testLoading: false, ruleGroups: [], ruleGroupIdx: 0, ruleGroupName: '',
    netTargets: [], netResults: [], netTesting: '', netAllTesting: false,
    schedules: [], processes: [], scheduleLoading: false
  },
  onLoad() { mp.applyPage(this); this.loadTab('health'); },
  onShow() { mp.applyPage(this); },
  onPullDownRefresh() { this.loadTab(this.data.tab).then(() => wx.stopPullDownRefresh()); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  onTab(e) { const tab = e.currentTarget.dataset.tab; if (tab === this.data.tab) return; this.setData({ tab, error: '' }); this.loadTab(tab); },
  loadTab(tab) {
    if (tab === 'health') return this.loadHealth();
    if (tab === 'logs') return this.loadLogs();
    if (tab === 'words') return this.loadWords();
    if (tab === 'net') return this.loadNet();
    if (tab === 'schedule') return this.loadSchedule();
    if (tab === 'test') return this.loadRuleGroups();
    return Promise.resolve();
  },
  loadHealth() {
    this.setData({ loadingTab: true, error: '' });
    return api.get('/api/v1/system/modulelist').then((d) => {
      const arr = Array.isArray(d) ? d : ((d && d.modules) || []);
      const modules = arr.map((x, i) => ({ key: 'm:' + (x.id || i), id: x.id, name: x.name_i18n || x.name || x.id, type: x.type || x.module_type || '', result: '', ok: null }));
      this.setData({ loadingTab: false, modules, filteredModules: modules });
    }).catch((err) => this.setData({ loadingTab: false, error: (err && err.message) || '加载系统模块失败' }));
  },
  testModule(e) {
    const id = e.currentTarget.dataset.id; if (!id || this.data.testingId) return;
    this.setData({ testingId: id });
    api.get('/api/v1/system/moduletest/' + encodeURIComponent(id), null, { timeout: 60000 }).then((d) => {
      const msg = (d && d.message) || '模块运行正常';
      this.setModuleResult(id, true, msg);
    }).catch((err) => this.setModuleResult(id, false, (err && err.message) || '检测未通过'));
  },
  setModuleResult(id, ok, msg) {
    const modules = this.data.modules.map((m) => m.id === id ? Object.assign({}, m, { result: msg, ok }) : m);
    this.setData({ modules, testingId: '' }); this.applyModuleFilter();
  },
  testAllModules() {
    if (this.data.testingId) return;
    const ids = this.data.modules.map((m) => m.id);
    let i = 0;
    const next = () => {
      if (i >= ids.length) { mp.toast('系统模块检查完成'); return; }
      const id = ids[i++]; this.setData({ testingId: id });
      api.get('/api/v1/system/moduletest/' + encodeURIComponent(id), null, { timeout: 60000 }).then((d) => this.setModuleResult(id, true, (d && d.message) || '正常')).catch((err) => this.setModuleResult(id, false, (err && err.message) || '失败')).then(next);
    };
    next();
  },
  onModuleFilter(e) { this.setData({ moduleFilter: e.detail.value }); this.applyModuleFilter(); },
  applyModuleFilter() {
    const kw = String(this.data.moduleFilter || '').trim().toLowerCase();
    this.setData({ filteredModules: this.data.modules.filter((x) => !kw || String(x.name).toLowerCase().indexOf(kw) >= 0 || String(x.id).toLowerCase().indexOf(kw) >= 0) });
  },
  loadLogs() {
    this.setData({ logLoading: true, error: '' });
    return api.get('/api/v1/plugin/AgentTrustRelay/admin/logs', { length: 240, logfile: 'moviepilot.log' }, { timeout: 30000, noAuthRedirect: true }).then((d) => {
      let lines = [];
      if (d && Array.isArray(d.lines)) lines = d.lines;
      else {
        let text = typeof d === 'string' ? d : (d && (d.text || d.data || d.log) || '');
        if (typeof text !== 'string') text = JSON.stringify(text);
        lines = String(text || '').split(/\r?\n/);
      }
      lines = lines.filter((x) => String(x).trim()).slice(-240).reverse();
      this.setData({ logLoading: false, logAll: lines, logs: lines, logKeyword: '' });
    }).catch((err) => this.setData({ logLoading: false, error: (err && err.message) || '读取日志失败' }));
  },
  onLogKeyword(e) { const kw = String(e.detail.value || '').toLowerCase(); this.setData({ logKeyword: e.detail.value, logs: this.data.logAll.filter((l) => !kw || l.toLowerCase().indexOf(kw) >= 0) }); },
  wordTabOf(id) { return WORD_TABS.filter((w) => w.id === id)[0] || WORD_TABS[0]; },
  loadWords() {
    const wt = this.wordTabOf(this.data.wordTab);
    this.setData({ wordLoading: true, wordText: '', error: '' });
    let req;
    if (wt.id === 'identifiers') req = api.get('/api/v1/system/identifiers').then((d) => (d && d.identifiers) || []);
    else req = api.get('/api/v1/system/setting/' + wt.key).then((d) => { const v = d && d.value; return Array.isArray(v) ? v : (typeof v === 'string' ? v.split(/\n/) : []); });
    return req.then((arr) => {
      const list = arr.map((x) => String(x)).filter(Boolean);
      this.setData({ wordLoading: false, wordOriginal: list, wordText: list.join('\n') });
    }).catch((err) => this.setData({ wordLoading: false, error: (err && err.message) || '读取词表失败' }));
  },
  onWordTab(e) { this.setData({ wordTab: e.currentTarget.dataset.id }); this.loadWords(); },
  onWordInput(e) { this.setData({ wordText: e.detail.value }); },
  saveWords() {
    if (this.data.wordSaving) return;
    const wt = this.wordTabOf(this.data.wordTab);
    const lines = String(this.data.wordText || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    this.setData({ wordSaving: true });
    let req;
    if (wt.id === 'identifiers') req = api.post('/api/v1/system/identifiers', { identifiers: lines, expected_identifiers: this.data.wordOriginal });
    else req = api.post('/api/v1/system/setting/' + wt.key, JSON.stringify(lines));
    req.then(() => { this.setData({ wordSaving: false, wordOriginal: lines }); mp.toast('词表已保存'); })
      .catch((err) => { this.setData({ wordSaving: false }); mp.toast((err && err.message) || '保存失败'); });
  },
  loadRuleGroups() {
    this.setData({ loadingTab: true, error: '' });
    return api.get('/api/v1/rule/groups', { include_usage: false }).then((d) => {
      const arr = Array.isArray(d) ? d : ((d && (d.rule_groups || d.groups || d.items)) || []);
      const ruleGroups = arr.map((g, i) => ({ key: 'rg:' + (g.id || i), id: g.id || g.name || '', name: g.name || g.id || ('规则组 ' + (i + 1)) }));
      const idx = this.data.ruleGroupIdx < ruleGroups.length ? this.data.ruleGroupIdx : 0;
      this.setData({ loadingTab: false, ruleGroups, ruleGroupIdx: idx, ruleGroupName: ruleGroups[idx] ? ruleGroups[idx].name : '' });
    }).catch((err) => this.setData({ loadingTab: false, error: (err && err.message) || '加载规则组失败' }));
  },
  onRuleGroup(e) { const idx = Number(e.detail.value) || 0; const g = this.data.ruleGroups[idx]; this.setData({ ruleGroupIdx: idx, ruleGroupName: g ? g.name : '', testResult: '' }); },
  onTestMode(e) { const v = e.currentTarget.dataset.v; this.setData({ testMode: v, testResult: '' }); if (v === 'ruletest' && !this.data.ruleGroups.length) this.loadRuleGroups(); },
  onTestTitle(e) { this.setData({ testTitle: e.detail.value }); },
  onTestSubtitle(e) { this.setData({ testSubtitle: e.detail.value }); },
  runTest() {
    const title = String(this.data.testTitle || '').trim();
    if (!title) { mp.toast('请输入片名'); return; }
    this.setData({ testLoading: true, testResult: '' });
    if (this.data.testMode === 'recognize') {
      api.get('/api/v1/media/recognize', { title, subtitle: this.data.testSubtitle || '' }, { timeout: 60000 }).then((d) => {
        const meta = (d && d.meta_info) || d || {}; const media = (d && d.media_info) || {};
        const result = ['识别标题：' + (media.title || meta.name || meta.cn_name || '—'), '年份：' + (media.year || meta.year || '—') + ' · 类型：' + (media.type || meta.type || '—'), '季集：' + (meta.season_episode || '—'), '分辨率：' + (meta.resource_pix || '—') + ' · 来源：' + (meta.web_source || meta.resource_type || '—'), '制作组：' + (meta.resource_team || '—')].join('\n');
        this.setData({ testLoading: false, testResult: result });
      }).catch((err) => this.setData({ testLoading: false, testResult: '识别失败：' + ((err && err.message) || '未知错误') }));
    } else {
      if (!this.data.ruleGroupName) { this.setData({ testLoading: false, testResult: '暂无过滤规则组，请先在 MoviePilot 网页端「规则管理」中创建。' }); return; }
      api.get('/api/v1/system/ruletest', { title, subtitle: this.data.testSubtitle || '', rulegroup_name: this.data.ruleGroupName }, { timeout: 60000 }).then((d) => {
        const data = d || {};
        const matched = data.matched === true || data.matched === 'true';
        const meta = data.meta_info || {};
        this.setData({ testLoading: false, testResult: ['规则测试：' + (matched ? '匹配成功' : '未匹配'), data.rulegroup_name ? ('规则组：' + data.rulegroup_name) : '', data.priority !== undefined && data.priority !== null ? ('优先级：' + data.priority) : '', meta.type ? ('类型：' + meta.type) : '', meta.season_episode ? ('季集：' + meta.season_episode) : '', meta.resource_pix ? ('分辨率：' + meta.resource_pix) : ''].filter(Boolean).join('\n') });
      }).catch((err) => this.setData({ testLoading: false, testResult: '规则测试结果：' + ((err && err.message) || '未匹配') }));
    }
  },
  loadNet() {
    this.setData({ loadingTab: true, error: '' });
    return api.get('/api/v1/system/nettest/targets').then((d) => {
      const arr = Array.isArray(d) ? d : [];
      this.setData({ loadingTab: false, netTargets: arr.map((x, i) => ({ key: 'nt:' + (x.id || i), id: x.id, name: x.name || x.id, address: x.address || '', result: '', ok: null })) });
    }).catch((err) => this.setData({ loadingTab: false, error: (err && err.message) || '加载网络测试目标失败' }));
  },
  testNet(e) {
    const id = e.currentTarget.dataset.id; if (!id || this.data.netTesting) return;
    this.setData({ netTesting: id });
    api.get('/api/v1/system/nettest', { target_id: id }, { timeout: 45000 }).then((d) => {
      const data = (d && d.data) || d || {};
      const time = data.time !== undefined ? data.time : (data.latency !== undefined ? data.latency : null);
      this.setNetResult(id, true, '连通正常' + (time !== null ? (' · ' + Math.round(Number(time)) + ' ms') : ''));
    }).catch((err) => this.setNetResult(id, false, (err && err.message) || '连接失败'));
  },
  setNetResult(id, ok, msg) { this.setData({ netTesting: '', netTargets: this.data.netTargets.map((t) => t.id === id ? Object.assign({}, t, { result: msg, ok }) : t) }); },
  testAllNet() {
    if (this.data.netAllTesting) return;
    this.setData({ netAllTesting: true });
    let i = 0;
    const next = () => {
      if (i >= this.data.netTargets.length) { this.setData({ netAllTesting: false }); mp.toast('网络测试完成'); return; }
      const t = this.data.netTargets[i++]; this.setData({ netTesting: t.id });
      api.get('/api/v1/system/nettest', { target_id: t.id }, { timeout: 45000 }).then((d) => {
        const data = (d && d.data) || d || {}; const time = data.time !== undefined ? data.time : data.latency;
        this.setNetResult(t.id, true, '连通正常' + (time !== undefined && time !== null ? (' · ' + Math.round(Number(time)) + ' ms') : ''));
      }).catch((err) => this.setNetResult(t.id, false, (err && err.message) || '失败')).then(next);
    };
    next();
  },
  loadSchedule() {
    this.setData({ scheduleLoading: true, error: '' });
    const safe = (p) => p.catch(() => []);
    return Promise.all([safe(api.get('/api/v1/dashboard/schedule', { page: 1, count: 80 })), safe(api.get('/api/v1/dashboard/processes', { page: 1, count: 40 }))]).then((res) => {
      const s = Array.isArray(res[0]) ? res[0] : ((res[0] && res[0].items) || []);
      const p = Array.isArray(res[1]) ? res[1] : ((res[1] && res[1].items) || []);
      this.setData({
        scheduleLoading: false,
        schedules: s.map((x, i) => ({ key: 's:' + (x.id || i), name: x.name || x.id || '后台服务', provider: x.provider || '', status: x.status || '等待', next: x.next_run || '' })),
        processes: p.map((x, i) => ({ key: 'p:' + (x.pid || i), name: x.name || x.cmd || '进程', pid: x.pid || '', cpu: x.cpu || 0, memory: x.memory || x.mem || 0 }))
      });
    });
  }
});
