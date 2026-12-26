const api = require('../../utils/api');
const auth = require('../../utils/auth');
const config = require('../../utils/config');
const relay = require('../../utils/relay');
const fmt = require('../../utils/format');
const mp = require('../../utils/mp');
const render = require('../../utils/plugin-render');

const MODULES = [
  { id: 'overview', title: '媒体概览' }, { id: 'storage', title: '存储空间' }, { id: 'downloader', title: '下载器监控' },
  { id: 'system', title: '系统资源' }, { id: 'plugins', title: '插件仪表盘' }, { id: 'shortcuts', title: '快捷入口' }
];
Page({
  data: {
    night: true, theme: 'night', mpStyle: '', loading: true, user: {}, siteName: '',
    passwordOpen: false, pwCurrent: '', pwNew: '', pwConfirm: '', pwMsg: '', pwSaving: false,
    stats: [
      { key: 'movie_count', label: '电影', value: 0, icon: '🎬' }, { key: 'tv_count', label: '剧集', value: 0, icon: '📺' },
      { key: 'episode_count', label: '集数', value: 0, icon: '🎞️' }, { key: 'music_count', label: '音乐', value: 0, icon: '🎵' }
    ],
    month: { movie: 0, tv: 0, episode: 0 },
    storage: { total: '—', used: '—', free: '—', percent: 0 },
    downloader: { dl: '0 B/s', up: '0 B/s', free: '—', downloaded: '—', uploaded: '—' },
    system: { cpu: 0, memUsage: 0, memUsed: '—', memTotal: '—', netDown: 0, netUp: 0, transfer: [] },
    pluginWidgets: [], modules: [], visibleModules: [], moduleSheet: { show: false, items: [] },
    shortcuts: [
      { title: '下载管理', desc: '队列与进度', icon: '↓', color: '#3DC78F', url: '/pkg_manage/downloads/downloads' },
      { title: '整理历史', desc: '入库记录', icon: '◷', color: '#6C8DFF', url: '/pkg_manage/history/history' },
      { title: '站点管理', desc: '站点与连通性', icon: '◎', color: '#47C7E8', url: '/pkg_manage/sites/sites' },
      { title: '插件中心', desc: '安装与配置', icon: '🧩', color: '#47C7E8', url: '/pkg_system/plugins/plugins' },
      { title: '系统设置', desc: '外观与服务', icon: '⚙', color: '#FFB44C', url: '/pkg_system/settings/settings' },
      { title: '消息中心', desc: '订阅与入库通知', icon: '✉', color: '#EB6B9E', url: '/pkg_system/messages/messages' }
    ]
  },
  onLoad() { mp.applyPage(this); this.applyModules(false); this.load(); },
  onShow() {
    mp.applyPage(this);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 2 });
    this.load();
  },
  onPullDownRefresh() { this.load().then(() => wx.stopPullDownRefresh()); },
  loadPrefs() { try { const p = JSON.parse(wx.getStorageSync('mp_mine_modules') || '{}'); return { order: Array.isArray(p.order) ? p.order : [], hidden: p.hidden || {} }; } catch (e) { return { order: [], hidden: {} }; } },
  applyModules(openSheet) {
    const prefs = this.loadPrefs(); const map = {}; MODULES.forEach((m) => { map[m.id] = m; });
    const ordered = []; prefs.order.forEach((id) => { if (map[id] && ordered.indexOf(map[id]) < 0) ordered.push(map[id]); }); MODULES.forEach((m) => { if (ordered.indexOf(m) < 0) ordered.push(m); });
    const visibleModules = ordered.filter((m) => !prefs.hidden[m.id]);
    const patch = { visibleModules };
    if (openSheet !== false) patch.moduleSheet = { show: true, items: ordered.map((m) => ({ id: m.id, title: m.title, visible: !prefs.hidden[m.id] })) };
    this.setData(patch);
  },
  openModules() {
    if (this.data.moduleSheet.show) { this.setData({ 'moduleSheet.show': false }); return; }
    const prefs = this.loadPrefs(); const map = {}; MODULES.forEach((m) => { map[m.id] = m; });
    const ordered = []; prefs.order.forEach((id) => { if (map[id] && ordered.indexOf(map[id]) < 0) ordered.push(map[id]); }); MODULES.forEach((m) => { if (ordered.indexOf(m) < 0) ordered.push(m); });
    this.setData({ moduleSheet: { show: true, items: ordered.map((m) => ({ id: m.id, title: m.title, visible: !prefs.hidden[m.id] })) } });
  },
  closeModules() { this.setData({ 'moduleSheet.show': false }); },
  noop() {},
  toggleModule(e) {
    const id = e.currentTarget.dataset.id; const prefs = this.loadPrefs();
    const items = this.data.moduleSheet.items.map((x) => x.id === id ? Object.assign({}, x, { visible: !x.visible }) : x);
    items.forEach((x) => { if (x.visible) delete prefs.hidden[x.id]; else prefs.hidden[x.id] = true; });
    prefs.order = items.map((x) => x.id); wx.setStorageSync('mp_mine_modules', prefs);
    this.applyModules(true);
  },
  moveModule(e) {
    const id = e.currentTarget.dataset.id; const dir = Number(e.currentTarget.dataset.dir);
    const items = this.data.moduleSheet.items.slice(); const at = items.findIndex((x) => x.id === id); const to = at + dir;
    if (at < 0 || to < 0 || to >= items.length) return;
    const tmp = items[at]; items[at] = items[to]; items[to] = tmp;
    const prefs = this.loadPrefs(); prefs.order = items.map((x) => x.id); wx.setStorageSync('mp_mine_modules', prefs);
    this.applyModules(true);
  },
  load() {
    this.setData({ loading: true });
    const user = auth.getUser() || {};
    const site = relay.currentSite && relay.currentSite();
    this.setData({ user: Object.assign({}, user, { initial: (user.user_name || 'M').slice(0, 1), avatar: fmt.absImage(user.avatar || '') }), siteName: site ? (site.name || site.site_id) : '' });
    const safe = (p, d) => p.catch(() => d);
    return Promise.all([
      safe(api.get('/api/v1/user/current'), null), safe(api.get('/api/v1/dashboard/statistic'), {}),
      safe(api.get('/api/v1/dashboard/storage'), {}), safe(api.get('/api/v1/dashboard/downloader'), {}),
      safe(api.get('/api/v1/dashboard/cpu'), 0), safe(api.get('/api/v1/dashboard/memory'), {}),
      safe(api.get('/api/v1/dashboard/network'), []), safe(api.get('/api/v1/dashboard/transfer'), []),
      safe(api.get('/api/v1/plugin/dashboard/meta'), [])
    ]).then((res) => {
      const u = res[0] || user; const d = res[1] || {};
      const stats = this.data.stats.map((s) => Object.assign({}, s, { value: Number(d[s.key] || 0) }));
      const st = res[2] || {}; const total = Number(st.total_storage || 0); const used = Number(st.used_storage || 0);
      const dl = res[3] || {};
      const mem = res[5] || {}; const net = Array.isArray(res[6]) ? res[6] : [];
      const transfer = Array.isArray(res[7]) ? res[7] : [];
      const patch = {
        loading: false,
        user: Object.assign({}, this.data.user, { user_name: u.name || u.user_name || this.data.user.user_name || 'MoviePilot 用户', super_user: !!u.is_superuser || !!u.super_user, initial: String(u.name || u.user_name || this.data.user.user_name || 'M').slice(0, 1) }),
        stats, month: { movie: d.movie_count_month || 0, tv: d.tv_count_month || 0, episode: d.episode_count_month || 0 },
        storage: { total: fmt.formatSize(total), used: fmt.formatSize(used), free: fmt.formatSize(Math.max(0, total - used)), percent: total ? Math.round(used * 100 / total) : 0 },
        downloader: { dl: formatSpeed(dl.download_speed), up: formatSpeed(dl.upload_speed), free: fmt.formatSize(dl.free_space || 0), downloaded: fmt.formatSize(dl.download_size || 0), uploaded: fmt.formatSize(dl.upload_size || 0) },
        system: { cpu: Math.round(Number(res[4] || 0)), memUsage: Math.round(Number(mem.usage || 0)), memUsed: fmt.formatSize(mem.used || 0), memTotal: fmt.formatSize(mem.total || 0), netDown: Number(net[0] || 0), netUp: Number(net[1] || 0), transfer: transfer.slice(-7) }
      };
      this.setData(patch);
      this.loadPluginWidgets(res[8] || []);
    });
  },
  loadPluginWidgets(metaList) {
    const list = (Array.isArray(metaList) ? metaList : []).slice(0, 4);
    if (!list.length) { this.setData({ pluginWidgets: [] }); return; }
    Promise.all(list.map((m) => api.get('/api/v1/plugin/dashboard/' + encodeURIComponent(m.id) + '/' + encodeURIComponent(m.key || '')).then((d) => {
      const blocks = render.flattenPage((d && (d.elements || d.data || d.content)) || []).filter((b) => b.type === 'text' || b.type === 'card' || b.type === 'alert').slice(0, 4);
      return { key: 'pw:' + m.id, id: m.id, name: m.name || m.id, blocks };
    }).catch(() => null))).then((arr) => {
      this.setData({ pluginWidgets: arr.filter((x) => x && x.blocks.length) });
    });
  },
  go(e) { const url = e.currentTarget.dataset.url; if (url) wx.navigateTo({ url }); },
  openAgent() { wx.navigateTo({ url: '/pages/agent/agent?mode=agent' }); },
  openSettings() { wx.navigateTo({ url: '/pkg_system/settings/settings' }); },
  switchAccount() {
    wx.showModal({ title: '切换账号', content: '将退出当前 MoviePilot 账号并回到登录页，NAS 绑定会保留。', success: (res) => {
      if (!res.confirm) return;
      if (relay.isRelayMode()) relay.clearActiveMpAuth(); else auth.clearAuth();
      wx.reLaunch({ url: '/pages/login/login' });
    } });
  },
  openPassword() { this.setData({ passwordOpen: true, pwCurrent: '', pwNew: '', pwConfirm: '', pwMsg: '', accountMenuOpen: false }); },
  closePassword() { this.setData({ passwordOpen: false, pwCurrent: '', pwNew: '', pwConfirm: '', pwMsg: '', pwSaving: false }); },
  noop() {},
  onPwCurrentInput(e) { this.setData({ pwCurrent: e.detail.value, pwMsg: '' }); },
  onPwNewInput(e) { this.setData({ pwNew: e.detail.value, pwMsg: '' }); },
  onPwConfirmInput(e) { this.setData({ pwConfirm: e.detail.value, pwMsg: '' }); },
  submitPassword() {
    if (this.data.pwSaving) return;
    const current = String(this.data.pwCurrent || ''); const next = String(this.data.pwNew || ''); const confirm = String(this.data.pwConfirm || '');
    if (!current) { this.setData({ pwMsg: '请输入当前密码' }); return; }
    if (!next) { this.setData({ pwMsg: '请输入新密码' }); return; }
    if (next !== confirm) { this.setData({ pwMsg: '两次输入的新密码不一致' }); return; }
    const username = String((this.data.user || {}).user_name || '');
    const body = 'username=' + encodeURIComponent(username) + '&password=' + encodeURIComponent(current);
    this.setData({ pwSaving: true, pwMsg: '' });
    const verify = () => new Promise((resolve, reject) => {
      if (relay.isRelayMode()) {
        relay.request({ url: '/api/v1/login/access-token', method: 'POST', header: { 'Content-Type': 'application/x-www-form-urlencoded' }, data: body, timeout: 30000 })
          .then((res) => { const rb = (res && res.body) || {}; if (res && res.statusCode === 200 && rb.access_token) resolve(); else reject(new Error(rb.detail || rb.message || '当前密码不正确')); })
          .catch((err) => reject(new Error((err && err.message) || '网络错误')));
        return;
      }
      wx.request({
        url: config.baseUrl + '/api/v1/login/access-token', method: 'POST', header: { 'Content-Type': 'application/x-www-form-urlencoded' }, data: body, timeout: 30000,
        success: (res) => { if (res.statusCode === 200 && res.data && res.data.access_token) resolve(); else reject(new Error('当前密码不正确')); },
        fail: (err) => reject(new Error((err && err.errMsg) || '网络错误'))
      });
    });
    verify().then(() => api.put('/api/v1/user/current', { password: next }, { timeout: 30000 })).then(() => {
      this.setData({ pwSaving: false, passwordOpen: false, pwCurrent: '', pwNew: '', pwConfirm: '', pwMsg: '' });
      wx.showToast({ title: '密码已修改', icon: 'success' });
    }).catch((err) => { this.setData({ pwSaving: false, pwMsg: (err && err.message) || '修改密码失败' }); });
  },
  logout() {
    wx.showModal({ title: '退出登录', content: '确定退出当前 MoviePilot 账号吗？退出后将回到 NAS 配对页。', confirmColor: '#EB6B9E', success: (res) => {
      if (!res.confirm) return;
      if (relay.isRelayMode()) relay.clearActiveMpAuth(); else auth.clearAuth();
      try { wx.removeStorageSync('mp_login_remember'); } catch (e) { /* ignore */ }
      wx.reLaunch({ url: '/pages/relay/relay' });
    } });
  }
});
function formatSpeed(v) {
  const n = Number(v || 0); if (!n) return '0 B/s';
  if (n > 1024 * 1024) return (n / 1024 / 1024).toFixed(2) + ' MB/s';
  if (n > 1024) return (n / 1024).toFixed(1) + ' KB/s';
  return n.toFixed(0) + ' B/s';
}
