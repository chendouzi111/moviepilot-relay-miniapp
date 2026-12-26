// 新版 UI 公共主题与交互辅助（对齐 MoviePilot-App 设计 token）
const themeUtil = require('./theme');

const DARK_STOPS = ['#30334A', '#4A3B57', '#57384A', '#242E40'];
const LIGHT_STOPS = ['#F0EDFC', '#F5EBF7', '#FAEDF2', '#EBF0FC'];

function rgba(hex, a) {
  const h = String(hex || '#9E7AF5').replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const n = parseInt(full, 16);
  if (!isFinite(n)) return 'rgba(158,122,245,' + a + ')';
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}

function buildMpStyle(night, accent) {
  const stops = night ? DARK_STOPS : LIGHT_STOPS;
  return [
    '--mp-accent:' + accent,
    '--mp-accent-soft:' + rgba(accent, night ? 0.18 : 0.12),
    '--mp-accent-line:' + rgba(accent, night ? 0.46 : 0.36),
    '--mp-bg-0:' + stops[0],
    '--mp-bg-1:' + stops[1],
    '--mp-bg-2:' + stops[2],
    '--mp-bg-3:' + stops[3],
    '--mp-text:' + (night ? '#F7F5FF' : '#1C1A24'),
    '--mp-text-2:' + (night ? 'rgba(240,238,250,.70)' : 'rgba(28,26,36,.68)'),
    '--mp-text-3:' + (night ? 'rgba(240,238,250,.46)' : 'rgba(28,26,36,.46)'),
    '--mp-card:' + (night ? 'rgba(255,255,255,.075)' : 'rgba(255,255,255,.72)'),
    '--mp-card-2:' + (night ? 'rgba(255,255,255,.11)' : 'rgba(255,255,255,.86)'),
    '--mp-line:' + (night ? 'rgba(255,255,255,.12)' : 'rgba(28,26,36,.10)'),
    '--mp-panel:' + (night ? 'rgba(18,20,29,.72)' : 'rgba(255,255,255,.76)'),
    '--mp-sheet-bg:' + (night ? '#1B1D28' : '#FFFFFF'),
    '--mp-nav:' + (night ? 'rgba(24,26,38,.72)' : 'rgba(255,255,255,.72)'),
    '--mp-shadow:' + (night ? '0 12rpx 40rpx rgba(0,0,0,.28)' : '0 8rpx 28rpx rgba(30,24,60,.10)'),
    '--mp-hero-fade:' + (night ? '#151724' : '#F0EDFC')
  ].join(';');
}

function statusBarHeight() {
  try {
    const info = (typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync()) || {};
    return Number(info.statusBarHeight) || 0;
  } catch (e) { return 0; }
}

function customNavInset() {
  const status = statusBarHeight();
  let bottom = 0;
  try {
    const rect = (typeof wx.getMenuButtonBoundingClientRect === 'function') ? wx.getMenuButtonBoundingClientRect() : null;
    if (rect && rect.bottom) bottom = Number(rect.bottom) || 0;
  } catch (e) { bottom = 0; }
  // 自定义导航：右侧胶囊按钮下方再留一点空隙，避免与“退出小程序”圆圈重叠
  return Math.max(status + 44, bottom + 10);
}

function applyPage(page, options) {
  const opts = options || {};
  const cfg = page.themeCfg || themeUtil.load();
  let mode = cfg.mode;
  if (mode === 'auto') {
    try {
      const info = (typeof wx.getAppBaseInfo === 'function' ? wx.getAppBaseInfo() : wx.getSystemInfoSync()) || {};
      mode = info.theme === 'dark' ? 'dark' : 'light';
    } catch (e) { mode = 'dark'; }
  }
  const night = mode === 'dark';
  const accent = cfg.primary || '#9E7AF5';
  const sb = opts.nativeNav ? 0 : customNavInset();
  const mpStyle = buildMpStyle(night, accent) + ';--mp-status-bar:' + sb + 'px';
  page.setData({
    night,
    theme: night ? 'night' : 'light',
    themeStyle: mpStyle,
    mpStyle,
    cfgMode: cfg.mode,
    cfgPrimary: cfg.primary || '#9E7AF5',
    palette: themeUtil.PALETTE
  });
  try {
    if (wx.setNavigationBarColor) wx.setNavigationBarColor({
      frontColor: night ? '#ffffff' : '#000000',
      backgroundColor: night ? '#0D0E11' : '#F0EDFC',
      animation: { duration: 0, timingFunc: 'linear' }
    });
  } catch (e) { /* ignore */ }
  return { night, accent, cfg };
}

function getTheme() {
  const cfg = themeUtil.load();
  let mode = cfg.mode;
  if (mode === 'auto') {
    try {
      const info = (typeof wx.getAppBaseInfo === 'function' ? wx.getAppBaseInfo() : wx.getSystemInfoSync()) || {};
      mode = info.theme === 'dark' ? 'dark' : 'light';
    } catch (e) { mode = 'dark'; }
  }
  const night = mode === 'dark';
  return { night, accent: cfg.primary || '#9E7AF5', cfg, mpStyle: buildMpStyle(night, cfg.primary || '#9E7AF5') };
}

function toast(title, icon) {
  wx.showToast({ title: String(title || ''), icon: icon || 'none', duration: 1800 });
}
function loading(title) { wx.showLoading({ title: title || '加载中…', mask: true }); }
function hideLoading() { try { wx.hideLoading(); } catch (e) { /* ignore */ } }

function openDetail(item) {
  if (!item) return;
  const q = [
    'source=' + encodeURIComponent(item.media_source || item.source || ''),
    'id=' + encodeURIComponent(item.media_id || item.id || ''),
    'type=' + encodeURIComponent(item.type || item.type_name || '电影')
  ].join('&');
  wx.navigateTo({ url: '/pages/detail/detail?' + q });
}
function go(url) { wx.navigateTo({ url }); }
function switchTab(url) { wx.switchTab({ url }); }

module.exports = { applyPage, getTheme, buildMpStyle, toast, loading, hideLoading, openDetail, go, switchTab, rgba };
