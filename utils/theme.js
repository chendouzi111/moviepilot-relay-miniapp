// 全局主题（所有小程序页面共用）：外观模式 + MoviePilot 主题色板
const STORAGE_KEY = 'mp_theme_cfg';

const PALETTE = [
  { name: '紫', value: '#8D51F9' },
  { name: '靛蓝', value: '#3F51B5' },
  { name: '蓝', value: '#1976D2' },
  { name: '青', value: '#00BCD4' },
  { name: '蓝绿', value: '#009688' },
  { name: '绿', value: '#4CAF50' },
  { name: '琥珀', value: '#FFB400' },
  { name: '橙', value: '#FF9800' },
  { name: '珊瑚', value: '#FF4C51' },
  { name: '粉', value: '#E91E63' },
  { name: '天蓝', value: '#16B1FF' },
  { name: '石板灰', value: '#607D8B' }
];

function normalizeHex(input) {
  let s = String(input === undefined || input === null ? '' : input).trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return '';
  return '#' + s.toUpperCase();
}

function hexToRgb(hex) {
  const value = normalizeHex(hex);
  if (!value) return null;
  return {
    r: parseInt(value.slice(1, 3), 16),
    g: parseInt(value.slice(3, 5), 16),
    b: parseInt(value.slice(5, 7), 16)
  };
}

function rgbaOf(hex, alpha) {
  const c = hexToRgb(hex);
  if (!c) return '';
  return 'rgba(' + c.r + ', ' + c.g + ', ' + c.b + ', ' + alpha + ')';
}

function mixHex(hex, target, ratio) {
  const c = hexToRgb(hex);
  if (!c) return hex || '';
  const r = Math.round(c.r + (target[0] - c.r) * ratio);
  const g = Math.round(c.g + (target[1] - c.g) * ratio);
  const b = Math.round(c.b + (target[2] - c.b) * ratio);
  return 'rgb(' + r + ', ' + g + ', ' + b + ')';
}

function buildThemeStyle(cfg, night) {
  const accent = normalizeHex(cfg && cfg.primary) || '#8D51F9';
  return [
    '--accent:' + accent,
    '--accent-soft:' + rgbaOf(accent, night ? 0.22 : 0.14),
    '--accent-strong:' + (night ? mixHex(accent, [255, 255, 255], 0.25) : accent),
    '--bubble-user-bg:' + accent,
    '--bubble-user-text:#FFFFFF',
    '--hint-bg:' + rgbaOf(accent, night ? 0.20 : 0.12),
    '--hint-text:' + (night ? mixHex(accent, [255, 255, 255], 0.5) : mixHex(accent, [0, 0, 0], 0.22)),
    '--send-disabled:' + rgbaOf(accent, night ? 0.35 : 0.42)
  ].join(';');
}

function systemTheme() {
  try {
    const info = (typeof wx.getAppBaseInfo === 'function' ? wx.getAppBaseInfo() : wx.getSystemInfoSync()) || {};
    return info.theme === 'dark' ? 'dark' : 'light';
  } catch (e) {
    return 'light';
  }
}

function normalizeCfg(raw) {
  const cfg = { mode: 'light', primary: '#8D51F9' };
  if (raw && typeof raw === 'object') {
    cfg.mode = (raw.mode === 'dark' || raw.mode === 'auto') ? raw.mode : 'light';
    cfg.primary = normalizeHex(raw.primary) || '#8D51F9';
  }
  return cfg;
}

function load() {
  try {
    const raw = wx.getStorageSync(STORAGE_KEY);
    if (raw && typeof raw === 'object') return normalizeCfg(raw);
    // 兼容旧版：查找任意站点的旧主题配置
    const info = (typeof wx.getStorageInfoSync === 'function' ? wx.getStorageInfoSync() : null) || {};
    const keys = (info.keys || []).filter((k) => String(k).indexOf('mp_theme_cfg_') === 0);
    if (keys.length) {
      const legacy = wx.getStorageSync(keys[0]);
      if (legacy && typeof legacy === 'object') return normalizeCfg(legacy);
    }
    if (wx.getStorageSync('mp_theme') === 'night') return { mode: 'dark', primary: '#8D51F9' };
  } catch (e) { /* ignore */ }
  return { mode: 'light', primary: '#8D51F9' };
}

function save(cfg) {
  const clean = normalizeCfg(cfg);
  try { wx.setStorageSync(STORAGE_KEY, clean); } catch (e) { /* ignore */ }
  return clean;
}

function resolve(cfg) {
  const clean = normalizeCfg(cfg || load());
  let mode = clean.mode;
  if (mode === 'auto') mode = systemTheme();
  const night = mode === 'dark';
  return {
    cfg: clean,
    night,
    theme: night ? 'night' : 'light',
    style: buildThemeStyle(clean, night),
    navFront: night ? '#ffffff' : '#000000',
    navBg: night ? '#0D0E11' : '#D1D1D6'
  };
}

function applyNavBar(resolved) {
  if (typeof wx.setNavigationBarColor !== 'function') return;
  try {
    wx.setNavigationBarColor({ frontColor: resolved.navFront, backgroundColor: resolved.navBg });
  } catch (e) { /* ignore */ }
}

function applyToPage(page) {
  const resolved = resolve(page.themeCfg || load());
  page.themeCfg = resolved.cfg;
  page.setData({
    theme: resolved.theme,
    themeStyle: resolved.style,
    cfgMode: resolved.cfg.mode,
    cfgPrimary: resolved.cfg.primary,
    palette: PALETTE
  });
  applyNavBar(resolved);
  return resolved;
}

function hookSystem(page) {
  if (typeof wx.onThemeChange !== 'function' || typeof getApp !== 'function' || typeof getCurrentPages !== 'function') return;
  const app = getApp();
  if (!app || app.__mpThemeHooked) return;
  app.__mpThemeHooked = true;
  wx.onThemeChange(() => {
    const pages = getCurrentPages();
    const cur = pages[pages.length - 1];
    if (cur && cur.themeCfg && cur.themeCfg.mode === 'auto' && typeof cur.applyTheme === 'function') cur.applyTheme();
  });
}

module.exports = {
  PALETTE,
  STORAGE_KEY,
  normalizeHex,
  buildThemeStyle,
  load,
  save,
  resolve,
  applyNavBar,
  applyToPage,
  hookSystem
};
