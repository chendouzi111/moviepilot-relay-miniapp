const mp = require('../../utils/mp');

const MODULES = [
  { id: 'overview', title: '媒体概览', desc: '本月新增电影、剧集、集数统计' },
  { id: 'storage', title: '存储空间', desc: '总容量、已用空间与空闲空间' },
  { id: 'downloader', title: '下载器监控', desc: '实时下载/上传速度与累计流量' },
  { id: 'system', title: '系统资源', desc: 'CPU、内存、网络与整理趋势' },
  { id: 'plugins', title: '插件仪表盘', desc: '已安装插件的仪表盘卡片' },
  { id: 'shortcuts', title: '快捷入口', desc: '下载、整理、站点、插件等常用入口' }
];

function loadPrefs() {
  try {
    const p = JSON.parse(wx.getStorageSync('mp_mine_modules') || '{}');
    return { order: Array.isArray(p.order) ? p.order : [], hidden: p.hidden || {} };
  } catch (e) { return { order: [], hidden: {} }; }
}

Page({
  data: { night: true, theme: 'night', mpStyle: '', items: [] },
  onLoad() { mp.applyPage(this); this.refresh(); },
  onShow() { mp.applyPage(this); this.refresh(); },
  refresh() {
    const prefs = loadPrefs(); const map = {}; MODULES.forEach((m) => { map[m.id] = m; });
    const ordered = [];
    prefs.order.forEach((id) => { if (map[id] && ordered.indexOf(map[id]) < 0) ordered.push(map[id]); });
    MODULES.forEach((m) => { if (ordered.indexOf(m) < 0) ordered.push(m); });
    const items = ordered.map((m, i) => ({ id: m.id, title: m.title, desc: m.desc, visible: !prefs.hidden[m.id], first: i === 0, last: i === ordered.length - 1 }));
    this.setData({ items });
  },
  back() { wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/mine/mine' }) }); },
  noop() {},
  toggle(e) {
    const id = e.currentTarget.dataset.id;
    const prefs = loadPrefs(); const items = this.data.items.slice();
    const cur = items.find((x) => x.id === id);
    if (!cur) return;
    if (cur.visible) prefs.hidden[id] = true; else delete prefs.hidden[id];
    // 保留当前顺序，防止只调整显示状态时顺序被默认顺序覆盖
    prefs.order = items.map((x) => x.id);
    wx.setStorageSync('mp_mine_modules', prefs);
    this.refresh();
  },
  move(e) {
    const id = e.currentTarget.dataset.id; const dir = Number(e.currentTarget.dataset.dir);
    const items = this.data.items.slice(); const at = items.findIndex((x) => x.id === id); const to = at + dir;
    if (at < 0 || to < 0 || to >= items.length) return;
    const tmp = items[at]; items[at] = items[to]; items[to] = tmp;
    const prefs = loadPrefs(); prefs.order = items.map((x) => x.id);
    wx.setStorageSync('mp_mine_modules', prefs);
    this.refresh();
  },
  reset() {
    wx.showModal({
      title: '恢复默认排序', content: '将恢复默认模块顺序，并显示全部模块。', confirmText: '恢复', cancelText: '取消',
      success: (res) => {
        if (!res.confirm) return;
        wx.removeStorageSync('mp_mine_modules');
        this.refresh();
      }
    });
  }
});
