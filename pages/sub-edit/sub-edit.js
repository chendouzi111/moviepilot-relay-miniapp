const api = require('../../utils/api');
const mp = require('../../utils/mp');

const QUALITY_OPTS = [
  { title: '全部', value: '' }, { title: '蓝光原盘', value: 'Blu-?Ray.+VC-?1|Blu-?Ray.+AVC|UHD.+blu-?ray.+HEVC|MiniBD' },
  { title: 'Remux', value: 'Remux' }, { title: 'BluRay', value: 'Blu-?Ray' }, { title: 'UHD', value: 'UHD|UltraHD' },
  { title: 'WEB-DL', value: 'WEB-?DL|WEB-?RIP' }, { title: 'HDTV', value: 'HDTV' }, { title: 'H265/HEVC', value: '[Hx].?265|HEVC' }
];
const RES_OPTS = [{ title: '全部', value: '' }, { title: '4K', value: '4K|2160p|x2160' }, { title: '1080P', value: '1080[pi]|x1080' }, { title: '720P', value: '720[pi]|x720' }];
const EFFECT_OPTS = [{ title: '全部', value: '' }, { title: '杜比视界', value: 'Dolby[\\s.]+Vision|DOVI|[\\s.]+DV[\\s.]+' }, { title: '杜比全景声', value: 'Dolby[\\s.]*\\+?Atmos|Atmos' }, { title: 'HDR', value: '[\\s.]+HDR[\\s.]+|HDR10|HDR10\\+' }, { title: 'SDR', value: '[\\s.]+SDR[\\s.]+' }];

function normType(t) {
  const s = String(t || '').toLowerCase();
  if (s.indexOf('剧') >= 0 || s.indexOf('tv') >= 0 || s.indexOf('series') >= 0) return '电视剧';
  return '电影';
}
function pickOption(opts, value) {
  const hit = (opts || []).filter((o) => String(o.value) === String(value))[0];
  return hit || (opts || [])[0] || { title: '', value: '' };
}

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, saving: false, error: '',
    mode: 'new', id: 0, defaultType: '电影',
    form: {
      name: '', year: '', type: '电影', season: '1', total_episode: 0, start_episode: 0,
      quality: '', resolution: '', effect: '', best_version: false, best_version_full: false,
      search_imdbid: false, search_interval: '', keyword: '', save_path: '', downloader: '',
      episode_group: '', include: '', exclude: '', custom_words: '', media_category: ''
    },
    qText: '全部', rText: '全部', eText: '全部', dlText: '默认下载器',
    downloaders: [{ name: '默认下载器' }], paths: [''],
    sites: [], selectedSiteIds: [], filterGroups: [], selectedGroups: [],
    qualityOpts: QUALITY_OPTS, resOpts: RES_OPTS, effectOpts: EFFECT_OPTS
  },
  onLoad(o) {
    mp.applyPage(this);
    const mode = o.mode || 'new';
    this.setData({ mode, id: Number(o.id || 0), defaultType: decodeURIComponent(o.type || '电影') });
    this.loadOptions().then(() => this.initData()).catch((err) => this.setData({ loading: false, error: (err && err.message) || '加载选项失败' }));
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/subs/subs' }) }); },
  loadOptions() {
    const safe = (p, d) => p.catch(() => d);
    return Promise.all([
      safe(api.get('/api/v1/site/', { page: 1, count: 100 }), []),
      safe(api.get('/api/v1/rule/groups', { include_usage: false }), {}),
      safe(api.get('/api/v1/download/clients'), []),
      safe(api.get('/api/v1/download/paths'), [])
    ]).then((res) => {
      const sites = (Array.isArray(res[0]) ? res[0] : []).filter((x) => x && x.id).map((x) => ({ id: Number(x.id), name: x.name || x.domain || ('站点 ' + x.id), active: x.is_active !== false }));
      const groupsRaw = (res[1] && res[1].rule_groups) || [];
      const filterGroups = groupsRaw.map((g) => ({ name: g.name, rule: g.rule_string || '' })).filter((g) => g.name);
      const downloaders = [{ name: '默认下载器' }].concat((Array.isArray(res[2]) ? res[2] : []).map((x) => ({ name: x.name || x.id })));
      const paths = [''].concat((Array.isArray(res[3]) ? res[3] : []).map((x) => x.save_path || x.path).filter(Boolean));
      this.setData({ sites, filterGroups, downloaders, paths });
    });
  },
  initData() {
    if (this.data.mode === 'default') return this.loadDefaultConfig(this.data.defaultType);
    const draft = (getApp().globalData && getApp().globalData.subEditDraft) || {};
    const raw = draft.raw || draft || {};
    const type = normType(draft.type || raw.type || decodeURIComponent((this.options || {}).type || '电影'));
    const form = Object.assign({}, this.data.form, {
      name: draft.name || raw.name || '', year: String(draft.year || raw.year || ''), type,
      season: String(draft.season || raw.season || 1), total_episode: Number(raw.total_episode || 0),
      start_episode: Number(raw.start_episode || 0), quality: raw.quality || '', resolution: raw.resolution || '',
      effect: raw.effect || '', best_version: !!(raw.best_version === true || raw.best_version === 1 || raw.best_version === '1'),
      best_version_full: !!(raw.best_version_full === true || raw.best_version_full === 1 || raw.best_version_full === '1' || raw.best_version_full === true),
      search_imdbid: !!(raw.search_imdbid === true || raw.search_imdbid === 1 || raw.search_imdbid === '1'),
      search_interval: raw.search_interval ? String(raw.search_interval) : '', keyword: raw.keyword || '',
      save_path: raw.save_path || '', downloader: raw.downloader || '', episode_group: raw.episode_group || '',
      include: raw.include || '', exclude: raw.exclude || '', custom_words: raw.custom_words || '',
      media_category: raw.media_category || ''
    });
    const selectedSiteIds = (raw.sites || []).map((x) => Number(x)).filter((x) => !isNaN(x));
    const selectedGroups = (raw.filter_groups || []).map((x) => String(x));
    this.raw = raw;
    const dl = downloadersFind(this.data.downloaders, form.downloader);
    this.setData({
      loading: false, form, selectedSiteIds, selectedGroups, dlText: dl,
      qText: pickOption(QUALITY_OPTS, form.quality).title, rText: pickOption(RES_OPTS, form.resolution).title, eText: pickOption(EFFECT_OPTS, form.effect).title
    });
    this.markSelections();
  },
  loadDefaultConfig(type) {
    const key = normType(type) === '电影' ? 'DefaultMovieSubscribeConfig' : 'DefaultTvSubscribeConfig';
    this.setData({ loading: true, error: '' });
    return api.get('/api/v1/system/setting/' + key).then((d) => {
      const raw = (d && d.value && typeof d.value === 'object') ? d.value : {};
      this.raw = raw;
      const form = Object.assign({}, this.data.form, {
        type: normType(type), name: normType(type), quality: raw.quality || '', resolution: raw.resolution || '', effect: raw.effect || '',
        best_version: !!(raw.best_version === true || raw.best_version === 1), best_version_full: !!(raw.best_version_full === true || raw.best_version_full === 1 || raw.best_version_full === 1),
        search_imdbid: !!(raw.search_imdbid === true || raw.search_imdbid === 1), search_interval: raw.search_interval ? String(raw.search_interval) : '',
        save_path: raw.save_path || '', downloader: raw.downloader || '', include: raw.include || '', exclude: raw.exclude || ''
      });
      this.setData({
        loading: false, form, defaultType: normType(type),
        selectedSiteIds: (raw.sites || []).map((x) => Number(x)).filter((x) => !isNaN(x)),
        selectedGroups: (raw.filter_groups || []).map((x) => String(x)),
        qText: pickOption(QUALITY_OPTS, form.quality).title, rText: pickOption(RES_OPTS, form.resolution).title,
        eText: pickOption(EFFECT_OPTS, form.effect).title, dlText: downloadersFind(this.data.downloaders, form.downloader)
      });
      this.markSelections();
    }).catch((err) => this.setData({ loading: false, error: (err && err.message) || '读取默认规则失败' }));
  },
  onInput(e) {
    const key = e.currentTarget.dataset.key;
    const form = Object.assign({}, this.data.form); form[key] = e.detail.value; this.setData({ form });
  },
  onSwitch(e) {
    const key = e.currentTarget.dataset.key;
    const form = Object.assign({}, this.data.form); form[key] = !!e.detail.value; this.setData({ form });
    if (key === 'best_version' && !form[key]) { form.best_version_full = false; this.setData({ form }); }
  },
  onType(e) {
    const type = e.currentTarget.dataset.type;
    if (type === this.data.form.type) return;
    const form = Object.assign({}, this.data.form, { type });
    this.setData({ form });
    if (this.data.mode === 'default') this.loadDefaultConfig(type);
  },
  onPicker(e) {
    const key = e.currentTarget.dataset.key; const idx = Number(e.detail.value) || 0;
    const form = Object.assign({}, this.data.form);
    let textKey = '';
    if (key === 'quality') { form.quality = QUALITY_OPTS[idx].value; textKey = 'qText'; }
    else if (key === 'resolution') { form.resolution = RES_OPTS[idx].value; textKey = 'rText'; }
    else if (key === 'effect') { form.effect = EFFECT_OPTS[idx].value; textKey = 'eText'; }
    else if (key === 'downloader') { form.downloader = (idx === 0 ? '' : this.data.downloaders[idx].name); textKey = 'dlText'; }
    const patch = { form }; if (textKey) patch[textKey] = (this.data.downloaders[idx] && idx > 0 && key === 'downloader') ? this.data.downloaders[idx].name : pickOption(key === 'quality' ? QUALITY_OPTS : key === 'resolution' ? RES_OPTS : EFFECT_OPTS, form[key]).title;
    this.setData(patch);
  },
  toggleSite(e) {
    const id = Number(e.currentTarget.dataset.id);
    const arr = this.data.selectedSiteIds.slice(); const at = arr.indexOf(id);
    if (at >= 0) arr.splice(at, 1); else arr.push(id);
    this.setData({ selectedSiteIds: arr });
    this.markSelections();
  },
  toggleGroup(e) {
    const name = e.currentTarget.dataset.name;
    const arr = this.data.selectedGroups.slice(); const at = arr.indexOf(name);
    if (at >= 0) arr.splice(at, 1); else arr.push(name);
    this.setData({ selectedGroups: arr });
    this.markSelections();
  },
  markSelections() {
    const siteSet = {}; this.data.selectedSiteIds.forEach((id) => { siteSet[Number(id)] = true; });
    const groupSet = {}; this.data.selectedGroups.forEach((g) => { groupSet[String(g)] = true; });
    this.setData({
      sites: this.data.sites.map((s) => Object.assign({}, s, { selected: !!siteSet[Number(s.id)] })),
      filterGroups: this.data.filterGroups.map((g) => Object.assign({}, g, { selected: !!groupSet[String(g.name)] }))
    });
  },
  save() {
    if (this.data.saving) return;
    const f = this.data.form;
    if (this.data.mode !== 'default' && !String(f.name || '').trim()) { mp.toast('请填写订阅名称'); return; }
    const isTv = f.type === '电视剧';
    const payload = {
      quality: f.quality || '', resolution: f.resolution || '', effect: f.effect || '',
      best_version: f.best_version ? 1 : 0, best_version_full: (f.best_version && f.best_version_full) ? 1 : 0,
      search_imdbid: f.search_imdbid ? 1 : 0,
      search_interval: String(f.search_interval || '').trim() ? Number(f.search_interval) : null,
      sites: this.data.selectedSiteIds.map((x) => Number(x)), filter_groups: this.data.selectedGroups.slice(),
      keyword: String(f.keyword || ''), save_path: String(f.save_path || ''), downloader: String(f.downloader || ''),
      episode_group: String(f.episode_group || ''), include: String(f.include || ''), exclude: String(f.exclude || ''),
      custom_words: String(f.custom_words || ''), media_category: String(f.media_category || '')
    };
    if (this.data.mode === 'default') {
      const key = f.type === '电影' ? 'DefaultMovieSubscribeConfig' : 'DefaultTvSubscribeConfig';
      const body = Object.assign({}, this.raw || {}, payload);
      body.type = f.type;
      if (this.raw && this.raw.show_edit_dialog !== undefined) body.show_edit_dialog = this.raw.show_edit_dialog;
      this.setData({ saving: true });
      api.post('/api/v1/system/setting/' + key, body).then(() => { this.setData({ saving: false }); mp.toast('默认规则已保存'); wx.navigateBack({ delta: 1 }); })
        .catch((err) => { this.setData({ saving: false }); mp.toast((err && err.message) || '保存失败'); });
      return;
    }
    const base = Object.assign({}, this.raw || {});
    ['tmdbid', 'poster', 'backdrop', 'vote', 'description', 'lack_episode', 'completed_episode', 'completed_tracks', 'note', 'state', 'last_update', 'username', 'current_priority', 'episode_priority', 'date', 'execution_status', 'last_search'].forEach((k) => delete base[k]);
    base.name = String(f.name || '').trim(); base.year = String(f.year || '').trim(); base.type = f.type;
    base.total_episode = Number(f.total_episode) || 0; base.start_episode = Number(f.start_episode) || 0;
    if (isTv) base.season = Number(f.season) || 1; else delete base.season;
    Object.keys(payload).forEach((k) => { base[k] = payload[k]; });
    const isEdit = this.data.mode === 'edit' && this.data.id > 0;
    if (isEdit) base.id = this.data.id;
    this.setData({ saving: true });
    const req = isEdit ? api.put('/api/v1/subscribe/', base) : api.post('/api/v1/subscribe/', base);
    req.then(() => { this.setData({ saving: false }); mp.toast(isEdit ? '订阅已保存' : '订阅已创建'); wx.navigateBack({ delta: 1 }); })
      .catch((err) => { this.setData({ saving: false }); mp.toast((err && err.message) || '保存失败'); });
  }
});

function downloadersFind(list, name) {
  if (!name) return '默认下载器';
  const hit = (list || []).filter((d) => d.name === name)[0];
  return hit ? hit.name : name;
}
