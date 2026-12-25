const api = require('../../utils/api');
const mp = require('../../utils/mp');

const CHANNELS = [
  { key: 'nickname', label: '昵称' }, { key: 'wechat_userid', label: '企业微信' }, { key: 'wechatclawbot_userid', label: '微信 ClawBot' },
  { key: 'telegram_userid', label: 'Telegram' }, { key: 'slack_userid', label: 'Slack' }, { key: 'discord_userid', label: 'Discord' },
  { key: 'vocechat_userid', label: 'VoceChat' }, { key: 'synologychat_userid', label: 'Synology Chat' }, { key: 'douban_userid', label: '豆瓣用户' }
];
const FEATURES = [
  { key: 'discovery.recommend', label: '推荐' }, { key: 'discovery.explore', label: '探索' }, { key: 'search.resource', label: '资源搜索' },
  { key: 'subscribe.movie', label: '电影订阅' }, { key: 'subscribe.tv', label: '电视剧订阅' }, { key: 'subscribe.music', label: '音乐订阅' },
  { key: 'subscribe.calendar', label: '订阅日历' }, { key: 'subscribe.share', label: '订阅分享' }, { key: 'manage.workflow', label: '工作流' },
  { key: 'manage.downloading', label: '正在下载' }, { key: 'manage.history', label: '历史记录' }, { key: 'manage.filemanager', label: '文件管理' }, { key: 'manage.site', label: '站点管理' }
];

Page({
  data: {
    night: true, theme: 'night', mpStyle: '', saving: false, editing: false, routeId: 0,
    form: { name: '', email: '', password: '', is_active: true, is_superuser: false },
    channels: CHANNELS.map((c) => ({ key: c.key, label: c.label, value: '' })),
    perms: { agent: false, discovery: true, search: true, subscribe: true, manage: false },
    features: FEATURES.map((f) => ({ key: f.key, label: f.label, value: true }))
  },
  onLoad() {
    mp.applyPage(this);
    const app = getApp(); const draft = (app && app.globalData && app.globalData.userEditDraft) || null;
    if (app && app.globalData) app.globalData.userEditDraft = null;
    if (!draft || !draft.raw) return;
    const raw = draft.raw || {}; const p = raw.permissions || {}; const feats = p.features || {}; const settings = raw.settings || {};
    const form = { name: raw.name || '', email: raw.email || '', password: '', is_active: raw.is_active !== false, is_superuser: !!raw.is_superuser };
    const channels = CHANNELS.map((c) => ({ key: c.key, label: c.label, value: settings[c.key] !== undefined && settings[c.key] !== null ? String(settings[c.key]) : '' }));
    const perms = { agent: p.agent !== false && p.agent !== undefined ? !!p.agent : false, discovery: p.discovery !== undefined ? !!p.discovery : true, search: p.search !== undefined ? !!p.search : true, subscribe: p.subscribe !== undefined ? !!p.subscribe : true, manage: !!p.manage };
    const features = FEATURES.map((f) => ({ key: f.key, label: f.label, value: feats[f.key] !== undefined ? !!feats[f.key] : true }));
    this.original = { raw, settings, permissions: p };
    this.setData({ editing: true, routeId: raw.id || draft.id || 0, form, channels, perms, features });
  },
  onShow() { mp.applyPage(this); },
  back() { wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/more/more' }) }); },
  onInput(e) { const key = e.currentTarget.dataset.key; const form = Object.assign({}, this.data.form); form[key] = e.detail.value; this.setData({ form }); },
  onSwitch(e) { const key = e.currentTarget.dataset.key; const form = Object.assign({}, this.data.form); form[key] = !!e.detail.value; this.setData({ form }); },
  onChannel(e) { const idx = Number(e.currentTarget.dataset.idx); const channels = this.data.channels.map((c, i) => i === idx ? Object.assign({}, c, { value: e.detail.value }) : c); this.setData({ channels }); },
  onPerm(e) { const key = e.currentTarget.dataset.key; const perms = Object.assign({}, this.data.perms); perms[key] = !!e.detail.value; this.setData({ perms }); },
  onFeature(e) { const idx = Number(e.currentTarget.dataset.idx); const features = this.data.features.map((f, i) => i === idx ? Object.assign({}, f, { value: !!e.detail.value }) : f); this.setData({ features }); },
  save() {
    if (this.data.saving) return;
    const f = this.data.form;
    if (!String(f.name || '').trim()) { mp.toast('请填写用户名'); return; }
    if (!this.data.editing && !String(f.password || '').trim()) { mp.toast('请填写初始密码'); return; }
    const orig = this.original || {};
    const raw = orig.raw || {};
    const result = {}; ['id', 'avatar', 'is_otp', 'settings', 'permissions'].forEach((k) => { if (raw[k] !== undefined) result[k] = raw[k]; });
    result.name = String(f.name).trim(); result.email = String(f.email || '').trim() ? String(f.email).trim() : null;
    result.is_active = !!f.is_active; result.is_superuser = !!f.is_superuser;
    if (String(f.password || '').trim()) result.password = String(f.password);
    const settings = Object.assign({}, orig.settings || {});
    this.data.channels.forEach((c) => {
      const v = String(c.value || '').trim();
      if (c.key !== 'nickname' && v === '' && (settings[c.key] === undefined || settings[c.key] === null)) return;
      settings[c.key] = v === '' && c.key !== 'nickname' ? null : v;
    });
    result.settings = settings;
    if (!f.is_superuser) {
      const p = Object.assign({}, orig.permissions || {});
      const feats = Object.assign({}, p.features || {});
      p.agent = !!this.data.perms.agent; p.discovery = !!this.data.perms.discovery; p.search = !!this.data.perms.search; p.subscribe = !!this.data.perms.subscribe; p.manage = !!this.data.perms.manage;
      this.data.features.forEach((x) => { feats[x.key] = !!x.value; });
      p.features = feats; result.permissions = p;
    }
    this.setData({ saving: true });
    const req = this.data.editing ? api.put('/api/v1/user/', result) : api.post('/api/v1/user/', result);
    req.then(() => { this.setData({ saving: false }); mp.toast(this.data.editing ? '用户已更新' : '用户已创建'); wx.navigateBack({ delta: 1 }); })
      .catch((err) => { this.setData({ saving: false }); mp.toast((err && err.message) || '保存失败'); });
  }
});
