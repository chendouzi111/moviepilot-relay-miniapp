// 通用格式化与媒体字段归一化
const config = require('./config');
function absImage(url) {
  if (!url) return '';
  let u = String(url);
  if (u.indexOf('//') === 0) u = 'https:' + u;
  if (u.indexOf('data:') === 0 || u.indexOf('http') === 0) return u;
  if (u.charAt(0) === '/') return String((config && config.baseUrl) || '').replace(/\/+$/, '') + u;
  return u;
}
function posterOf(item) {
  if (!item) return '';
  return absImage(item.poster_path || item.poster || item.pic || item.cover || item.image || item.avatar || '');
}
function backdropOf(item) {
  if (!item) return '';
  return absImage(item.backdrop_path || item.backdrop || item.poster_path || item.poster || '');
}
function normalizeMedia(item, source) {
  const m = item || {};
  return {
    raw: m,
    media_source: m.media_source || source || '',
    media_id: String(m.media_id || m.tmdb_id || m.douban_id || m.id || ''),
    title: m.title || m.name || m.en_title || '未命名',
    original_title: m.original_title || m.en_title || '',
    year: String(m.year || (m.release_date ? String(m.release_date).slice(0, 4) : '') || ''),
    type: m.type || '电影',
    type_name: m.type || '电影',
    poster: posterOf(m),
    backdrop: backdropOf(m),
    overview: m.overview || m.description || m.desc || '',
    vote: m.vote_average || m.vote || m.rating || 0,
    genres: m.genres || m.genre || [],
    runtime: m.runtime || 0,
    release_date: m.release_date || m.first_air_date || '',
    season: m.season,
    episodes: m.episodes || [],
    cast: m.cast || m.actors || [],
    raw_id: m.id
  };
}
function safeArray(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.values(value);
  return [];
}
function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0; let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return (v >= 10 ? v.toFixed(0) : v.toFixed(1)) + ' ' + units[i];
}
function formatDate(value) {
  if (!value) return '';
  const s = String(value).replace('T', ' ');
  return s.slice(0, 16);
}
function timeAgo(value) {
  if (!value) return '';
  const t = new Date(String(value).replace(' ', 'T')).getTime();
  if (!t) return String(value).slice(0, 10);
  const diff = Math.max(0, Date.now() - t) / 1000;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
  return Math.floor(diff / 86400) + ' 天前';
}
module.exports = { absImage, posterOf, backdropOf, normalizeMedia, safeArray, formatSize, formatDate, timeAgo };
