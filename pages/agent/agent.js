// 聊天页：管理员/已授权用户走智能体（自动续接最近会话）；普通用户走传统模式（片名搜索 -> 订阅）
const config = require('../../utils/config');
const auth = require('../../utils/auth');
const api = require('../../utils/api');
const relay = require('../../utils/relay');
const themeUtil = require('../../utils/theme');
const mp = require('../../utils/mp');
const Utf8Stream = require('../../utils/utf8').Utf8Stream;
const md = require('../../utils/markdown');

const SSE_SPLIT = /\r?\n\r?\n/;
const LOCAL_SUB_PREFIX = 'local-sub:';
const LOCAL_PAGE_PREFIX = 'local-page:';
const SEARCH_PAGE_SIZE = 6;
// 微信订阅消息模板（新电视剧订阅通知）
const WX_SUBSCRIBE_TEMPLATE = 'gfJIkJSZ2nv4kGZmZPxPXio6rUnDCTDnettczGmQsGs';
// 提醒次数上限；每次点击小程序操作自动 +1，直到上限
const AUTO_PUSH_TARGET = 200;

// MoviePilot 前端的主题色板（与 MP 主题自定义里的预设颜色一致）
const THEME_PALETTE = [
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

// 把用户输入的色值规范成 #RRGGBB，失败返回空字符串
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

// 与目标颜色混合：ratio 越大越接近目标色
function mixHex(hex, target, ratio) {
  const c = hexToRgb(hex);
  if (!c) return hex || '';
  const r = Math.round(c.r + (target[0] - c.r) * ratio);
  const g = Math.round(c.g + (target[1] - c.g) * ratio);
  const b = Math.round(c.b + (target[2] - c.b) * ratio);
  return 'rgb(' + r + ', ' + g + ', ' + b + ')';
}

// 生成主题相关的 CSS 变量（主题色），跟随外观模式；毛玻璃通透明暗由 WXSS 控制
function buildThemeStyle(cfg, night) {
  const accent = normalizeHex(cfg && cfg.primary) || '#8D51F9';
  const parts = [
    '--accent:' + accent,
    '--accent-soft:' + rgbaOf(accent, night ? 0.22 : 0.14),
    '--bubble-user-bg:' + accent,
    '--bubble-user-text:#FFFFFF',
    '--hint-bg:' + rgbaOf(accent, night ? 0.20 : 0.12),
    '--hint-text:' + (night ? mixHex(accent, [255, 255, 255], 0.5) : mixHex(accent, [0, 0, 0], 0.22)),
    '--send-disabled:' + rgbaOf(accent, night ? 0.35 : 0.42)
  ];
  return parts.join(';');
}

// 压缩连续空行（智能体流式输出常带大量换行，避免气泡被撑成一大片空白）
function collapseNewlines(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n');
}

// 截断过长文本并清理连续空白
function trimText(text, max) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (!value) return '';
  return value.length > max ? (value.slice(0, max) + '…') : value;
}

// 把媒体搜索结果条目转换为卡片结构
function buildCard(it, key) {
  const info = {
    name: it.title,
    year: it.year || '',
    type: it.type || '',
    media_source: it.media_source,
    media_id: String(it.media_id),
    season: (it.season === undefined ? null : it.season)
  };
  const vote = Number(it.vote_average);
  return {
    key,
    title: it.title,
    year: it.year || '',
    type: it.type || '',
    media_source: it.media_source,
    media_id: String(it.media_id),
    poster: it.poster_path || '',
    metaText: [it.type || '未知', it.year || '', (vote > 0 ? vote.toFixed(1) + ' 分' : '')].filter(Boolean).join(' · '),
    extraText: '',
    actorsText: '',
    overview: trimText(it.overview || '', 110),
    callback_data: LOCAL_SUB_PREFIX + encodeURIComponent(JSON.stringify(info)),
    subscribed: false
  };
}

// ===== 功能面板（输入栏左侧「功能」按钮）与功能卡片 =====
const FUNC_CARD_META = {
  subs: { icon: '📺', title: '我的订阅' },
  downloads: { icon: '⬇️', title: '我的下载' },
  history: { icon: '📥', title: '入库记录' },
  manageSubs: { icon: '🛠️', title: '订阅管理' },
  manageDownloads: { icon: '🎛️', title: '下载管理' },
  siteStatus: { icon: '🛰️', title: '站点状态' },
  siteSignin: { icon: '✅', title: '站点签到' },
  siteKeep: { icon: '🛡️', title: '保号查询' },
  netCheck: { icon: '🌐', title: '网络状态' },
  plugins: { icon: '🧩', title: '插件管理' },
  mpSettings: { icon: '⚙️', title: 'MP 设置' },
  sysStatus: { icon: '🩺', title: '系统状态' }
};
const FUNC_PAGE_SIZE = 10;
const DL_PAUSED_STATES = ['paused', 'stopped', 'error', 'queued'];
const NO_POSTER_KINDS = ['siteStatus', 'siteSignin', 'siteKeep', 'netCheck', 'plugins', 'mpSettings', 'sysStatus'];
const ADMIN_ONLY_KINDS = ['siteStatus', 'siteSignin', 'siteKeep', 'netCheck', 'plugins', 'mpSettings', 'sysStatus'];

// MoviePilot 系统设置的常用分组（其余复杂/低频设置仍可在 MP 网页端修改）
const MP_SETTING_GROUPS = [
  { group: 'tmdb', title: 'TMDB 与元数据', desc: 'TMDB API Key、访问域名、语言、原图刮削' },
  { group: 'subscriptions', title: '订阅设置', desc: '订阅搜索、RSS 刷新间隔、本地已存在检查' },
  { group: 'downloads', title: '下载设置', desc: '下载字幕、临时文件后缀、种子标签' },
  { group: 'transfer', title: '整理与文件', desc: '默认订阅、文件代理开关与超时' },
  { group: 'network', title: '网络与代理', desc: '代理服务器、DoH 解析设置' },
  { group: 'dependencies', title: 'GitHub 与依赖', desc: 'GitHub Token、加速代理、pip 代理' },
  { group: 'media_metadata', title: '媒体识别', desc: '识别源、动漫类型、4K 背景图' },
  { group: 'system_update', title: '系统更新', desc: 'MP 自动更新、站点资源更新' },
  { group: 'plugins', title: '插件系统', desc: '插件自动更新、本地仓库路径' },
  { group: 'database_backup', title: '数据库备份', desc: '备份计划、保留份数、升级前备份' },
  { group: 'telemetry', title: '统计与分享', desc: '插件安装/订阅/识别分享开关' },
  { group: 'security', title: '安全', desc: 'API 文档、允许主机、图片代理等' }
];

function buildMenuGroups(allowed, isAdmin) {
  const groups = [
    {
      title: '功能',
      items: [
        { key: 'subs', icon: '📺', label: '我的订阅', desc: '查看订阅列表' },
        { key: 'downloads', icon: '⬇️', label: '我的下载', desc: '查看下载进度' },
        { key: 'history', icon: '📥', label: '入库记录', desc: '查看最近入库' }
      ]
    }
  ];
  if (allowed) {
    groups.push({
      title: '管理',
      items: [
        { key: 'manageSubs', icon: '🛠️', label: '订阅管理', desc: '查看 / 删除订阅' },
        { key: 'manageDownloads', icon: '🎛️', label: '下载管理', desc: '暂停 · 继续 · 删除' }
      ]
    });
  }
  if (isAdmin) {
    groups.push({
      title: '站点',
      items: [
        { key: 'siteStatus', icon: '🛰️', label: '站点状态', desc: '等级 · 分享率 · 做种 · 魔力' },
        { key: 'siteSignin', icon: '✅', label: '站点签到', desc: '一键签到并查看结果' },
        { key: 'siteKeep', icon: '🛡️', label: '保号查询', desc: '现场查询保号缺口' },
        { key: 'netCheck', icon: '🌐', label: '网络状态', desc: '测试 NAS 访问 GitHub' }
      ]
    });
    groups.push({
      title: '系统',
      items: [
        { key: 'mpSettings', icon: '⚙️', label: 'MP 设置', desc: '修改 MoviePilot 系统设置' },
        { key: 'plugins', icon: '🧩', label: '插件管理', desc: '启用 · 停用 · 设置 · 重载' },
        { key: 'sysStatus', icon: '🩺', label: '系统状态', desc: '版本 · CPU · 内存 · 存储' }
      ]
    });
  }
  groups.push({
    title: '智能体',
    items: [
      { key: 'agent', icon: '🧠', label: '继续智能体对话', desc: '续接最近会话', disabled: !allowed },
      { key: 'agentNew', icon: '🆕', label: '新开会话', desc: '开始新会话', disabled: !allowed }
    ]
  });
  return groups;
}

function siteStatusRows(sites) {
  return (sites || []).map((s, i) => {
    const name = s.name || s.domain || '站点';
    const has = !!s.has_userdata;
    const ratioNum = Number(s.ratio);
    const ratioText = has && isFinite(ratioNum) ? ratioNum.toFixed(2) : '';
    const seedText = s.seeding === null || s.seeding === undefined ? '' : String(s.seeding);
    const meta = has
      ? [s.user_level || '', '分享率 ' + (ratioText || '0'), '做种 ' + (seedText || '0')].filter(Boolean).join(' · ')
      : (s.domain || '');
    let status = '';
    let sub = '';
    if (!has) {
      status = '暂无用户数据（可先在 MP 面板刷新一次站点数据）';
    } else {
      status = ['上传 ' + funcFormatSize(s.upload), '下载 ' + funcFormatSize(s.download), s.bonus ? '魔力 ' + Math.round(Number(s.bonus)) : ''].filter(Boolean).join(' · ');
      const updated = [s.updated_day, s.updated_time].filter(Boolean).join(' ');
      sub = [updated ? '数据更新：' + updated : '', s.active === false ? '未启用' : ''].filter(Boolean).join(' · ');
    }
    return { key: 'site' + (s.id || i), poster: '', title: name, meta, status, sub, progress: -1, actions: [] };
  });
}

function siteKeepRows(items) {
  return (items || []).map((it, i) => {
    if (it.error) {
      return {
        key: 'keep' + i,
        poster: '',
        title: it.site || '站点',
        meta: '❌ 现场查询失败',
        status: '',
        sub: '',
        lines: [{ t: it.error, warn: true }],
        progress: -1,
        actions: []
      };
    }
    const cur = it.current || {};
    const curLine = '当前：' + [
      it.current_level || '未知等级',
      '分享率 ' + (cur.ratio === null || cur.ratio === undefined ? '—' : Number(cur.ratio).toFixed(2)),
      '做种 ' + (cur.seeding === null || cur.seeding === undefined ? '—' : Math.round(Number(cur.seeding))),
      '上传 ' + (funcFormatSize(cur.upload) || '—'),
      '下载 ' + (funcFormatSize(cur.download) || '—'),
      cur.bonus ? ('魔力 ' + Math.round(Number(cur.bonus))) : ''
    ].filter(Boolean).join(' · ');
    const lines = [{ t: curLine, warn: false }];
    const details = it.details || [];
    if (details.length) {
      details.forEach((d) => {
        const mark = d.status === 'ok' ? '✅' : (d.status === 'gap' ? '❌' : '❓');
        let text = mark + ' ' + d.label + '：要求 ' + d.need + '｜当前 ' + d.have;
        if (d.gap) text += '｜' + d.gap;
        else if (d.status === 'unknown') text += '｜数据不足';
        lines.push({ t: text, warn: d.status === 'gap' });
      });
    } else if (it.retained === true) {
      lines.push({ t: '✅ ' + (it.current_level || it.retained_level || '当前等级') + ' 属于特殊保号等级，直接满足保号', warn: false });
    }
    if (it.stale) lines.push({ t: '⚠️ 站点数据快照超过 7 天未更新，结果可能过时', warn: true });
    if (it.reason) lines.push({ t: '说明：' + it.reason, warn: false });
    if (it.updated) lines.push({ t: '现场查询时间：' + it.updated, warn: false });
    const verdict = it.retained === true ? '✅ 已保号' : (it.retained === false ? '❌ 未保号' : '❔ 无法判断');
    return {
      key: 'keep' + i,
      poster: '',
      title: it.site || '站点',
      meta: verdict + ' · 当前等级 ' + (it.current_level || '未知'),
      status: '保号等级：' + (it.retained_level || '—'),
      sub: '',
      lines,
      progress: -1,
      actions: []
    };
  });
}

function signinRows(items) {
  const map = { success: '✅ 签到成功', already: '✅ 今日已签到', login: '✅ 登录成功', failed: '❌ 签到失败' };
  return (items || []).map((it, i) => ({
    key: 'sg' + i,
    poster: '',
    title: it.site || '站点',
    meta: (it.ran_at || '').indexOf(' ') > 0 ? it.ran_at.slice(5, 16) : (it.ran_at || ''),
    status: map[it.status] || ('状态：' + (it.status || '')),
    sub: it.message || '',
    progress: -1,
    actions: []
  }));
}

function netRows(items) {
  return (items || []).map((it, i) => ({
    key: 'net' + i,
    poster: '',
    title: it.name || it.url || '',
    meta: [it.via ? '走' + it.via : '', it.code ? 'HTTP ' + it.code : '', it.ms !== undefined && it.ms !== null ? it.ms + ' ms' : ''].filter(Boolean).join(' · '),
    status: it.ok ? ('✅ 可访问' + (it.note ? '（' + it.note + '）' : '')) : ('❌ 不可访问' + (it.error ? '：' + it.error : '')),
    sub: it.url || '',
    progress: -1,
    actions: []
  }));
}

function funcStateText(state) {
  switch (String(state || '').toLowerCase()) {
    case 'downloading': return '下载中';
    case 'seeding': return '做种中';
    case 'uploading': return '上传中';
    case 'paused': return '已暂停';
    case 'stopped': return '已暂停';
    case 'queued': return '排队中';
    case 'checking': return '校验中';
    case 'error': return '出错';
    case 'completed': return '已完成';
    default: return state ? String(state) : '';
  }
}

function fmtRuntime(sec) {
  let s = Math.max(0, Math.floor(Number(sec) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const parts = [];
  if (d) parts.push(d + ' 天');
  if (h) parts.push(h + ' 小时');
  if (m) parts.push(m + ' 分');
  return parts.join(' ') || (Math.floor(s % 60) + ' 秒');
}

const MP_SETTING_SCALAR_TYPES = ['str', 'string', 'int', 'integer', 'float', 'number', 'bool', 'boolean'];

function formatSettingValue(value) {
  if (value === null || value === undefined) return '（空）';
  if (typeof value === 'boolean') return value ? '开启' : '关闭';
  if (typeof value === 'object') return trimText(JSON.stringify(value), 60);
  const text = String(value);
  return text ? trimText(text, 80) : '（空）';
}

function mpSettingGroupRows() {
  return MP_SETTING_GROUPS.map((g, i) => ({
    key: 'sg' + i,
    poster: '',
    title: g.title,
    meta: g.group,
    status: '',
    sub: g.desc,
    progress: -1,
    actions: [{ label: '查看', act: 'settingsGroup', arg: g.group }]
  }));
}

function mpSettingRows(items, values) {
  return (items || []).map((it, i) => {
    const key = String(it.setting_key || '');
    const type = String(it.declared_type || '').toLowerCase();
    const scalar = MP_SETTING_SCALAR_TYPES.indexOf(type) >= 0;
    const editable = scalar && it.generic_write_allowed !== false;
    const rec = values ? values[key] : null;
    const ok = !!(rec && rec.ok);
    const raw = ok ? rec.value : undefined;
    let status = '';
    if (it.sensitive) status = '当前：已隐藏（敏感设置）';
    else if (!scalar) status = '复杂结构，请在 MP 网页端查看';
    else if (!values || !ok) status = '当前值读取失败';
    else status = '当前：' + formatSettingValue(raw);
    const lines = [];
    let sub = String(it.description || '').trim();
    if (sub && sub === String(it.label || '').trim()) sub = '';
    if (!scalar) {
      lines.push({ t: '此类设置是对象或列表，小程序里不提供修改，请到 MP 网页端设置里修改', warn: true });
    }
    return {
      key: 'st_' + key + '_' + i,
      poster: '',
      title: String(it.label || key),
      meta: [key, type || 'value'].filter(Boolean).join(' · '),
      status,
      sub: trimText(sub, 100),
      lines,
      progress: -1,
      settingKey: key,
      rawValue: raw,
      settingType: type,
      settingSensitive: !!it.sensitive,
      actions: editable
        ? (type === 'bool' || type === 'boolean'
          ? [{ label: raw === true ? '关闭' : '开启', act: 'settingToggle', arg: key }]
          : [{ label: '修改', act: 'settingEdit', arg: key }])
        : []
    };
  });
}

function normalizeOptionItems(items) {
  if (!Array.isArray(items)) return [];
  const out = [];
  items.forEach((it) => {
    if (it && typeof it === 'object') {
      const value = it.value !== undefined ? it.value : (it.title !== undefined ? it.title : '');
      const label = it.title !== undefined ? it.title : (it.label !== undefined ? it.label : String(value));
      if (String(label) !== '') out.push({ label: String(label), value: value });
    } else if (it !== undefined && it !== null) {
      out.push({ label: String(it), value: it });
    }
  });
  return out;
}

function collectFormNodes(nodes, out) {
  (nodes || []).forEach((node) => {
    if (!node || typeof node !== 'object') return;
    const comp = String(node.component || '');
    const props = node.props || {};
    if (props.model) out.push({ comp: comp, props: props, key: String(props.model) });
    if (Array.isArray(node.content)) collectFormNodes(node.content, out);
  });
}

function buildPluginFields(conf, model, cfg) {
  const nodes = [];
  collectFormNodes(conf || [], nodes);
  const modelObj = (model && typeof model === 'object') ? model : {};
  const cfgObj = (cfg && typeof cfg === 'object') ? cfg : {};
  const getVal = (key) => (modelObj[key] !== undefined ? modelObj[key] : cfgObj[key]);
  const seen = {};
  const fields = [];
  nodes.forEach(({ comp, props, key }) => {
    if (seen[key]) return;
    const raw = getVal(key);
    const label = String(props.label || key);
    const hint = String(props.hint || '').trim();
    const placeholder = String(props.placeholder || '');
    const base = { key: key, label: label, hint: trimText(hint, 140), placeholder: placeholder };
    if (comp === 'VSwitch' || comp === 'VCheckbox' || comp === 'VSwitchInput') {
      seen[key] = true;
      fields.push(Object.assign(base, { type: 'switch', value: raw === true || raw === 'true' || raw === 1 || raw === '1' }));
      return;
    }
    if (comp === 'VSelect' || comp === 'VCombobox' || comp === 'VAutocomplete') {
      const options = normalizeOptionItems(props.items);
      if (!options.length) {
        if (raw !== undefined && raw !== null && typeof raw !== 'object') {
          seen[key] = true;
          fields.push(Object.assign(base, { type: String(props.type || '') === 'password' ? 'password' : 'text', value: String(raw) }));
        }
        return;
      }
      seen[key] = true;
      if (props.multiple) {
        const arr = Array.isArray(raw) ? raw : (raw === undefined || raw === null || raw === '' ? [] : [raw]);
        const selected = arr.map((x) => String(x));
        const opts = options.map((o) => Object.assign({}, o, { checked: selected.indexOf(String(o.value)) >= 0 }));
        fields.push(Object.assign(base, { type: 'multiselect', options: opts, value: opts.filter((o) => o.checked).map((o) => o.value) }));
      } else {
        const hit = options.filter((o) => String(o.value) === String(raw))[0];
        const hitIdx = hit ? options.indexOf(hit) : -1;
        fields.push(Object.assign(base, {
          type: 'select',
          options: options,
          optionLabels: options.map((o) => o.label),
          optionIndex: hitIdx >= 0 ? hitIdx : 0,
          value: hit ? hit.value : (raw !== undefined && raw !== null ? raw : ''),
          display: hit ? hit.label : (raw !== undefined && raw !== null ? String(raw) : '请选择')
        }));
      }
      return;
    }
    if (comp === 'VTextarea') {
      seen[key] = true;
      fields.push(Object.assign(base, { type: 'textarea', value: raw === undefined || raw === null ? '' : (typeof raw === 'object' ? JSON.stringify(raw, null, 2) : String(raw)) }));
      return;
    }
    if (comp === 'VSlider' || comp === 'VNumberInput' || comp === 'VTextField' || comp === 'VInput') {
      if (raw !== undefined && raw !== null && typeof raw === 'object') return;
      seen[key] = true;
      const isPassword = String(props.type || '').toLowerCase() === 'password';
      const isNumber = comp === 'VSlider' || comp === 'VNumberInput' || String(props.type || '').toLowerCase() === 'number' || typeof raw === 'number';
      let type = 'text';
      if (isPassword) type = 'password';
      else if (isNumber) type = 'number';
      fields.push(Object.assign(base, {
        type: type,
        value: raw === undefined || raw === null ? '' : String(raw),
        valueType: isNumber ? 'number' : 'string'
      }));
    }
  });
  if (!fields.length) {
    Object.keys(cfgObj).forEach((key) => {
      const raw = cfgObj[key];
      if (raw !== undefined && raw !== null && typeof raw === 'object') return;
      if (fields.length >= 40) return;
      const lower = key.toLowerCase();
      const isSecret = lower.indexOf('secret') >= 0 || lower.indexOf('password') >= 0 || lower.indexOf('token') >= 0 || lower.indexOf('key') >= 0;
      if (typeof raw === 'boolean') {
        fields.push({ key: key, label: key, hint: '', placeholder: '', type: 'switch', value: raw });
      } else if (typeof raw === 'number') {
        fields.push({ key: key, label: key, hint: '', placeholder: '', type: 'number', value: String(raw), valueType: 'number' });
      } else {
        fields.push({ key: key, label: key, hint: '', placeholder: '', type: isSecret ? 'password' : 'text', value: raw === undefined || raw === null ? '' : String(raw), valueType: 'string' });
      }
    });
  }
  return fields;
}

function pluginRows(items) {
  return (items || []).map((it) => {
    const id = it.id || '';
    const flags = [it.enabled ? '✅ 已启用' : '⛔ 已停用'];
    if (it.has_update) flags.push('🆕 有更新');
    if (it.is_local) flags.push('本地');
    const lines = [];
    if (!it.enabled) {
      lines.push({ t: '已停用：插件保持加载但不运行，MP 面板里配置页可以正常打开；点「启用」即可恢复运行。', warn: false });
    }
    return {
      key: 'p' + id,
      poster: '',
      title: it.name || id,
      meta: ['v' + (it.version || '—'), it.author || ''].filter(Boolean).join(' · '),
      status: flags.join(' · '),
      sub: trimText(it.desc || '', 90),
      lines,
      progress: -1,
      actions: [
        { label: '设置', act: 'pluginConfig', arg: id },
        { label: it.enabled ? '停用' : '启用', act: 'pluginToggle', arg: id + ':' + (it.enabled ? '0' : '1'), danger: !!it.enabled },
        { label: '重载', act: 'pluginReload', arg: id }
      ]
    };
  });
}

function sysRows(data) {
  if (!data) return [];
  const sys = data.system || {};
  const mem = data.memory || {};
  const st = data.storage || {};
  const stat = data.statistic || {};
  const pl = data.plugins || {};
  const rows = [];
  if (sys.version) {
    rows.push({
      key: 'sys0', poster: '', title: '系统',
      meta: [sys.version || '', sys.hostname || '', sys.operating_system || ''].filter(Boolean).join(' · '),
      status: '已运行 ' + fmtRuntime(sys.runtime), sub: '', progress: -1, actions: []
    });
  }
  if (data.cpu !== null && data.cpu !== undefined) {
    rows.push({ key: 'sys1', poster: '', title: 'CPU 使用率', meta: Number(data.cpu).toFixed(1) + '%', status: '', sub: '', progress: -1, actions: [] });
  }
  if (mem.total) {
    rows.push({
      key: 'sys2', poster: '', title: '内存',
      meta: '已用 ' + funcFormatSize(mem.used) + ' / ' + funcFormatSize(mem.total),
      status: '使用率 ' + Number(mem.usage || 0).toFixed(1) + '% · 可用 ' + funcFormatSize(mem.available),
      sub: '', progress: -1, actions: []
    });
  }
  if (st.total_storage) {
    const used = Number(st.used_storage) || 0;
    const total = Number(st.total_storage) || 0;
    rows.push({
      key: 'sys3', poster: '', title: '存储空间',
      meta: '已用 ' + funcFormatSize(used) + ' / ' + funcFormatSize(total),
      status: '剩余 ' + funcFormatSize(Math.max(0, total - used)) + ' · 占用 ' + (total ? (used / total * 100).toFixed(1) : '0') + '%',
      sub: '', progress: -1, actions: []
    });
  }
  const monthParts = [];
  if (stat.movie_count_month !== undefined) monthParts.push('电影 ' + stat.movie_count_month);
  if (stat.tv_count_month !== undefined) monthParts.push('剧集 ' + stat.tv_count_month);
  if (stat.episode_count_month !== undefined) monthParts.push('集数 ' + stat.episode_count_month);
  if (monthParts.length) {
    rows.push({ key: 'sys4', poster: '', title: '本月入库', meta: monthParts.join(' · '), status: '', sub: '', progress: -1, actions: [] });
  }
  if (pl.ready !== undefined) {
    rows.push({
      key: 'sys5', poster: '', title: '插件运行时',
      meta: (pl.ready ? '✅ 就绪' : '❌ 未就绪') + ' · 失败 ' + (pl.failed_count || 0) + ' · 待处理 ' + (pl.pending_count || 0),
      status: '', sub: '', progress: -1, actions: []
    });
  }
  return rows;
}

function funcFormatSize(value) {
  const n = Number(value);
  if (!n || n <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return (v >= 100 ? v.toFixed(0) : v.toFixed(1)) + units[i];
}

// 把会话详情里的消息转换为页面展示结构
function mapMessage(m, key) {
  const choices = [];
  (m.choices || []).forEach((c, ci) => {
    const status = c.status || 'pending';
    if (status !== 'pending') return;
    const buttons = [];
    (c.button_rows || []).forEach((row) => {
      (row || []).forEach((b) => {
        if (b && b.label && b.callback_data) buttons.push({ label: b.label, callback_data: b.callback_data });
      });
    });
    if (!buttons.length) {
      (c.buttons || []).forEach((b) => {
        if (b && b.label && b.callback_data) buttons.push({ label: b.label, callback_data: b.callback_data });
      });
    }
    choices.push({ key: key + '-c' + ci, title: c.title || '', prompt: c.prompt || '', buttons });
  });
  return {
    key: 'k' + key,
    role: m.role === 'user' ? 'user' : 'assistant',
    content: collapseNewlines(m.content || '').trim(),
    html: m.role === 'assistant' ? md.toHtml(collapseNewlines(m.content || '').trim()) : '',
    status: (m.role === 'user' ? 'done' : (m.status || 'done')),
    choices, trace: []
  };
}

function summarizeTrace(evt) {
  const label = evt.type === 'thinking' ? '思考' : '调用工具';
  let raw = evt.name || evt.tool_name || evt.tool || evt.title || '';
  if (evt.type === 'thinking') raw = evt.content || evt.text || evt.thinking || raw;
  if (evt.type === 'tool' && evt.arguments !== undefined) {
    try { raw += ' ' + (typeof evt.arguments === 'string' ? evt.arguments : JSON.stringify(evt.arguments)); } catch (e) { /* ignore */ }
  } else if (evt.type === 'tool' && evt.content) raw += ' ' + evt.content;
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return label;
  return label + ' · ' + text.slice(0, 180);
}

function normalizeChoice(choice) {
  const buttons = [];
  (choice.button_rows || []).forEach((row) => {
    (row || []).forEach((b) => {
      if (b && b.label && b.callback_data) buttons.push({ label: b.label, callback_data: b.callback_data });
    });
  });
  if (!buttons.length) {
    (choice.buttons || []).forEach((b) => {
      if (b && b.label && b.callback_data) buttons.push({ label: b.label, callback_data: b.callback_data });
    });
  }
  return { title: choice.title || '', prompt: choice.prompt || '', buttons };
}

// 从本地翻页按钮的回调里取出搜索关键词；不是翻页按钮返回空字符串
function localPagerKeyword(callback) {
  if (!callback || callback.indexOf(LOCAL_PAGE_PREFIX) !== 0) return '';
  try {
    const info = JSON.parse(decodeURIComponent(callback.slice(LOCAL_PAGE_PREFIX.length)));
    return (info && info.keyword) || '';
  } catch (e) {
    return '';
  }
}

// 去掉“搜索/订阅”等口头前缀，拿到真正要搜索的片名
function extractKeyword(text) {
  const raw = String(text || '').trim();
  const stripped = raw.replace(/^(帮我)?(搜索|搜一下|搜|查找|找片|找|订阅)\s*/, '').trim();
  return stripped || raw;
}

Page({
  data: {
    user: {},
    roleText: '校验中',
    roleClass: 'normal',
    allowed: null,
    relayMode: false,
    relaySiteName: '',
    theme: 'light',
    themeStyle: '',
    customizerOpen: false,
    accountMenuOpen: false,
    passwordOpen: false,
    pwCurrent: '',
    pwNew: '',
    pwConfirm: '',
    pwMsg: '',
    pwSaving: false,
    mode: 'basic',
    menuOpen: false,
    menuGroups: [],
    historyOpen: false,
    historyLoading: false,
    historySessions: [],
    cfgMode: 'light',
    cfgPrimary: '#8D51F9',
    palette: THEME_PALETTE,
    pushQuota: 0,
    pushReady: false,
    messages: [],
    inputValue: '',
    sending: false,
    loading: true,
    agentBusy: false,
    scrollIntoView: ''
  },

  onLoad(options) {
    this.entryMode = (options && options.mode === 'basic') ? 'basic' : 'agent';
    if (relay.isRelayMode()) {
      // 订阅消息点开时携带 ?site=site_id，自动切换到对应网关的站点
      if (options && options.site) {
        try { relay.selectSite(String(options.site)); } catch (e) { /* 本机未绑定该站点时继续当前站点 */ }
      }
      const site = relay.currentSite();
      if (!site) {
        wx.reLaunch({ url: '/pages/relay/relay' });
        return;
      }
      this.setData({ relayMode: true, relaySiteName: site.name || site.site_id || '' });
    }
    if (!auth.getToken()) {
      wx.reLaunch({ url: '/pages/login/login' });
      return;
    }
    this.setData({ user: auth.getUser() || {} });
    this.initTheme();
    this.bindWechat();
    this.sessionId = '';
    this.msgSeq = 0;
    this.choiceSeq = 0;
    this.cardSeq = 0;
    this.stream = null;
    this.sseBuffer = '';
    this.streamDone = false;
    this.streamAborted = false;
    this.agentLoadSeq = 0;
    this.refreshPermission().then(() => {
      this.loadHistoryForMode();
      this.fetchNotices();
      this.startNoticeTimer();
    });
  },

  onShow() {
    // 从后台切回时刷新一次权限，管理员在插件里改动后无需重新登录
    if (auth.getToken() && this.inited) {
      this.refreshPermission().then((changed) => {
        if (changed) this.loadHistoryForMode();
      });
      this.fetchNotices();
      this.refreshPushStatus();
      this.startNoticeTimer();
    }
    this.inited = true;
  },

  onHide() {
    this.stopNoticeTimer();
  },

  onUnload() {
    this.stopNoticeTimer();
    this.stopAgentPolling();
  },

  // 读取 MoviePilot 官方用户权限（用户管理 → 智能助手）；返回权限是否发生变化
  refreshPermission() {
    const user = this.data.user || {};
    const prev = this.data.allowed;
    const applyPermission = (u) => {
      const superUser = !!(u && (u.is_superuser || u.super_user));
      const permissions = (u && u.permissions) || {};
      const allowed = superUser || permissions.agent === true;
      const roleText = superUser ? '管理员' : (allowed ? '已授权' : '普通用户');
      const roleClass = superUser ? 'admin' : (allowed ? 'trusted' : 'normal');
      this.setData({ allowed, roleText, roleClass, menuGroups: buildMenuGroups(allowed, superUser) });
      if (!allowed && this.data.mode === 'agent') this.exitAgent();
      return prev !== null && prev !== allowed;
    };
    return api.request({ url: '/api/v1/user/current' })
      .then(applyPermission)
      .catch(() => api.request({ url: '/api/v1/plugin/AgentTrustRelay/check' })
        .then((data) => applyPermission({
          is_superuser: !!(data && data.super_user),
          permissions: { agent: !!(data && (data.agent_permission || data.allowed)) }
        }))
        .catch(() => {
          const isAdmin = !!user.super_user;
          this.setData({
            allowed: isAdmin,
            roleText: isAdmin ? '管理员' : '普通用户',
            roleClass: isAdmin ? 'admin' : 'normal',
            menuGroups: buildMenuGroups(isAdmin, isAdmin)
          });
          return prev !== null && prev !== isAdmin;
        }));
  },

  storageScope() {
    if (relay.isRelayMode()) {
      const site = relay.currentSite();
      if (site) return (site.site_id || 'site') + '_';
    }
    return '';
  },

  modeStorageKey() {
    return 'mp_chat_mode_' + this.storageScope() + ((this.data.user || {}).user_name || 'user');
  },

  saveModePreference(mode) {
    try {
      wx.setStorageSync(this.modeStorageKey(), mode === 'agent' ? 'agent' : 'basic');
    } catch (e) {
      // 忽略存储失败
    }
  },

  loadHistoryForMode() {
    // 入口决定会话类型：智能助手入口 -> 智能体会话；订阅助手入口 -> 基础会话（不再来回切换）
    if (this.entryMode === 'agent' && this.data.allowed) {
      this.setData({ mode: 'agent', loading: true, messages: [], agentBusy: false });
      this.loadAgentHistory();
      return;
    }
    this.setData({ mode: 'basic', agentBusy: false });
    this.loadLocalHistory();
  },

  agentClearKey() {
    return 'mp_agent_cleared_' + this.storageScope() + ((this.data.user || {}).user_name || 'user');
  },

  // 智能体模式：加载最近一次 WebAgent 会话并继续使用同一个会话
  loadAgentHistory() {
    const me = (this.data.user || {}).user_name;
    const loadSeq = (this.agentLoadSeq || 0) + 1;
    this.agentLoadSeq = loadSeq;
    let clearedAt = 0;
    try { clearedAt = Number(wx.getStorageSync(this.agentClearKey()) || 0) || 0; } catch (e) { clearedAt = 0; }
    api.request({ url: '/api/v1/message/agent/sessions?page=1&count=30' })
      .then((list) => {
        if (loadSeq !== this.agentLoadSeq) return null;
        const arr = (list || []).filter((s) => {
          if (!s || (me && s.username !== me)) return false;
          if (!clearedAt) return true;
          const ts = Date.parse(s.updated_at || '') || 0;
          return !ts || ts > clearedAt;
        });
        arr.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
        if (!arr.length) {
          this.setData({ loading: false, messages: [] });
          return null;
        }
        const sid = arr[0].session_id;
        return api.request({ url: '/api/v1/message/agent/sessions/' + encodeURIComponent(sid) })
          .then((detail) => {
            if (loadSeq !== this.agentLoadSeq) return;
            this.applyAgentDetail(detail, sid);
          });
      })
      .catch((err) => {
        this.setData({ loading: false });
        wx.showToast({ title: (err && err.message) || '加载历史会话失败', icon: 'none', duration: 2500 });
      });
  },

  // 把会话详情渲染到页面；若后端仍在执行上一轮任务（退出小程序后任务还在后台跑），自动轮询到完成
  applyAgentDetail(detail, fallbackSid) {
    this.sessionId = (detail && detail.session_id) || fallbackSid || this.sessionId;
    const raw = (detail && detail.messages) || [];
    const messages = raw
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
      .map((m) => mapMessage(m, this.msgSeq++));
    const processing = !!(detail && detail.is_processing);
    this.sessionProcessing = processing;
    this.setData({ messages, loading: false, agentBusy: processing });
    if (messages.length) this.scrollToBottom();
    if (processing) this.startAgentPolling();
    else this.stopAgentPolling();
  },

  // 轮询正在执行中的会话：任务完成后自动把最终回复刷出来
  startAgentPolling() {
    if (this.agentPollTimer || this.data.mode !== 'agent' || !this.sessionId) return;
    let tries = 0;
    const tick = () => {
      this.agentPollTimer = null;
      if (this.data.mode !== 'agent' || !this.sessionId) return;
      tries += 1;
      api.request({ url: '/api/v1/message/agent/sessions/' + encodeURIComponent(this.sessionId) })
        .then((detail) => {
          if (!detail) return;
          if (detail.is_processing) {
            if (tries < 120 && this.data.mode === 'agent') {
              this.agentPollTimer = setTimeout(tick, 3000);
            }
            return;
          }
          this.stopAgentPolling();
          this.applyAgentDetail(detail, this.sessionId);
          wx.showToast({ title: '智能体任务已完成', icon: 'none' });
        })
        .catch(() => {
          if (tries < 120 && this.data.mode === 'agent') this.agentPollTimer = setTimeout(tick, 5000);
        });
    };
    this.agentPollTimer = setTimeout(tick, 2500);
  },

  stopAgentPolling() {
    if (this.agentPollTimer) {
      clearTimeout(this.agentPollTimer);
      this.agentPollTimer = null;
    }
    if (this.agentRecoverTimer) {
      clearTimeout(this.agentRecoverTimer);
      this.agentRecoverTimer = null;
    }
  },

  // 停止正在执行的智能体任务
  onStopAgentTask() {
    if (!this.sessionId) return;
    wx.showModal({
      title: '停止任务',
      content: '确定停止当前正在执行的智能体任务吗？',
      success: (res) => {
        if (!res.confirm) return;
        api.request({
          url: '/api/v1/message/agent/sessions/' + encodeURIComponent(this.sessionId) + '/stop',
          method: 'POST',
          timeout: 30000
        }).then((data) => {
          wx.showToast({ title: (data && data.stopped) ? '已停止' : '当前没有执行中的任务', icon: 'none' });
          setTimeout(() => {
            if (!this.sessionId) return;
            api.request({ url: '/api/v1/message/agent/sessions/' + encodeURIComponent(this.sessionId) })
              .then((detail) => { if (detail) this.applyAgentDetail(detail, this.sessionId); })
              .catch(() => {});
          }, 900);
        }).catch((err) => {
          wx.showToast({ title: (err && err.message) || '停止失败', icon: 'none' });
        });
      }
    });
  },

  // 传统模式：读取本机保存的对话记录
  localHistoryKey() {
    return 'mp_local_chat_' + this.storageScope() + ((this.data.user || {}).user_name || 'user');
  },

  loadLocalHistory() {
    let saved = [];
    try {
      saved = wx.getStorageSync(this.localHistoryKey()) || [];
    } catch (e) {
      saved = [];
    }
    const messages = (Array.isArray(saved) ? saved : [])
      .filter((m) => m && !m.func)
      .map((m) => ({
      key: 'k' + (this.msgSeq++),
      role: m.role === 'user' ? 'user' : 'assistant',
      content: collapseNewlines(m.content || '').trim(),
      status: 'done',
      poster: m.poster || '',
      notice: !!m.notice,
      cards: (m.cards || []).map((c) => {
        const card = Object.assign({}, c);
        card.key = 'card' + (this.cardSeq++);
        return card;
      }),
      choices: (m.choices || []).map((c) => ({
        key: 'c' + (this.choiceSeq++),
        title: c.title || '',
        prompt: c.prompt || '',
        buttons: c.buttons || []
      }))
    }));
    this.setData({ messages, loading: false });
    if (messages.length) this.scrollToBottom();
  },

  saveLocalHistory() {
    try {
      const saved = this.data.messages
        .filter((m) => m.status !== 'streaming' && !m.func)
        .slice(-80)
        .map((m) => ({
          role: m.role,
          content: collapseNewlines(m.content || '').trim(),
          poster: m.poster || '',
          notice: !!m.notice,
          cards: m.cards || [],
          choices: m.choices || []
        }));
      wx.setStorageSync(this.localHistoryKey(), saved);
    } catch (e) {
      // 本地存储失败不影响对话
    }
  },

  // ===== 通知消息（订阅、下载开始、入库完成）=====
  noticeSeenKey() {
    return 'mp_notice_seen_' + this.storageScope() + ((this.data.user || {}).user_name || 'user');
  },

  noticeSeenList() {
    try {
      const raw = wx.getStorageSync(this.noticeSeenKey());
      return Array.isArray(raw) ? raw.slice() : null;
    } catch (e) {
      return null;
    }
  },

  saveNoticeSeen(list) {
    try {
      wx.setStorageSync(this.noticeSeenKey(), list.slice(-300));
    } catch (e) {
      // 忽略存储失败
    }
  },

  startNoticeTimer() {
    if (this.noticeTimer) return;
    this.noticeTimer = setInterval(() => {
      this.fetchNotices();
      if (auth.getToken()) this.refreshPushStatus();
    }, 20000);
  },

  stopNoticeTimer() {
    if (this.noticeTimer) {
      clearInterval(this.noticeTimer);
      this.noticeTimer = null;
    }
  },

  formatNotice(item) {
    const title = (item.title || '').trim();
    const text = (item.text || '').trim();
    return text ? (title + '\n' + text) : title;
  },

  // 拉取当前用户的通知：第一次只记录，之后新增的以消息形式插入对话
  fetchNotices() {
    if (this.data.sending || !auth.getToken()) return;
    api.request({ url: '/api/v1/plugin/AgentTrustRelay/notifications?limit=30' })
      .then((data) => {
        const items = (data && data.items) || [];
        if (!items.length) return;
        const seen = this.noticeSeenList();
        if (!seen) {
          this.saveNoticeSeen(items.map((it) => it.key));
          return;
        }
        // 通知气泡只在基础会话展示，智能体会话里不插入
        if (this.data.mode !== 'basic') return;
        const known = {};
        seen.forEach((k) => { known[k] = true; });
        const fresh = items.filter((it) => it && it.key && !known[it.key]);
        if (!fresh.length) return;
        fresh.sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
        fresh.forEach((it) => seen.push(it.key));
        this.saveNoticeSeen(seen);
        const notices = fresh.map((it) => ({
          key: 'n' + it.key,
          role: 'assistant',
          content: this.formatNotice(it),
          poster: it.poster || '',
          status: 'done',
          choices: [],
          notice: true
        }));
        const messages = this.data.messages.concat(notices);
        this.setData({ messages });
        this.scrollToBottom();
        if (this.data.mode === 'basic') this.saveLocalHistory();
      })
      .catch(() => {
        // 通知接口不可用时静默忽略
      });
  },

  onInput(e) {
    this.setData({ inputValue: e.detail.value });
  },

  onSend() {
    if (this.data.allowed === null) {
      wx.showToast({ title: '权限校验中，请稍候', icon: 'none' });
      return;
    }
    const text = (this.data.inputValue || '').trim();
    if (!text || this.data.sending) return;
    this.maybeAutoTopupPush();
    if (this.data.mode === 'agent' && this.data.allowed) {
      const messages = this.data.messages.concat([
        { key: 'k' + (this.msgSeq++), role: 'user', content: text, status: 'done', choices: [] },
        { key: 'k' + (this.msgSeq++), role: 'assistant', content: '', status: 'streaming', choices: [] }
      ]);
      this.setData({ inputValue: '', messages, sending: true });
      this.scrollToBottom();
      this.streamChat(text);
    } else {
      this.sendLocal(text);
    }
  },

  // ===== 传统模式（普通用户，不经过智能体）=====
  sendLocal(text) {
    const messages = this.data.messages.concat([
      { key: 'k' + (this.msgSeq++), role: 'user', content: text, status: 'done', choices: [] },
      { key: 'k' + (this.msgSeq++), role: 'assistant', content: '', status: 'streaming', choices: [], cards: [] }
    ]);
    this.setData({ inputValue: '', messages, sending: true });
    this.scrollToBottom();
    this.searchCards(extractKeyword(text), 1);
  },

  // 搜索并生成卡片式结果（带翻页）
  searchCards(keyword, page) {
    api.request({
      url: '/api/v1/media/search?title=' + encodeURIComponent(keyword) + '&page=' + page + '&count=' + SEARCH_PAGE_SIZE
    })
      .then((data) => {
        const items = (Array.isArray(data) ? data : []).filter((it) => it && it.title && it.media_id && it.media_source);
        if (!items.length) {
          if (page > 1) {
            this.finishLocalAssistant('已经到底了，没有更多结果。');
          } else {
            this.finishLocalAssistant('没有找到「' + keyword + '」相关的影视信息，换个片名试试吧。');
          }
          return;
        }
        const cards = items.map((it) => buildCard(it, 'card' + (this.cardSeq++)));
        const buttons = [];
        if (page > 1) {
          buttons.push({
            label: '上一页',
            callback_data: LOCAL_PAGE_PREFIX + encodeURIComponent(JSON.stringify({ keyword, page: page - 1 }))
          });
        }
        if (items.length >= SEARCH_PAGE_SIZE) {
          buttons.push({
            label: '下一页',
            callback_data: LOCAL_PAGE_PREFIX + encodeURIComponent(JSON.stringify({ keyword, page: page + 1 }))
          });
        }
        this.patchAssistant((m) => {
          m.content = '第 ' + page + ' 页结果，点击卡片即可订阅：';
          m.status = 'done';
          m.cards = cards;
          m.choices = buttons.length ? [{ key: 'c' + (this.choiceSeq++), title: '', prompt: '', buttons }] : [];
        });
        this.setData({ sending: false });
        this.saveLocalHistory();
        cards.forEach((card) => this.enrichCard(card));
      })
      .catch((err) => {
        this.finishLocalAssistant('搜索失败：' + ((err && err.message) || '请稍后重试'));
      });
  },

  // 用媒体详情接口补齐卡片信息（演员、类型、季集数等）
  enrichCard(card) {
    const query = '?media_source=' + encodeURIComponent(card.media_source) + '&type_name=' + encodeURIComponent(card.type || '');
    api.request({ url: '/api/v1/media/' + encodeURIComponent(card.media_id) + query })
      .then((mi) => {
        if (!mi) return;
        const actors = (mi.actors || []).map((a) => a && a.name).filter(Boolean).slice(0, 4);
        const genres = (mi.genres || []).map((g) => g && g.name).filter(Boolean).slice(0, 3);
        const vote = Number(mi.vote_average);
        let meta = [mi.type || card.type || '未知', mi.year || card.year || '', (vote > 0 ? vote.toFixed(1) + ' 分' : '')].filter(Boolean).join(' · ');
        if (genres.length) meta += ' · ' + genres.join(' / ');
        let extra = '';
        if (mi.type === '电视剧' && mi.number_of_seasons) {
          extra = '共 ' + mi.number_of_seasons + ' 季' + (mi.number_of_episodes ? ' · ' + mi.number_of_episodes + ' 集' : '');
        }
        this.patchCards((c) => c.key === card.key, (c) => {
          c.metaText = meta;
          c.extraText = extra;
          if (actors.length) c.actorsText = '主演：' + actors.join('、');
          if (mi.overview && mi.overview.length > (c.overview || '').length) c.overview = trimText(mi.overview, 130);
        });
      })
      .catch(() => {
        // 详情补齐失败不影响卡片本身
      });
  },

  // 按条件更新消息里的卡片
  patchCards(match, mutator) {
    let changed = false;
    const messages = this.data.messages.map((m) => {
      if (!m.cards || !m.cards.length) return m;
      let msgChanged = false;
      const cards = m.cards.map((c) => {
        if (!match(c)) return c;
        const copy = Object.assign({}, c);
        mutator(copy);
        msgChanged = true;
        return copy;
      });
      if (!msgChanged) return m;
      changed = true;
      return Object.assign({}, m, { cards });
    });
    if (changed) {
      this.setData({ messages });
      if (this.data.mode === 'basic') this.saveLocalHistory();
    }
  },

  // 点击上一页/下一页
  handleLocalPage(callback) {
    if (!callback || callback.indexOf(LOCAL_PAGE_PREFIX) !== 0 || this.data.sending) return;
    let info = null;
    try {
      info = JSON.parse(decodeURIComponent(callback.slice(LOCAL_PAGE_PREFIX.length)));
    } catch (e) {
      info = null;
    }
    if (!info || !info.keyword || !info.page) return;
    const keyword = info.keyword;
    const messages = this.data.messages
      .map((m) => {
        if (!m.choices || !m.choices.length) return m;
        const choices = m.choices
          .map((c) => Object.assign({}, c, {
            buttons: (c.buttons || []).filter((b) => b.callback_data !== callback && localPagerKeyword(b.callback_data) !== keyword)
          }))
          .filter((c) => (c.buttons || []).length);
        return Object.assign({}, m, { choices });
      })
      .concat([
        { key: 'k' + (this.msgSeq++), role: 'assistant', content: '', status: 'streaming', choices: [], cards: [] }
      ]);
    this.setData({ messages, sending: true });
    this.scrollToBottom();
    this.searchCards(info.keyword, info.page);
  },

  finishLocalAssistant(text) {
    this.patchAssistant((m) => {
      m.content = text;
      m.status = 'done';
    });
    this.setData({ sending: false });
    this.saveLocalHistory();
    // 稍等片刻再拉一次通知，订阅添加等消息能尽快出现
    setTimeout(() => this.fetchNotices(), 2000);
  },

  // 普通用户点击订阅按钮：直接调用 MP 的订阅接口
  handleLocalChoice(callback) {
    if (!callback || callback.indexOf(LOCAL_SUB_PREFIX) !== 0 || this.data.sending) return;
    let info = null;
    try {
      info = JSON.parse(decodeURIComponent(callback.slice(LOCAL_SUB_PREFIX.length)));
    } catch (e) {
      info = null;
    }
    if (!info || !info.media_id || !info.media_source) return;
    let subscribed = false;
    this.data.messages.forEach((m) => {
      (m.cards || []).forEach((c) => {
        if (c.callback_data === callback && c.subscribed) subscribed = true;
      });
    });
    if (subscribed) {
      wx.showToast({ title: '已经订阅过啦', icon: 'none' });
      return;
    }
    this.maybeAutoTopupPush();
    const messages = this.data.messages.map((m) => {
      if (!m.choices || !m.choices.length) return m;
      const choices = m.choices
        .map((c) => Object.assign({}, c, {
          buttons: (c.buttons || []).filter((b) => b.callback_data !== callback)
        }))
        .filter((c) => (c.buttons || []).length);
      return Object.assign({}, m, { choices });
    });
    messages.push({ key: 'k' + (this.msgSeq++), role: 'user', content: '订阅《' + info.name + '》', status: 'done', choices: [] });
    messages.push({ key: 'k' + (this.msgSeq++), role: 'assistant', content: '', status: 'streaming', choices: [] });
    this.setData({ messages, sending: true });
    this.scrollToBottom();
    const payload = {
      name: info.name,
      type: info.type,
      media_source: info.media_source,
      media_id: info.media_id
    };
    if (info.year) payload.year = info.year;
    if (info.season !== null && info.season !== undefined) payload.season = info.season;
    api.request({ url: '/api/v1/subscribe/', method: 'POST', data: payload })
      .then(() => {
        this.patchCards((c) => c.callback_data === callback, (c) => { c.subscribed = true; });
        this.finishLocalAssistant('✅ 已订阅《' + info.name + '》' + (info.year ? '（' + info.year + '）' : '') + '，MoviePilot 会自动搜索资源并下载。');
      })
      .catch((err) => {
        this.finishLocalAssistant('订阅失败：' + ((err && err.message) || '请稍后重试'));
      });
  },

  // ===== 智能体模式（流式 SSE over chunked）=====
  streamChat(text) {
    this.sseBuffer = '';
    this.streamDone = false;
    this.streamAborted = false;
    this.pendingUserText = text;
    this.stream = new Utf8Stream();
    const payload = { text, echo_user: true };
    if (this.sessionId) payload.session_id = this.sessionId;
    const token = auth.getToken();
    // 共享版：请求封装成 E2E 加密信封经网关转发，流式密文分片在本地解密后再交给 SSE 解析器
    if (relay.isRelayMode() && relay.currentSite()) {
      relay.stream({
        url: '/api/v1/message/agent/stream',
        method: 'POST',
        header: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream'
        },
        data: JSON.stringify(payload),
        timeout: 180000
      }, {
        onChunk: (bytes) => {
          this.onStreamChunk(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
        },
        onEnd: () => this.onStreamEnd({ statusCode: 200 }),
        onFail: (err) => this.onStreamFail({ errMsg: (err && err.message) || '流式请求失败' })
      });
      return;
    }
    const task = wx.request({
      url: config.baseUrl + '/api/v1/message/agent/stream',
      method: 'POST',
      enableChunked: true,
      timeout: 180000,
      header: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
        'Authorization': 'Bearer ' + token
      },
      data: JSON.stringify(payload),
      success: (res) => this.onStreamEnd(res),
      fail: (err) => this.onStreamFail(err)
    });
    if (task && task.onChunkReceived) {
      task.onChunkReceived((res) => this.onStreamChunk(res.data));
    }
  },

  onStreamChunk(buffer) {
    let text = '';
    try {
      text = this.stream.push(buffer);
    } catch (e) {
      return;
    }
    if (!text) return;
    this.sseBuffer += text;
    const blocks = this.sseBuffer.split(SSE_SPLIT);
    this.sseBuffer = blocks.pop();
    blocks.forEach((block) => this.handleSseBlock(block));
  },

  handleSseBlock(block) {
    const lines = String(block || '').split(/\r?\n/);
    const dataLines = [];
    lines.forEach((line) => {
      if (line.indexOf('data:') === 0) {
        dataLines.push(line.slice(5).trim());
      }
    });
    if (!dataLines.length) return;
    let evt = null;
    try {
      evt = JSON.parse(dataLines.join('\n'));
    } catch (e) {
      return;
    }
    if (evt) this.handleStreamEvent(evt);
  },

  handleStreamEvent(evt) {
    if (this.streamAborted) return;
    const type = evt.type;
    if (type === 'start') {
      if (evt.session_id) this.sessionId = evt.session_id;
      return;
    }
    if (type === 'delta') {
      this.patchAssistant((m) => {
        m.content = m.content + (evt.content || '');
        m.html = md.toHtml(m.content);
      });
      return;
    }
    if (type === 'thinking' || type === 'tool') {
      const text = summarizeTrace(evt);
      if (text) {
        this.traceSeq = (this.traceSeq || 0) + 1;
        this.patchAssistant((m) => {
          m.trace = (m.trace || []).concat([{ key: 't' + this.traceSeq, kind: type, text, open: false }]);
        });
      }
      return;
    }
    if (type === 'choice' && evt.choice) {
      const choice = normalizeChoice(evt.choice);
      this.patchAssistant((m) => {
        m.choices = m.choices.concat([Object.assign({ key: 'c' + (this.choiceSeq++) }, choice)]);
      });
      return;
    }
    if (type === 'done') {
      this.finishStream();
      return;
    }
    if (type === 'steering') {
      this.finishSteering(evt);
      return;
    }
    if (type === 'error') {
      this.finishStream(evt.message || '智能体处理出错');
      return;
    }
    // thinking / tool / attachment 等事件在 v1 中不展示
  },

  patchAssistant(mutator) {
    const messages = this.data.messages.slice();
    let idx = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant' && messages[i].status === 'streaming') { idx = i; break; }
    }
    if (idx < 0) return;
    const copy = Object.assign({}, messages[idx], {
      choices: (messages[idx].choices || []).slice(),
      trace: (messages[idx].trace || []).slice()
    });
    mutator(copy);
    messages[idx] = copy;
    this.setData({ messages });
  },

  finishStream(errorText) {
    if (this.streamAborted || this.streamDone) return;
    this.streamDone = true;
    const messages = this.data.messages.slice();
    let idx = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant' && messages[i].status === 'streaming') { idx = i; break; }
    }
    if (idx >= 0) {
      const copy = Object.assign({}, messages[idx], { html: md.toHtml(messages[idx].content || '') });
      if (errorText) {
        copy.status = 'error';
        const base = collapseNewlines(copy.content).trim();
        copy.content = base ? (base + '\n（' + errorText + '）') : ('（' + errorText + '）');
        copy.html = md.toHtml(copy.content);
      } else {
        copy.status = 'done';
        copy.content = collapseNewlines(copy.content).trim();
        if (!copy.content) copy.content = '（没有返回内容）';
      }
      messages[idx] = copy;
    }
    this.setData({ messages, sending: false, agentBusy: false });
    this.scrollToBottom();
    if (errorText) {
      wx.showToast({ title: errorText, icon: 'none', duration: 2500 });
    }
  },

  // 上一轮任务还在执行时，新消息会被后端并入当前任务（steering）：显示排队提示并轮询最终结果
  finishSteering(evt) {
    if (this.streamAborted || this.streamDone) return;
    this.streamDone = true;
    const content = (evt && evt.content) || '';
    const tip = '（已作为补充消息并入正在执行的上一轮任务' + (content ? '「' + content + '」' : '') + '，完成后会自动刷新结果）';
    const messages = this.data.messages.slice();
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant' && messages[i].status === 'streaming') {
        messages[i] = Object.assign({}, messages[i], { status: 'done', content: tip });
        break;
      }
    }
    this.setData({ messages, sending: false, agentBusy: true });
    this.scrollToBottom();
    this.startAgentPolling();
  },

  onStreamEnd(res) {
    if (this.streamAborted) return;
    if (res && res.statusCode === 401) {
      auth.clearAuth();
      wx.reLaunch({ url: '/pages/login/login' });
      return;
    }
    if (!this.streamDone) {
      if (res && res.statusCode >= 400) {
        this.finishStream('请求失败（' + res.statusCode + '）');
      } else {
        this.finishStream();
      }
    }
  },

  onStreamFail(err) {
    if (this.streamAborted) return;
    if (this.data.mode === 'agent' && this.data.allowed) {
      this.recoverAgentAfterInterruption();
      return;
    }
    this.finishStream('请求中断，请稍后重试');
  },

  // 手机端流式连接被中断（离开小程序/锁屏/切网络）时，服务端任务通常还在跑：
  // 不显示错误气泡，改为自动拉取会话详情并轮询到完成。
  recoverAgentAfterInterruption() {
    if (this.streamAborted || this.streamDone) return;
    this.streamDone = true;
    const messages = this.data.messages.slice();
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant' && messages[i].status === 'streaming') {
        messages[i] = Object.assign({}, messages[i], { content: '正在获取回复…', status: 'streaming' });
        break;
      }
    }
    this.setData({ messages, sending: false, agentBusy: true });
    this.scrollToBottom();
    this.recoverAgentSession(0);
  },

  recoverAgentSession(attempt) {
    if (this.data.mode !== 'agent') return;
    const retryLater = () => {
      if (attempt >= 40) {
        const messages = this.data.messages.map((m) => (
          m.role === 'assistant' && m.status === 'streaming'
            ? Object.assign({}, m, { status: 'done', content: '暂时未获取到回复，请重新打开会话查看结果。' })
            : m
        ));
        this.setData({ messages, agentBusy: false });
        return;
      }
      this.agentRecoverTimer = setTimeout(() => this.recoverAgentSession(attempt + 1), 3000);
    };
    const pending = collapseNewlines(this.pendingUserText || '').trim();
    const handleDetail = (detail) => {
      if (!detail) { retryLater(); return; }
      const msgs = (detail && detail.messages) || [];
      const hasPending = !pending || msgs.some((m) => (
        m && m.role === 'user' && collapseNewlines(m.content || '').trim().indexOf(pending.slice(0, 20)) >= 0
      ));
      if (!hasPending) { retryLater(); return; }
      this.applyAgentDetail(detail, detail.session_id || this.sessionId);
    };
    const fetchDetail = (sid) => {
      api.request({ url: '/api/v1/message/agent/sessions/' + encodeURIComponent(sid) })
        .then(handleDetail)
        .catch(retryLater);
    };
    if (this.sessionId) {
      fetchDetail(this.sessionId);
      return;
    }
    api.request({ url: '/api/v1/message/agent/sessions?page=1&count=20' })
      .then((list) => {
        const me = (this.data.user || {}).user_name;
        const arr = (list || []).filter((s) => !me || s.username === me);
        arr.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
        if (!arr.length) { retryLater(); return; }
        fetchDetail(arr[0].session_id);
      })
      .catch(retryLater);
  },

  // 点击选择卡片按钮：普通用户走本地订阅/翻页，其他走 MP 的智能体回调
  onChoiceTap(e) {
    const callback = e.currentTarget.dataset.callback;
    if (!callback || this.data.sending) return;
    this.maybeAutoTopupPush();
    // 本地卡片/翻页按钮：任何时候都本地处理，不能发给智能体回调
    if (callback.indexOf(LOCAL_PAGE_PREFIX) === 0) {
      this.handleLocalPage(callback);
      return;
    }
    if (callback.indexOf(LOCAL_SUB_PREFIX) === 0) {
      this.handleLocalChoice(callback);
      return;
    }
    if (this.data.mode !== 'agent' || !this.data.allowed) {
      wx.showToast({ title: '暂不可用', icon: 'none' });
      return;
    }
    this.setData({ sending: true });
    api.request({
      url: '/api/v1/message/agent/callback',
      method: 'POST',
      data: { session_id: this.sessionId || undefined, callback_data: callback }
    })
      .then((data) => {
        const text = (data && data.message) || '';
        if (!text) throw new Error('该选择已失效，请重新发起');
        const messages = this.data.messages.map((m) => {
          if (!m.choices || !m.choices.length) return m;
          const choices = m.choices
            .map((c) => Object.assign({}, c, {
              buttons: (c.buttons || []).filter((b) => b.callback_data !== callback)
            }))
            .filter((c) => (c.buttons || []).length);
          return Object.assign({}, m, { choices });
        });
        messages.push({ key: 'k' + (this.msgSeq++), role: 'user', content: text, status: 'done', choices: [] });
        messages.push({ key: 'k' + (this.msgSeq++), role: 'assistant', content: '', status: 'streaming', choices: [] });
        this.setData({ messages });
        this.scrollToBottom();
        this.streamChat(text);
      })
      .catch((err) => {
        this.setData({ sending: false });
        wx.showToast({ title: (err && err.message) || '选择失败', icon: 'none', duration: 2500 });
      });
  },

  scrollToBottom() {
    this.setData({ scrollIntoView: '' }, () => {
      this.setData({ scrollIntoView: 'msg-bottom' });
    });
  },

  // 同步原生导航栏颜色
  applyNavBarColor(theme) {
    if (typeof wx.setNavigationBarColor !== 'function') return;
    try {
      wx.setNavigationBarColor({
        frontColor: theme === 'night' ? '#ffffff' : '#000000',
        backgroundColor: theme === 'night' ? '#0D0E11' : '#D1D1D6'
      });
    } catch (e) {
      // 忽略着色失败
    }
  },

  // 初始化全局主题配置
  initTheme() {
    this.themeCfg = themeUtil.load();
    this.applyTheme();
    themeUtil.hookSystem(this);
  },

  // 读取系统当前的外观（浅色 / 深色）
  systemTheme() {
    try {
      const info = (typeof wx.getAppBaseInfo === 'function' ? wx.getAppBaseInfo() : wx.getSystemInfoSync()) || {};
      return info.theme === 'dark' ? 'dark' : 'light';
    } catch (e) {
      return 'light';
    }
  },

  // 应用主题：与内容页统一主题（mp.applyPage 生成 mpStyle；全局共用主题存储）
  applyTheme() {
    mp.applyPage(this);
  },

  // 保存主题配置并立即生效
  saveThemeCfg() {
    this.themeCfg = themeUtil.save(this.themeCfg);
    this.applyTheme();
  },

  onOpenCustomizer() {
    this.setData({
      customizerOpen: true,
      cfgMode: this.themeCfg.mode,
      cfgPrimary: this.themeCfg.primary
    });
  },

  onCloseCustomizer() {
    this.setData({ customizerOpen: false });
  },

  noop() {},

  onPickMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (!mode) return;
    this.themeCfg.mode = mode;
    this.setData({ cfgMode: mode });
    this.saveThemeCfg();
  },

  onPickColor(e) {
    const color = normalizeHex(e.currentTarget.dataset.color);
    if (!color) return;
    this.themeCfg.primary = color;
    this.setData({ cfgPrimary: color });
    this.saveThemeCfg();
  },

  // 微信订阅消息：用 wx.login 的 code 绑定用户标识（服务端换取），并刷新剩余推送次数
  bindWechat() {
    if (this.wxBound) {
      this.refreshPushStatus();
      return;
    }
    this.wxBound = true;
    this.refreshPushStatus();
    wx.login({
      success: (res) => {
        const code = (res && res.code) || '';
        if (!code) return;
        api.request({ url: '/api/v1/plugin/AgentTrustRelay/wx/bind', method: 'POST', data: { code } })
          .catch(() => {});
      }
    });
  },

  refreshPushStatus() {
    api.request({ url: '/api/v1/plugin/AgentTrustRelay/wx/status' })
      .then((data) => {
        if (!data) return;
        this.setData({
          pushQuota: Number(data.quota) || 0,
          pushReady: !!data.push_ready
        });
        this.checkPushAlways();
      })
      .catch(() => {});
  },

  // 查询用户是否勾选过「总是保持以上选择（允许）」——是的话后续调用不再弹窗，可一次补多次
  checkPushAlways() {
    if (typeof wx.getSetting !== 'function') return;
    try {
      wx.getSetting({
        withSubscriptions: true,
        success: (res) => {
          const sub = (res && res.subscriptionsSetting) || {};
          const items = sub.itemSettings || {};
          this.pushAlways = sub.mainSwitch !== false && items[WX_SUBSCRIBE_TEMPLATE] === 'accept';
        },
        fail: () => {}
      });
    } catch (e) {
      // 忽略：拿不到设置时按未勾选“总是”处理
    }
  },

  // 任意一次用户点击时触发：剩余不足 10 次则自动补充
  onPageTap() {
    this.maybeAutoTopupPush();
  },

  // 页面内点击时自动补充提醒次数：
  // - 已勾选「总是保持以上选择」：本次点击直接并发补到 10 次（不弹窗）
  // - 还没勾选：本次打开只自动弹一次授权框，拒绝后本次打开不再打扰
  maybeAutoTopupPush() {
    if (!this.data.pushReady || typeof wx.requestSubscribeMessage !== 'function') return;
    if (Number(this.data.pushQuota || 0) >= AUTO_PUSH_TARGET) return;
    if (this._pushBusy || this._pushDeniedSession) return;
    if (!this.pushAlways && this._pushAttempted) return;
    if (!this.pushAlways) this._pushAttempted = true;
    this.requestPushSubscription(true, false);
  },

  // 每次点击/操作请求 1 次订阅授权；已勾选“总是允许”时后续点击自动 +1，上限 200
  requestPushSubscription(auto, burst) {
    if (!this.data.pushReady || typeof wx.requestSubscribeMessage !== 'function') return;
    if (this._pushBusy) return;
    const quota = Number(this.data.pushQuota || 0);
    if (quota >= AUTO_PUSH_TARGET) return;
    const attempts = 1;
    this._pushBusy = true;
    let finished = 0;
    let accepted = 0;
    let lastErr = '';
    const finishOne = () => {
      finished += 1;
      if (finished < attempts) return;
      this._pushBusy = false;
      if (!auto) {
        if (accepted > 0) {
          wx.showToast({ title: '微信提醒 +' + accepted + '，共 ' + this.data.pushQuota + ' 条', icon: 'none' });
        } else if (lastErr) {
          wx.showToast({ title: lastErr, icon: 'none' });
        } else {
          wx.showToast({ title: '未授权', icon: 'none' });
        }
      }
    };
    for (let i = 0; i < attempts; i += 1) {
      wx.requestSubscribeMessage({
        tmplIds: [WX_SUBSCRIBE_TEMPLATE],
        success: (res) => {
          const status = res && res[WX_SUBSCRIBE_TEMPLATE];
          if (status === 'accept' || status === 'acceptWithAlert' || status === 'acceptWithAudio') {
            accepted += 1;
            const optimistic = Math.min(AUTO_PUSH_TARGET, Number(this.data.pushQuota || 0) + 1);
            this.setData({ pushQuota: optimistic });
            api.request({ url: '/api/v1/plugin/AgentTrustRelay/wx/quota', method: 'POST', data: { count: 1 } })
              .then((data) => {
                const latest = Number((data && data.quota) || 0);
                if (latest > Number(this.data.pushQuota || 0)) this.setData({ pushQuota: latest });
              })
              .catch((err) => {
                if (!auto) wx.showToast({ title: (err && err.message) || '记录失败', icon: 'none' });
              });
            if (auto && !this.pushAlways) {
              this._pushAttempted = true;
              // 这次如果勾了「总是保持」，后续点击就能自动 +1
              setTimeout(() => this.checkPushAlways(), 300);
              wx.showToast({ title: '已开启 1 次提醒；勾选「总是保持以上选择」后每次点击自动 +1', icon: 'none', duration: 3000 });
            }
          } else if (status === 'reject') {
            if (auto) this._pushDeniedSession = true;
            else if (!lastErr) lastErr = '已拒绝，可再点 🔔 重新开启';
          } else if (!auto && !lastErr) {
            lastErr = '未授权';
          }
          finishOne();
        },
        fail: (err) => {
          if (auto) this._pushDeniedSession = true;
          lastErr = ((err && err.errMsg) || '').indexOf('cancel') >= 0 ? '已取消' : ((err && err.errMsg) || '订阅失败');
          finishOne();
        }
      });
    }
  },

  // 点击 🔔：手动补充 1 次提醒次数
  onEnablePush() {
    if (!this.data.pushReady) {
      wx.showToast({ title: '微信推送还没配置好', icon: 'none' });
      return;
    }
    if (typeof wx.requestSubscribeMessage !== 'function') {
      wx.showToast({ title: '当前微信版本不支持订阅消息', icon: 'none' });
      return;
    }
    this.checkPushAlways();
    this.requestPushSubscription(false, false);
  },

  // ===== 功能面板 / 智能体切换 / 功能卡片 =====
  onOpenMenu() {
    if (this.data.mode === 'agent') return;
    this.setData({ menuOpen: true, menuGroups: buildMenuGroups(!!this.data.allowed, !!((this.data.user || {}).super_user)) });
  },

  onCloseMenu() {
    this.setData({ menuOpen: false });
  },

  onPickMenu(e) {
    const ds = e.currentTarget.dataset || {};
    const key = ds.key;
    const disabled = String(ds.disabled || '') === '1';
    this.setData({ menuOpen: false });
    if (!key) return;
    const isSuper = !!((this.data.user || {}).super_user);
    if (ADMIN_ONLY_KINDS.indexOf(key) >= 0 && !isSuper) {
      wx.showToast({ title: '暂不可用', icon: 'none' });
      return;
    }
    if (key === 'manageSubs' || key === 'manageDownloads') {
      if (!this.data.allowed) {
        wx.showToast({ title: '暂不可用', icon: 'none' });
        return;
      }
      this.openFuncCard(key);
      return;
    }
    if (key === 'agent' || key === 'agentNew') {
      if (!this.data.allowed || disabled) {
        wx.showToast({ title: '暂不可用', icon: 'none' });
        return;
      }
      this.enterAgent(key === 'agentNew');
      return;
    }
    this.openFuncCard(key);
  },

  // 智能体模式左侧按钮：新会话 / 退出
  onAgentControl(e) {
    const isNew = String((e.currentTarget.dataset || {}).new || '') === '1';
    if (isNew) {
      this.enterAgent(true);
    } else {
      this.exitAgent();
    }
  },

  // 进入智能体会话（newSession=true 新开会话；否则续接最近会话）
  enterAgent(newSession) {
    if (!this.data.allowed) {
      wx.showToast({ title: '暂不可用', icon: 'none' });
      return;
    }
    this.stopAgentPolling();
    this.sessionId = '';
    this.sessionProcessing = false;
    this.saveModePreference('agent');
    this.setData({ mode: 'agent', menuOpen: false, historyOpen: false, agentBusy: false });
    if (newSession) {
      this.setData({
        loading: false,
        messages: [
          { key: 'k' + (this.msgSeq++), role: 'assistant', content: '已开启新的智能体会话，直接输入想聊的内容吧。', status: 'done', choices: [] }
        ]
      });
      this.scrollToBottom();
      return;
    }
    this.setData({ loading: true, messages: [] });
    this.loadAgentHistory();
  },

  // 退出智能体，回到基础会话（恢复本机基础聊天记录）
  exitAgent() {
    if (this.data.mode !== 'agent') return;
    this.stopAgentPolling();
    this.sessionId = '';
    this.sessionProcessing = false;
    this.saveModePreference('basic');
    this.setData({ mode: 'basic', loading: true, menuOpen: false, historyOpen: false, messages: [], agentBusy: false });
    this.loadLocalHistory();
    setTimeout(() => this.fetchNotices(), 300);
  },

  // 返回内容页（优先返回上一页，无上一页时回发现页）
  onBackToContent() {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    if (pages && pages.length > 1) {
      wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/discover/discover' }) });
    } else {
      wx.switchTab({ url: '/pages/discover/discover' });
    }
  },

  // 智能体会话控制按钮
  onNewAgentSession() {
    if (!this.data.allowed) { wx.showToast({ title: '暂不可用', icon: 'none' }); return; }
    this.enterAgent(true);
  },

  onEnterAgent() {
    if (!this.data.allowed) return;
    this.enterAgent(false);
  },

  onExitAgent() {
    this.exitAgent();
  },

  // 历史会话列表
  onOpenHistory() {
    if (!this.data.allowed) { wx.showToast({ title: '暂不可用', icon: 'none' }); return; }
    this.setData({ historyOpen: true, historyLoading: true, historySessions: [] });
    const me = (this.data.user || {}).user_name;
    let clearedAt = 0;
    try { clearedAt = Number(wx.getStorageSync(this.agentClearKey()) || 0) || 0; } catch (e) { clearedAt = 0; }
    api.request({ url: '/api/v1/message/agent/sessions?page=1&count=30' })
      .then((list) => {
        let arr = Array.isArray(list) ? list.slice() : [];
        arr = arr.filter((it) => {
          if (!it || !it.session_id) return false;
          if (me && it.username && it.username !== me) return false;
          if (!clearedAt) return true;
          const ts = Date.parse(it.updated_at || '') || 0;
          return !ts || ts > clearedAt;
        });
        arr.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
        const sessions = arr.map((it) => ({
          id: it.session_id,
          title: String(it.title || it.name || it.summary || '智能体会话').slice(0, 60),
          time: this.formatSessionTime(it.updated_at),
          active: it.session_id === this.sessionId
        }));
        this.setData({ historyLoading: false, historySessions: sessions });
      })
      .catch((err) => {
        this.setData({ historyLoading: false, historySessions: [] });
        wx.showToast({ title: (err && err.message) || '加载历史会话失败', icon: 'none' });
      });
  },

  onCloseHistory() {
    this.setData({ historyOpen: false });
  },

  onDeleteHistory(e) {
    const sid = String((e.currentTarget.dataset || {}).id || '');
    if (!sid) return;
    wx.showModal({
      title: '删除历史会话', content: '删除后无法恢复，确定删除这个智能体会话吗？', confirmColor: '#EB6B9E',
      success: (res) => {
        if (!res.confirm) return;
        api.del('/api/v1/message/agent/sessions/' + encodeURIComponent(sid)).then(() => {
          wx.showToast({ title: '已删除', icon: 'none' });
          if (sid === this.sessionId) { this.stopAgentPolling(); this.sessionId = ''; this.setData({ messages: [], historyOpen: false, agentBusy: false }); }
          else this.onOpenHistory();
        }).catch((err) => wx.showToast({ title: (err && err.message) || '删除失败', icon: 'none' }));
      }
    });
  },

  onToggleTrace(e) {
    const mk = e.currentTarget.dataset.msg; const tk = e.currentTarget.dataset.trace;
    const messages = this.data.messages.map((m) => {
      if (m.key !== mk || !m.trace) return m;
      return Object.assign({}, m, { trace: m.trace.map((t) => t.key === tk ? Object.assign({}, t, { open: !t.open }) : t) });
    });
    this.setData({ messages });
  },

  formatSessionTime(raw) {
    const t = Date.parse(raw || '');
    if (!t) return String(raw || '');
    const d = new Date(t);
    const pad = (n) => (n < 10 ? '0' + n : '' + n);
    return (d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  },

  onPickHistory(e) {
    const sid = String((e.currentTarget.dataset || {}).id || '');
    if (!sid) return;
    this.stopAgentPolling();
    this.sessionId = '';
    this.sessionProcessing = false;
    this.saveModePreference('agent');
    this.setData({ mode: 'agent', historyOpen: false, loading: true, messages: [], agentBusy: false });
    const loadSeq = (this.agentLoadSeq || 0) + 1;
    this.agentLoadSeq = loadSeq;
    api.request({ url: '/api/v1/message/agent/sessions/' + encodeURIComponent(sid) })
      .then((detail) => {
        if (loadSeq !== this.agentLoadSeq) return;
        this.applyAgentDetail(detail, sid);
      })
      .catch((err) => {
        this.setData({ loading: false });
        wx.showToast({ title: (err && err.message) || '加载会话失败', icon: 'none' });
      });
  },

  // 打开一张功能卡片（聊天流里的卡片气泡）
  openFuncCard(kind) {
    const meta = FUNC_CARD_META[kind];
    if (!meta) return;
    const key = 'k' + (this.msgSeq++);
    const noPoster = NO_POSTER_KINDS.indexOf(kind) >= 0;
    let actionBtn = null;
    if (kind === 'siteSignin') actionBtn = { label: '开始签到', act: 'siteSignin' };
    else if (kind === 'siteKeep') actionBtn = { label: '开始查询', act: 'siteKeep' };
    else if (kind === 'netCheck') actionBtn = { label: '开始测试', act: 'netCheck' };
    const func = { kind, icon: meta.icon, title: meta.title, loading: true, error: '', page: 1, hasMore: false, rows: [], total: 0, noPoster, actionBtn };
    // 同一时间只保留一张功能卡片：打开新功能时自动关闭之前的功能卡片
    const kept = this.data.messages.filter((m) => !m.func);
    const messages = kept.concat([
      { key, role: 'assistant', content: '', status: 'done', choices: [], cards: [], func }
    ]);
    this.setData({ messages });
    this.scrollToBottom();
    this.fetchFuncCard(key, kind, 1);
  },

  // 找到并更新指定消息上的功能卡片
  patchFuncCard(key, mutator) {
    let changed = false;
    const messages = this.data.messages.map((m) => {
      if (m.key !== key || !m.func) return m;
      const func = JSON.parse(JSON.stringify(m.func));
      mutator(func);
      changed = true;
      return Object.assign({}, m, { func });
    });
    if (changed) this.setData({ messages });
  },

  fetchFuncCard(key, kind, page) {
    this.patchFuncCard(key, (f) => { f.loading = true; f.error = ''; });
    const manage = kind === 'manageSubs' || kind === 'manageDownloads';
    const base = kind === 'manageSubs' ? 'subs' : (kind === 'manageDownloads' ? 'downloads' : kind);
    let request = null;
    if (base === 'subs') request = api.request({ url: '/api/v1/subscribe/?page=' + page + '&count=' + FUNC_PAGE_SIZE });
    else if (base === 'downloads') request = api.request({ url: '/api/v1/download/?page=' + page + '&count=' + FUNC_PAGE_SIZE });
    else if (base === 'history') request = api.request({ url: '/api/v1/history/transfer?page=' + page + '&count=' + FUNC_PAGE_SIZE });
    else if (base === 'siteStatus') request = api.request({ url: '/api/v1/plugin/AgentTrustRelay/site/status', timeout: 40000 });
    else if (base === 'siteKeep') request = api.request({ url: '/api/v1/plugin/AgentTrustRelay/site/keep/result', timeout: 40000 });
    else if (base === 'siteSignin') request = api.request({ url: '/api/v1/plugin/AgentTrustRelay/site/signin/result', timeout: 30000 });
    else if (base === 'plugins') request = api.request({ url: '/api/v1/plugin/AgentTrustRelay/admin/plugins?page=' + page + '&count=' + FUNC_PAGE_SIZE, timeout: 40000 });
    else if (base === 'mpSettings') request = Promise.resolve({ __mpGroups: true });
    else if (base === 'sysStatus') request = api.request({ url: '/api/v1/plugin/AgentTrustRelay/admin/system', timeout: 40000 });
    else request = Promise.reject(new Error('暂不支持的功能'));
    request.then((data) => {
      if (base !== 'downloads') return { data, subs: [] };
      // 下载任务有时没有 media.image：拉一次订阅列表，用片名匹配订阅海报作为兜底
      return api.request({ url: '/api/v1/subscribe/?page=1&count=100' })
        .catch(() => [])
        .then((subs) => ({ data, subs: Array.isArray(subs) ? subs : [] }));
    }).then((pack) => {
      const data = pack.data;
      const subsList = pack.subs || [];
      let rows = [];
      let hasMore = false;
      let total = 0;
      if (base === 'subs') {
        const list = Array.isArray(data) ? data : [];
        rows = list.map((s, i) => {
          const vote = Number(s.vote);
          return {
            key: 's' + (s.id || i),
            poster: s.poster || '',
            title: (s.name || '') + (s.season ? ' 第' + s.season + '季' : ''),
            meta: [s.type || '', s.year || '', vote > 0 ? vote.toFixed(1) + ' 分' : ''].filter(Boolean).join(' · '),
            status: s.state === 'R' ? '订阅中' : (s.state === 'N' ? '新建' : (s.state || '')),
            sub: [s.total_episode ? '共 ' + s.total_episode + ' 集' : '', s.lack_episode ? '缺 ' + s.lack_episode + ' 集' : ''].filter(Boolean).join(' · '),
            progress: -1,
            actions: manage ? [{ label: '删除', act: 'ask', arg: 'delSub:' + s.id, danger: true }] : []
          };
        });
        hasMore = list.length >= FUNC_PAGE_SIZE;
      } else if (base === 'downloads') {
        const list = Array.isArray(data) ? data : [];
        rows = list.map((t, i) => {
          const paused = DL_PAUSED_STATES.indexOf(String(t.state || '').toLowerCase()) >= 0;
          const media = t.media || {};
          const cleanTitle = [media.title || t.name || t.title || '', media.season || '', media.episode || ''].filter(Boolean).join(' ').trim();
          let poster = media.image || '';
          if (!poster) {
            let best = null;
            let bestLen = 0;
            subsList.forEach((s) => {
              const sn = String(s.name || '');
              if (!sn || !s.poster) return;
              const hit = [t.name, media.title, t.title].some((x) => x && (String(x).indexOf(sn) >= 0 || sn.indexOf(String(x)) >= 0));
              if (hit && sn.length > bestLen) { best = s; bestLen = sn.length; }
            });
            poster = best ? (best.poster || '') : '';
          }
          return {
            key: 'd' + (t.hash || i),
            poster,
            title: cleanTitle || t.title || t.name || '',
            meta: [funcStateText(t.state), t.dlspeed ? '↓ ' + t.dlspeed : '', t.size ? funcFormatSize(t.size) : ''].filter(Boolean).join(' · '),
            status: t.username ? '发起人：' + t.username : '',
            sub: '',
            progress: Math.max(0, Math.min(100, Math.round(Number(t.progress) || 0))),
            paused,
            actions: manage ? [
              { label: paused ? '继续' : '暂停', act: 'toggle', arg: t.hash || '' },
              { label: '删除', act: 'ask', arg: 'delDl:' + (t.hash || ''), danger: true }
            ] : []
          };
        });
        hasMore = list.length >= FUNC_PAGE_SIZE;
      } else if (base === 'history') {
        const list = (data && data.list) || [];
        total = Number(data && data.total) || 0;
        rows = list.map((h, i) => {
          const ok = h.status === true || String(h.status).toLowerCase() === 'true';
          return {
            key: 'h' + (h.id || i),
            poster: h.image || '',
            title: (h.title || '') + (h.year ? '（' + h.year + '）' : ''),
            meta: [h.type || '', h.category || '', h.date || ''].filter(Boolean).join(' · '),
            status: ok ? '✅ 入库成功' : ('❌ ' + (h.errmsg || '入库失败')),
            sub: '',
            progress: -1,
            actions: []
          };
        });
        hasMore = list.length >= FUNC_PAGE_SIZE && page * FUNC_PAGE_SIZE < total;
      } else if (base === 'siteStatus') {
        rows = siteStatusRows((data && data.sites) || []);
        hasMore = false;
      } else if (base === 'siteKeep') {
        rows = siteKeepRows((data && data.items) || []);
        hasMore = false;
        if (data && data.running) {
          setTimeout(() => this.pollSiteAction(key, 'siteKeep', 0), 800);
        }
      } else if (base === 'siteSignin') {
        rows = signinRows((data && data.items) || []);
        hasMore = false;
        if (data && data.running) {
          setTimeout(() => this.pollSiteAction(key, 'siteSignin', 0), 800);
        }
      } else if (base === 'plugins') {
        const list = (data && data.items) || [];
        total = Number(data && data.total) || 0;
        rows = pluginRows(list);
        hasMore = list.length >= FUNC_PAGE_SIZE && page * FUNC_PAGE_SIZE < total;
      } else if (base === 'mpSettings') {
        rows = mpSettingGroupRows();
        hasMore = false;
      } else if (base === 'sysStatus') {
        rows = sysRows(data || {});
        hasMore = false;
      }
      let emptyText = '';
      if (base === 'subs') emptyText = '还没有订阅';
      else if (base === 'downloads') emptyText = '当前没有下载任务';
      else if (base === 'history') emptyText = '暂无入库记录';
      else if (base === 'siteSignin') emptyText = '还没有签到记录';
      else if (base === 'siteKeep') emptyText = '点「开始查询」现场查询保号数据';
      else if (base === 'plugins') emptyText = '没有已安装的插件';
      else if (base === 'mpSettings') emptyText = '暂无可修改的设置分组';
      else if (base === 'sysStatus') emptyText = '暂无系统状态数据';
      else emptyText = '暂无站点数据';
      this.patchFuncCard(key, (f) => {
        f.loading = false;
        f.page = page;
        f.rows = rows;
        f.hasMore = hasMore;
        f.total = total;
        f.error = rows.length ? '' : emptyText;
        if (base === 'mpSettings') {
          f.group = '';
          f.groupTitle = '';
          f.actionBtn = null;
          f.form = null;
        }
      });
    }).catch((err) => {
      this.patchFuncCard(key, (f) => {
        f.loading = false;
        f.error = (err && err.message) || '加载失败';
      });
    });
  },

  // 打开 MP 设置分组：读取该组设置及当前值
  openSettingsGroup(key, group) {
    const def = MP_SETTING_GROUPS.filter((g) => g.group === group)[0] || { group: group, title: group };
    this.patchFuncCard(key, (f) => {
      f.loading = true;
      f.error = '';
      f.form = null;
      f.confirm = null;
      f.group = group;
      f.groupTitle = def.title;
      f.actionBtn = { label: '返回分组', act: 'settingsGroups' };
      f.rows = [];
      f.hasMore = false;
      f.total = 0;
      f.page = 1;
    });
    api.request({ url: '/api/v1/system/settings/catalog?group=' + encodeURIComponent(group) + '&limit=100', timeout: 30000 })
      .then((data) => {
        const items = (data && data.settings) || [];
        const needValue = items.filter((it) => !it.sensitive && MP_SETTING_SCALAR_TYPES.indexOf(String(it.declared_type || '').toLowerCase()) >= 0);
        return Promise.all(needValue.map((it) => {
          const sk = String(it.setting_key || '');
          return api.request({ url: '/api/v1/system/setting/' + encodeURIComponent(sk), timeout: 20000 })
            .then((res) => ({ key: sk, ok: true, value: res && res.value }))
            .catch(() => ({ key: sk, ok: false }));
        })).then((vals) => {
          const map = {};
          vals.forEach((v) => { map[v.key] = v; });
          return { items: items, map: map };
        });
      })
      .then((pack) => {
        const rows = mpSettingRows(pack.items, pack.map);
        this.patchFuncCard(key, (f) => {
          f.loading = false;
          f.rows = rows;
          f.error = rows.length ? '' : '该分组没有可显示的设置';
        });
      })
      .catch((err) => {
        this.patchFuncCard(key, (f) => { f.loading = false; f.error = (err && err.message) || '读取设置失败'; });
      });
  },

  // 读取插件配置表单，渲染在插件管理卡片内（不新开板块）
  loadPluginConfig(key, pluginId) {
    if (!pluginId) return;
    this.patchFuncCard(key, (f) => { f.loading = true; f.error = ''; f.confirm = null; });
    const enc = encodeURIComponent(pluginId);
    Promise.all([
      api.request({ url: '/api/v1/plugin/form/' + enc, timeout: 30000 }).catch(() => null),
      api.request({ url: '/api/v1/plugin/' + enc, timeout: 20000 })
    ]).then((pair) => {
      const form = pair[0];
      const config = pair[1];
      if (!config || typeof config !== 'object') throw new Error('读取插件配置失败');
      const fields = buildPluginFields(form && form.conf, form && form.model, config);
      this.patchFuncCard(key, (f) => {
        f.loading = false;
        f.form = {
          mode: 'plugin',
          pluginId: pluginId,
          title: '插件设置 · ' + pluginId,
          fields: fields,
          baseConfig: config,
          error: fields.length ? '' : '该插件没有可在小程序里编辑的配置项'
        };
      });
    }).catch((err) => {
      this.patchFuncCard(key, (f) => { f.loading = false; f.error = (err && err.message) || '读取插件设置失败'; });
      wx.showToast({ title: (err && err.message) || '读取设置失败', icon: 'none' });
    });
  },

  saveMpSetting(key, settingKey, value) {
    return api.request({
      url: '/api/v1/system/setting/' + encodeURIComponent(settingKey),
      method: 'POST',
      data: JSON.stringify(value),
      timeout: 30000
    });
  },

  onFormInput(e) {
    const ds = e.currentTarget.dataset || {};
    const idx = Number(ds.idx);
    const val = (e.detail && e.detail.value !== undefined) ? e.detail.value : '';
    this.patchFuncCard(ds.msg, (f) => {
      if (f.form && f.form.fields[idx]) f.form.fields[idx].value = val;
    });
  },

  onFormSwitch(e) {
    const ds = e.currentTarget.dataset || {};
    const idx = Number(ds.idx);
    this.patchFuncCard(ds.msg, (f) => {
      if (f.form && f.form.fields[idx]) f.form.fields[idx].value = !f.form.fields[idx].value;
    });
  },

  onFormPicker(e) {
    const ds = e.currentTarget.dataset || {};
    const idx = Number(ds.idx);
    const optIdx = Number(e.detail && e.detail.value) || 0;
    this.patchFuncCard(ds.msg, (f) => {
      const field = f.form && f.form.fields[idx];
      if (!field || !field.options || !field.options[optIdx]) return;
      const opt = field.options[optIdx];
      field.value = opt.value;
      field.display = opt.label;
      field.optionIndex = optIdx;
    });
  },

  onFormOptionTap(e) {
    const ds = e.currentTarget.dataset || {};
    const idx = Number(ds.idx);
    const optIdx = Number(ds.oidx);
    this.patchFuncCard(ds.msg, (f) => {
      const field = f.form && f.form.fields[idx];
      if (!field || !field.options || !field.options[optIdx]) return;
      field.options[optIdx].checked = !field.options[optIdx].checked;
      field.value = field.options.filter((o) => o.checked).map((o) => o.value);
    });
  },

  pluginAction(key, mode, pluginId, enabled) {
    const base = '/api/v1/plugin/AgentTrustRelay/admin/plugin/';
    const url = mode === 'reload'
      ? base + 'reload?id=' + encodeURIComponent(pluginId)
      : base + 'toggle?id=' + encodeURIComponent(pluginId) + '&enabled=' + (enabled ? '1' : '0');
    this.patchFuncCard(key, (f) => { f.loading = true; f.error = ''; f.confirm = null; });
    const hit = this.data.messages.filter((m) => m.key === key && m.func)[0];
    const keepPage = (hit && hit.func && hit.func.page) || 1;
    api.request({ url, method: 'POST', timeout: 40000 })
      .then(() => {
        wx.showToast({ title: mode === 'reload' ? '已重载' : (enabled ? '已启用' : '已停用'), icon: 'success' });
        this.fetchFuncCard(key, 'plugins', keepPage);
      })
      .catch((err) => {
        this.patchFuncCard(key, (f) => { f.loading = false; f.error = (err && err.message) || '操作失败'; });
        wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
      });
  },

  // 站点签到 / 保号现场查询：启动后台任务并轮询结果
  runSiteAction(key, act) {
    const urls = {
      siteSignin: '/api/v1/plugin/AgentTrustRelay/site/signin/start',
      siteKeep: '/api/v1/plugin/AgentTrustRelay/site/keep/start'
    };
    const startUrl = urls[act] || urls.siteSignin;
    this.patchFuncCard(key, (f) => { f.loading = true; f.error = ''; });
    api.request({ url: startUrl, method: 'POST', timeout: 30000 })
      .then(() => {
        this.pollSiteAction(key, act, 0);
      })
      .catch((err) => {
        this.patchFuncCard(key, (f) => { f.loading = false; f.error = (err && err.message) || '启动失败'; });
      });
  },

  pollSiteAction(key, act, attempt) {
    const urls = {
      siteSignin: '/api/v1/plugin/AgentTrustRelay/site/signin/result',
      siteKeep: '/api/v1/plugin/AgentTrustRelay/site/keep/result'
    };
    const resultUrl = urls[act] || urls.siteSignin;
    api.request({ url: resultUrl, timeout: 30000 })
      .then((data) => {
        // 旧卡片已被新功能自动关闭时，停止继续轮询和回写
        if (!this.data.messages.some((m) => m.key === key && m.func)) return;
        const running = !!(data && data.running);
        const items = (data && data.items) || [];
        let rows = [];
        if (act === 'siteKeep') rows = siteKeepRows(items);
        else rows = signinRows(items);
        const emptyText = act === 'siteKeep' ? '暂无保号查询结果' : '暂无签到结果';
        this.patchFuncCard(key, (f) => {
          f.loading = running;
          f.rows = rows;
          f.error = (!running && !rows.length) ? emptyText : '';
        });
        if (running && attempt < 40) {
          setTimeout(() => this.pollSiteAction(key, act, attempt + 1), 1500);
        } else if (running) {
          this.patchFuncCard(key, (f) => { f.loading = false; f.error = '仍在执行中，稍后重新打开查看'; });
        }
      })
      .catch((err) => {
        this.patchFuncCard(key, (f) => { f.loading = false; f.error = (err && err.message) || '查询结果失败'; });
      });
  },

  // 功能卡片上的按钮：关闭 / 翻页 / 删除二次确认 / 下载暂停继续
  onFuncAction(e) {
    const ds = e.currentTarget.dataset || {};
    const key = ds.msg;
    const act = ds.act;
    const arg = ds.arg === undefined || ds.arg === null ? '' : String(ds.arg);
    if (!key) return;
    const hit = this.data.messages.filter((m) => m.key === key && m.func)[0];
    if (!hit) return;
    const func = hit.func;
    const busyActs = ['page', 'confirm', 'siteSignin', 'siteKeep', 'netCheck', 'pluginToggle', 'pluginReload', 'pluginConfig', 'formSave', 'settingToggle'];
    if (func.loading && busyActs.indexOf(act) >= 0) return;
    if (act === 'close') {
      const messages = this.data.messages.filter((m) => m.key !== key);
      this.setData({ messages });
      if (this.data.mode === 'basic') this.saveLocalHistory();
      return;
    }
    if (act === 'page') {
      this.fetchFuncCard(key, func.kind, Number(arg) || 1);
      return;
    }
    if (act === 'ask') {
      const pos = arg.indexOf(':');
      const type = pos >= 0 ? arg.slice(0, pos) : arg;
      const val = pos >= 0 ? arg.slice(pos + 1) : '';
      let text = '确定要执行此操作吗？';
      let okText = '确认';
      if (type === 'delSub') {
        const row = (func.rows || []).filter((r) => r.key === 's' + val)[0];
        text = '确定删除订阅《' + (row ? row.title : val) + '》？删除后不再自动追新。';
        okText = '确认删除';
      } else if (type === 'delDl') {
        const row = (func.rows || []).filter((r) => r.key === 'd' + val)[0];
        text = '确定删除下载任务《' + (row ? row.title : val) + '》？删除后任务记录也会消失。';
        okText = '确认删除';
      } else if (type === 'pluginOff') {
        const row = (func.rows || []).filter((r) => r.key === 'p' + val)[0];
        text = '停用插件《' + (row ? row.title : val) + '》？停用后它的自动化和相关功能会暂停，配置保留，可随时重新启用。';
        okText = '确认停用';
      }
      this.patchFuncCard(key, (f) => { f.confirm = { type, arg: val, text, okText }; });
      return;
    }
    if (act === 'cancel') {
      this.patchFuncCard(key, (f) => { f.confirm = null; });
      return;
    }
    if (act === 'confirm') {
      const confirm = func.confirm;
      if (!confirm) return;
      let request = null;
      if (confirm.type === 'delSub') {
        request = api.request({ url: '/api/v1/subscribe/' + confirm.arg, method: 'DELETE' });
      } else if (confirm.type === 'delDl') {
        request = api.request({ url: '/api/v1/download/' + confirm.arg, method: 'DELETE' });
      } else if (confirm.type === 'pluginOff') {
        request = api.request({ url: '/api/v1/plugin/AgentTrustRelay/admin/plugin/toggle?id=' + encodeURIComponent(confirm.arg) + '&enabled=0', method: 'POST', timeout: 40000 });
      }
      if (!request) return;
      const toastTitle = confirm.type === 'pluginOff' ? '已停用' : '已删除';
      request.then(() => {
        wx.showToast({ title: toastTitle, icon: 'success' });
        const page = func.page || 1;
        this.patchFuncCard(key, (f) => { f.confirm = null; });
        this.fetchFuncCard(key, func.kind, page);
      }).catch((err) => {
        wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
      });
      return;
    }
    if (act === 'pluginToggle') {
      const pos = arg.lastIndexOf(':');
      const pid = pos >= 0 ? arg.slice(0, pos) : arg;
      const wantOn = pos >= 0 ? arg.slice(pos + 1) === '1' : false;
      if (!pid) return;
      if (!wantOn) {
        const row = (func.rows || []).filter((r) => r.key === 'p' + pid)[0];
        const text = '停用插件《' + (row ? row.title : pid) + '》？停用后它的自动化和相关功能会暂停，配置保留，可随时重新启用。';
        this.patchFuncCard(key, (f) => { f.confirm = { type: 'pluginOff', arg: pid, text, okText: '确认停用' }; });
        return;
      }
      this.pluginAction(key, 'toggle', pid, true);
      return;
    }
    if (act === 'pluginReload') {
      if (!arg) return;
      this.pluginAction(key, 'reload', arg, false);
      return;
    }
    if (act === 'pluginConfig') {
      if (!arg) return;
      this.loadPluginConfig(key, arg);
      return;
    }
    if (act === 'settingsGroup') {
      if (!arg) return;
      this.openSettingsGroup(key, arg);
      return;
    }
    if (act === 'settingsGroups') {
      this.fetchFuncCard(key, 'mpSettings', 1);
      return;
    }
    if (act === 'settingEdit') {
      const row = (func.rows || []).filter((r) => r.settingKey === arg)[0];
      if (!row) return;
      const st = String(row.settingType || '').toLowerCase();
      const numeric = st === 'int' || st === 'integer' || st === 'float' || st === 'number';
      let val = '';
      if (!row.settingSensitive) {
        val = (row.rawValue === undefined || row.rawValue === null) ? '' : String(row.rawValue);
      }
      const hint = row.meta + (row.settingSensitive ? ' · 当前值已隐藏，请输入新值' : '');
      this.patchFuncCard(key, (f) => {
        f.confirm = null;
        f.form = {
          mode: 'setting',
          title: '修改设置',
          settingKey: row.settingKey,
          settingType: row.settingType,
          settingSensitive: !!row.settingSensitive,
          group: func.group || '',
          fields: [{
            key: 'value',
            label: row.title,
            type: numeric ? 'number' : 'text',
            hint: hint,
            placeholder: row.settingSensitive ? '输入新值' : '输入新的设置值',
            value: val
          }]
        };
      });
      return;
    }
    if (act === 'settingToggle') {
      const row = (func.rows || []).filter((r) => r.settingKey === arg)[0];
      if (!row) return;
      const next = !(row.rawValue === true);
      this.patchFuncCard(key, (f) => { f.loading = true; f.form = null; });
      this.saveMpSetting(key, row.settingKey, next).then(() => {
        wx.showToast({ title: '已保存', icon: 'success' });
        this.openSettingsGroup(key, func.group || '');
      }).catch((err) => {
        this.patchFuncCard(key, (f) => { f.loading = false; f.error = (err && err.message) || '保存失败'; });
        wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
      });
      return;
    }
    if (act === 'formCancel') {
      this.patchFuncCard(key, (f) => { f.form = null; });
      return;
    }
    if (act === 'formSave') {
      const form = func.form;
      if (!form || func.loading) return;
      if (form.mode === 'setting') {
        const field = (form.fields || [])[0] || {};
        let value = field.value;
        if (form.settingSensitive && String(value === undefined || value === null ? '' : value).trim() === '') {
          wx.showToast({ title: '请输入新值', icon: 'none' });
          return;
        }
        const st = String(form.settingType || '').toLowerCase();
        if (st === 'int' || st === 'integer' || st === 'float' || st === 'number') {
          const text = String(value === undefined || value === null ? '' : value).trim();
          const num = Number(text);
          if (text === '' || !isFinite(num)) {
            wx.showToast({ title: '请输入数字', icon: 'none' });
            return;
          }
          value = (st === 'int' || st === 'integer') ? Math.trunc(num) : num;
        } else if (st === 'bool' || st === 'boolean') {
          value = value === true || value === 'true' || value === 1 || value === '1';
        } else {
          value = value === undefined || value === null ? '' : String(value);
        }
        const group = func.group || form.group || '';
        this.patchFuncCard(key, (f) => { f.loading = true; });
        this.saveMpSetting(key, form.settingKey, value).then(() => {
          wx.showToast({ title: '已保存', icon: 'success' });
          this.openSettingsGroup(key, group);
        }).catch((err) => {
          this.patchFuncCard(key, (f) => { f.loading = false; f.error = (err && err.message) || '保存失败'; });
          wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
        });
        return;
      }
      if (form.mode === 'plugin') {
        const values = {};
        (form.fields || []).forEach((fld) => {
          let v = fld.value;
          if (fld.type === 'switch') v = !!v;
          else if (fld.type === 'number') {
            const s = String(v === undefined || v === null ? '' : v).trim();
            const n = Number(s);
            v = (s !== '' && isFinite(n)) ? n : 0;
          } else if (fld.type === 'multiselect') {
            v = Array.isArray(v) ? v : [];
          } else if (fld.type === 'select') {
            v = fld.value;
          } else {
            v = (v === undefined || v === null) ? '' : String(v);
          }
          if (fld.key) values[fld.key] = v;
        });
        const full = Object.assign({}, form.baseConfig || {}, values);
        this.patchFuncCard(key, (f) => { f.loading = true; });
        api.request({
          url: '/api/v1/plugin/' + encodeURIComponent(form.pluginId),
          method: 'PUT',
          data: full,
          timeout: 40000
        }).then(() => {
          wx.showToast({ title: '已保存', icon: 'success' });
          const page = func.page || 1;
          this.patchFuncCard(key, (f) => { f.form = null; });
          this.fetchFuncCard(key, 'plugins', page);
        }).catch((err) => {
          this.patchFuncCard(key, (f) => { f.loading = false; });
          wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
        });
        return;
      }
      return;
    }
    if (act === 'siteSignin' || act === 'siteKeep') {
      this.runSiteAction(key, act);
      return;
    }
    if (act === 'netCheck') {
      this.patchFuncCard(key, (f) => { f.loading = true; f.error = ''; });
      api.request({ url: '/api/v1/plugin/AgentTrustRelay/net/check', method: 'POST', timeout: 60000 })
        .then((data) => {
          const rows = netRows((data && data.items) || []);
          this.patchFuncCard(key, (f) => {
            f.loading = false;
            f.rows = rows;
            f.error = rows.length ? '' : '没有检测结果';
          });
        })
        .catch((err) => {
          this.patchFuncCard(key, (f) => { f.loading = false; f.error = (err && err.message) || '检测失败'; });
        });
      return;
    }
    if (act === 'toggle') {
      const hash = arg;
      if (!hash) return;
      const row = (func.rows || []).filter((r) => r.key === 'd' + hash)[0];
      const paused = !!(row && row.paused);
      const urls = paused
        ? ['/api/v1/download/start/' + hash, '/api/v1/download/stop/' + hash]
        : ['/api/v1/download/stop/' + hash, '/api/v1/download/start/' + hash];
      const request = (index) => {
        api.request({ url: urls[index], timeout: 30000 }).then(() => {
          wx.showToast({ title: paused ? '已继续' : '已暂停', icon: 'success' });
          // 乐观更新该行状态（下载器状态同步有延迟）
          const nextPaused = !paused;
          this.patchFuncCard(key, (f) => {
            (f.rows || []).forEach((r) => {
              if (r.key !== 'd' + hash) return;
              r.paused = nextPaused;
              const parts = String(r.meta || '').split(' · ');
              parts[0] = funcStateText(nextPaused ? 'paused' : 'downloading');
              r.meta = parts.join(' · ');
              (r.actions || []).forEach((a) => {
                if (a.act === 'toggle') a.label = nextPaused ? '继续' : '暂停';
              });
            });
          });
          // 稍后再刷新两次，等下载器真实状态落定
          setTimeout(() => this.fetchFuncCard(key, func.kind, func.page || 1), 1500);
          setTimeout(() => this.fetchFuncCard(key, func.kind, func.page || 1), 4000);
        }).catch((err) => {
          if (index === 0) return request(1);
          wx.showToast({ title: (err && err.message) || '操作失败', icon: 'none' });
        });
      };
      request(0);
    }
  },

  onClearChat() {
    const isAgent = this.data.mode === 'agent';
    wx.showModal({
      title: '清空聊天内容',
      content: isAgent ? '确定清空当前智能体会话吗？当前会话记录会一并删除，下一次发言将开启新会话。' : '确定清空本机保存的基础聊天内容吗？',
      confirmText: '清空',
      confirmColor: '#C0392B',
      success: (res) => {
        if (!res || !res.confirm) return;
        this.stopAgentPolling();
        this.agentLoadSeq = (this.agentLoadSeq || 0) + 1;
        this.msgSeq = 0;
        this.choiceSeq = 0;
        this.cardSeq = 0;
        this.stopNoticeTimer();
        this.setData({ inputValue: '', sending: false, loading: false, agentBusy: false, scrollIntoView: '', messages: [] }, () => {
          this.setData({ scrollIntoView: 'msg-bottom' });
        });
        if (isAgent) {
          const sid = this.sessionId;
          this.sessionId = '';
          this.sessionProcessing = false;
          this.streamAborted = true;
          this.streamDone = true;
          this.pendingUserText = '';
          try { wx.setStorageSync(this.agentClearKey(), Date.now()); } catch (e) { /* ignore */ }
          if (sid) {
            const url = '/api/v1/message/agent/sessions/' + encodeURIComponent(sid);
            api.request({ url: url + '/stop', method: 'POST', timeout: 15000 })
              .catch(() => {})
              .then(() => api.request({ url: url, method: 'DELETE', timeout: 15000 }))
              .catch(() => {});
          }
        } else {
          try { wx.removeStorageSync(this.localHistoryKey()); } catch (e) { /* ignore */ }
        }
        if (auth.getToken()) this.startNoticeTimer();
        wx.showToast({ title: '已清空', icon: 'success' });
      }
    });
  },

  onOpenAccountMenu() {
    this.setData({ accountMenuOpen: true, passwordOpen: false, pwMsg: '' });
  },

  onCloseAccountMenu() {
    this.setData({
      accountMenuOpen: false, passwordOpen: false,
      pwCurrent: '', pwNew: '', pwConfirm: '', pwMsg: '', pwSaving: false
    });
  },

  onOpenPassword() {
    this.setData({ passwordOpen: true, pwCurrent: '', pwNew: '', pwConfirm: '', pwMsg: '' });
  },

  onClosePassword() {
    this.setData({ passwordOpen: false, pwCurrent: '', pwNew: '', pwConfirm: '', pwMsg: '' });
  },

  onPwCurrentInput(e) { this.setData({ pwCurrent: e.detail.value, pwMsg: '' }); },
  onPwNewInput(e) { this.setData({ pwNew: e.detail.value, pwMsg: '' }); },
  onPwConfirmInput(e) { this.setData({ pwConfirm: e.detail.value, pwMsg: '' }); },

  onSubmitPassword() {
    if (this.data.pwSaving) return;
    const current = String(this.data.pwCurrent || '');
    const next = String(this.data.pwNew || '');
    const confirm = String(this.data.pwConfirm || '');
    if (!current) { this.setData({ pwMsg: '请输入当前密码' }); return; }
    if (!next) { this.setData({ pwMsg: '请输入新密码' }); return; }
    if (next !== confirm) { this.setData({ pwMsg: '两次输入的新密码不一致' }); return; }
    const username = String((this.data.user || {}).user_name || '');
    const body = 'username=' + encodeURIComponent(username) + '&password=' + encodeURIComponent(current);
    this.setData({ pwSaving: true, pwMsg: '' });
    const verify = () => new Promise((resolve, reject) => {
      if (relay.isRelayMode()) {
        relay.request({
          url: '/api/v1/login/access-token', method: 'POST',
          header: { 'Content-Type': 'application/x-www-form-urlencoded' },
          data: body, timeout: 30000
        }).then((res) => {
          const rb = (res && res.body) || {};
          if (res && res.statusCode === 200 && rb.access_token) resolve();
          else reject(new Error(rb.detail || rb.message || '当前密码不正确'));
        }).catch((err) => reject(new Error((err && err.message) || '网络错误')));
        return;
      }
      wx.request({
        url: config.baseUrl + '/api/v1/login/access-token', method: 'POST',
        header: { 'Content-Type': 'application/x-www-form-urlencoded' },
        data: body, timeout: 30000,
        success: (res) => {
          if (res.statusCode === 200 && res.data && res.data.access_token) resolve();
          else reject(new Error('当前密码不正确'));
        },
        fail: (err) => reject(new Error((err && err.errMsg) || '网络错误'))
      });
    });
    verify()
      .then(() => api.request({ url: '/api/v1/user/current', method: 'PUT', data: { password: next }, timeout: 30000 }))
      .then(() => {
        this.setData({
          pwSaving: false, passwordOpen: false, accountMenuOpen: false,
          pwCurrent: '', pwNew: '', pwConfirm: '', pwMsg: ''
        });
        wx.showToast({ title: '密码已修改', icon: 'success' });
      })
      .catch((err) => {
        this.setData({ pwSaving: false, pwMsg: (err && err.message) || '修改密码失败' });
      });
  },

  onSwitchAccount() {
    this.setData({ accountMenuOpen: false, passwordOpen: false });
    this.stopAgentPolling();
    if (relay.isRelayMode()) relay.clearActiveMpAuth();
    else auth.clearAuth();
    wx.reLaunch({ url: '/pages/login/login' });
  },

  onLogoutAccount() {
    this.setData({ accountMenuOpen: false, passwordOpen: false });
    this.stopAgentPolling();
    if (relay.isRelayMode()) relay.clearActiveMpAuth();
    else auth.clearAuth();
    try { wx.removeStorageSync('mp_login_remember'); } catch (e) { /* ignore */ }
    wx.reLaunch({ url: '/pages/relay/relay' });
  },

  onSwitchSite() {
    if (!relay.isRelayMode()) return;
    wx.reLaunch({ url: '/pages/relay/relay' });
  },

  onLogout() {
    this.stopNoticeTimer();
    this.stopAgentPolling();
    if (relay.isRelayMode()) {
      // 退出 MP 登录只清当前站点的 MP 凭据，回到该站点的登录页（保留已选站点）
      relay.clearActiveMpAuth();
      wx.reLaunch({ url: '/pages/login/login' });
      return;
    }
    auth.clearAuth();
    wx.reLaunch({ url: '/pages/login/login' });
  }
});
