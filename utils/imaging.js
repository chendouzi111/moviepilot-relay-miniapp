// 小图（头像、站点图标、插件小图标）落盘缓存；只读取/下载，不提供上传
const api = require('./api');
const crypto = require('./hash');
const INDEX_KEY = 'mp_img_cache_index_v1';
const MAX_ITEMS = 30;

function indexPath() {
  return wx.env.USER_DATA_PATH + '/imgcache';
}
function loadIndex() {
  try {
    const idx = wx.getStorageSync(INDEX_KEY);
    return Array.isArray(idx) ? idx : [];
  } catch (e) { return []; }
}
function saveIndex(idx) {
  try { wx.setStorageSync(INDEX_KEY, idx.slice(0, MAX_ITEMS)); } catch (e) { /* ignore */ }
}
function clear() {
  try {
    const fs = wx.getFileSystemManager();
    const idx = loadIndex();
    idx.forEach((it) => { try { fs.unlinkSync(indexPath() + '/' + it.file); } catch (e) { /* ignore */ } });
    saveIndex([]);
  } catch (e) { /* ignore */ }
}
function ensureDir() {
  return new Promise((resolve) => {
    const fs = wx.getFileSystemManager();
    fs.access({ path: indexPath(), success: () => resolve(true), fail: () => {
      try { fs.mkdirSync(indexPath(), true); } catch (e) { /* ignore */ }
      resolve(true);
    } });
  });
}
function getCached(url) {
  const hash = crypto.md5(String(url));
  const idx = loadIndex();
  const found = idx.filter((it) => it.key === hash)[0];
  if (!found) return '';
  try {
    wx.getFileSystemManager().accessSync(indexPath() + '/' + found.file);
    // 更新 LRU 位置
    const next = idx.filter((it) => it.key !== hash).concat([found]);
    saveIndex(next);
    return indexPath() + '/' + found.file;
  } catch (e) { return ''; }
}
function cacheUrl(url, options) {
  const key = String(url || '');
  if (!key) return Promise.resolve('');
  const cached = getCached(key);
  if (cached) return Promise.resolve(cached);
  return ensureDir().then(() => api.requestRaw(Object.assign({ url: key, method: 'GET', timeout: 20000 }, options || {}))).then((res) => {
    if (!res.bytes || !res.bytes.length) return '';
    const hash = crypto.md5(key);
    const file = hash + '.bin';
    const full = indexPath() + '/' + file;
    const ab = res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength);
    return new Promise((resolve) => {
      wx.getFileSystemManager().writeFile({
        filePath: full, data: ab, success: () => {
          const idx = loadIndex().filter((it) => it.key !== hash);
          idx.push({ key: hash, file, url: key, at: Date.now() });
          saveIndex(idx);
          idx.slice(MAX_ITEMS).forEach((it) => { try { wx.getFileSystemManager().unlinkSync(indexPath() + '/' + it.file); } catch (e) { /* ignore */ } });
          resolve(full);
        }, fail: () => resolve('')
      });
    });
  }).catch(() => '');
}
module.exports = { cacheUrl, getCached, clear };
