// 共享版网关（方案 C）：微信登录 / 扫码绑定 / 端到端加密（NaCl box）RPC 与 SSE 流
// 当 config.relayBaseUrl 为空时，本模块不启用，小程序保持原来的单机直连模式。
const config = require('./config');
const auth = require('./auth');
const nacl = require('./tweetnacl');

const KEY_SESSION = 'mp_relay_session';
const KEY_SESSIONS = 'mp_relay_sessions';
const KEY_SITES = 'mp_relay_sites';
const KEY_ACTIVE = 'mp_relay_active';

const B64CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function normalizeBase(url) {
  let base = String(url || '').trim().replace(/\/+$/, '');
  if (!base) return '';
  if (!/^https:\/\//i.test(base)) throw new Error('网关地址必须使用 HTTPS');
  return base;
}

function safeBase(url) {
  try { return normalizeBase(url); } catch (e) { return ''; }
}

function defaultBase() {
  try { return normalizeBase(config.relayBaseUrl); } catch (e) { return ''; }
}

function isRelayMode() {
  // 统一版小程序始终以共享网关模式运行；未扫码/未配置默认地址时显示扫码入口
  return true;
}

function relayBase() {
  const site = currentSite();
  const b = site && site.gateway_base ? safeBase(site.gateway_base) : '';
  return b || defaultBase();
}

function gatewayBaseForSite(siteId) {
  const site = cachedSites().filter((s) => s.site_id === siteId)[0];
  return safeBase((site && site.gateway_base) || config.relayBaseUrl || '');
}

function gatewayAdminUrl(base) {
  const b = safeBase(base || relayBase());
  return b ? b + '/admin' : '';
}

function gatewayBases() {
  const set = {};
  cachedSites().forEach((s) => {
    const b = safeBase((s && s.gateway_base) || '');
    if (b) set[b] = true;
  });
  const def = defaultBase();
  if (def) set[def] = true;
  return Object.keys(set);
}

function b64encode(bytes) {
  const len = bytes.length;
  let out = '';
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += B64CHARS[(triple >> 18) & 63] + B64CHARS[(triple >> 12) & 63];
    out += i + 1 < len ? B64CHARS[(triple >> 6) & 63] : '=';
    out += i + 2 < len ? B64CHARS[triple & 63] : '=';
  }
  return out;
}

function b64decode(text) {
  const clean = String(text || '').replace(/[^A-Za-z0-9+/=]/g, '');
  const len = clean.length;
  const outLen = Math.floor((len * 3) / 4) - (clean.endsWith('==') ? 2 : (clean.endsWith('=') ? 1 : 0));
  const out = new Uint8Array(outLen);
  let o = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = B64CHARS.indexOf(clean[i]);
    const c1 = B64CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : B64CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : B64CHARS.indexOf(clean[i + 3]);
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (o < outLen) out[o++] = (triple >> 16) & 255;
    if (o < outLen) out[o++] = (triple >> 8) & 255;
    if (o < outLen) out[o++] = triple & 255;
  }
  return out;
}

function utf8Encode(str) {
  const s = String(str === undefined || str === null ? '' : str);
  const out = [];
  for (let i = 0; i < s.length; i += 1) {
    let code = s.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < s.length) {
      const next = s.charCodeAt(i + 1);
      if (next >= 0xDC00 && next <= 0xDFFF) {
        code = 0x10000 + ((code - 0xD800) << 10) + (next - 0xDC00);
        i += 1;
      }
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
    else if (code < 0x10000) out.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
    else out.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 0x3F), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
  }
  return new Uint8Array(out);
}

function utf8Decode(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  let i = 0;
  while (i < u.length) {
    const b = u[i];
    if (b < 0x80) { out += String.fromCharCode(b); i += 1; }
    else if ((b & 0xE0) === 0xC0 && i + 1 < u.length) {
      out += String.fromCharCode(((b & 0x1F) << 6) | (u[i + 1] & 0x3F)); i += 2;
    } else if ((b & 0xF0) === 0xE0 && i + 2 < u.length) {
      out += String.fromCharCode(((b & 0x0F) << 12) | ((u[i + 1] & 0x3F) << 6) | (u[i + 2] & 0x3F)); i += 3;
    } else if ((b & 0xF8) === 0xF0 && i + 3 < u.length) {
      let cp = ((b & 0x07) << 18) | ((u[i + 1] & 0x3F) << 12) | ((u[i + 2] & 0x3F) << 6) | (u[i + 3] & 0x3F);
      cp -= 0x10000;
      out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF)); i += 4;
    } else { i += 1; }
  }
  return out;
}

// ---- 安全随机数池（wx.getRandomValues 是异步的）----
let randomPool = new Uint8Array(0);
let randomPos = 0;

function ensureRandom(minBytes) {
  if (randomPool.length - randomPos >= minBytes) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const length = 512;
    const fill = (arrayBuffer) => {
      randomPool = new Uint8Array(arrayBuffer);
      randomPos = 0;
      resolve();
    };
    if (typeof wx.getRandomValues === 'function') {
      wx.getRandomValues({
        length,
        success: (res) => fill(res.randomValues),
        fail: () => reject(new Error('无法获取安全随机数'))
      });
      return;
    }
    try {
      const c = typeof crypto !== 'undefined' && crypto.getRandomValues ? crypto : null;
      if (!c) throw new Error('no rng');
      const arr = new Uint8Array(length);
      c.getRandomValues(arr);
      fill(arr.buffer);
    } catch (e) {
      reject(new Error('当前微信版本不支持安全随机数'));
    }
  });
}

function randBytes(n) {
  if (randomPool.length - randomPos < n) throw new Error('随机数池不足');
  const out = randomPool.slice(randomPos, randomPos + n);
  randomPos += n;
  return out;
}

function concatBytes(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function getStorage(key, fallback) {
  try {
    const value = wx.getStorageSync(key);
    return value === '' || value === undefined || value === null ? fallback : value;
  } catch (e) {
    return fallback;
  }
}

function setStorage(key, value) {
  try { wx.setStorageSync(key, value); } catch (e) { /* ignore */ }
}

function sessionsMap() {
  const m = getStorage(KEY_SESSIONS, {});
  return m && typeof m === 'object' ? m : {};
}

function saveSessionsMap(map) {
  setStorage(KEY_SESSIONS, map || {});
}

function sessionToken(base) {
  const b = normalizeBase(base || relayBase());
  if (b) {
    const token = sessionsMap()[b];
    if (token) return token;
  }
  // 兼容旧版单网关会话
  if (b && b === defaultBase()) return getStorage(KEY_SESSION, '') || '';
  return '';
}

function setSessionToken(base, token) {
  const b = normalizeBase(base);
  if (!b) return;
  const m = sessionsMap();
  if (token) m[b] = token; else delete m[b];
  saveSessionsMap(m);
  if (b === defaultBase()) setStorage(KEY_SESSION, token || '');
}

function cachedSites() {
  const sites = getStorage(KEY_SITES, []);
  if (!Array.isArray(sites)) return [];
  return sites.filter((s) => s && typeof s === 'object' && s.site_id);
}

function saveSites(sites) {
  setStorage(KEY_SITES, Array.isArray(sites) ? sites : []);
}

function deviceKeyRecord(siteId) {
  const rec = getStorage('mp_relay_dev_' + siteId, null);
  return rec && rec.priv && rec.device_id ? rec : null;
}

function currentSite() {
  const active = getStorage(KEY_ACTIVE, '');
  if (!active) return null;
  const site = cachedSites().filter((s) => s.site_id === active)[0];
  if (!site) return null;
  const dev = deviceKeyRecord(active);
  if (!dev) return null;
  return Object.assign({}, site, { device_id: dev.device_id });
}

// ---- HTTP 基础请求（网关会话 token）----
function relayHttp(method, path, data, options) {
  const opts = options || {};
  const base = normalizeBase(opts.base || relayBase());
  if (!base) return Promise.reject(new Error('请先扫描绑定二维码连接网关'));
  return new Promise((resolve, reject) => {
    const header = Object.assign({ 'Content-Type': 'application/json' }, opts.header || {});
    const token = opts.token || sessionToken(base);
    if (opts.useSession !== false && token) header.Authorization = 'Bearer ' + token;
    wx.request({
      url: base + path,
      method: method || 'GET',
      header,
      data,
      timeout: opts.timeout || 30000,
      success: (res) => resolve({ statusCode: res.statusCode, body: res.data }),
      fail: (err) => reject(new Error('网关网络错误：' + ((err && err.errMsg) || '请稍后重试')))
    });
  });
}

function gatewayError(res) {
  const body = res && res.body;
  const msg = body && (body.detail || body.message) || ('网关请求失败（' + ((res && res.statusCode) || '?') + '）');
  return new Error(typeof msg === 'string' ? msg : '网关请求失败');
}

function wxLoginCode() {
  return new Promise((resolve, reject) => {
    wx.login({
      success: (res) => {
        if (res && res.code) resolve(res.code);
        else reject(new Error('微信登录失败，请重试'));
      },
      fail: (err) => reject(new Error('微信登录失败：' + ((err && err.errMsg) || '请稍后重试')))
    });
  });
}

function currentMiniAppId() {
  try {
    return (wx.getAccountInfoSync().miniProgram.appId || '').trim();
  } catch (e) {
    return '';
  }
}

function normalizeSite(site, base) {
  const copy = Object.assign({}, site || {});
  if (!copy.gateway_base) copy.gateway_base = safeBase(base);
  return copy;
}

function mergeSitesForBase(base, sites) {
  const b = normalizeBase(base);
  const rest = cachedSites().filter((s) => normalizeBase(s.gateway_base || config.relayBaseUrl) !== b);
  saveSites(rest.concat((sites || []).map((s) => normalizeSite(s, b))));
}

function loginFor(base) {
  const b = normalizeBase(base);
  if (!b) return Promise.reject(new Error('请先扫描绑定二维码连接网关'));
  return wxLoginCode()
    .then((code) => relayHttp('POST', '/api/relay/auth/wx', { code, appid: currentMiniAppId() }, { useSession: false, base: b }))
    .then((res) => {
      if (res.statusCode >= 400 || !res.body || !res.body.success) throw gatewayError(res);
      const data = res.body.data || {};
      setSessionToken(b, data.token || '');
      const sites = (data.sites || []).map((s) => normalizeSite(s, b));
      mergeSitesForBase(b, sites);
      return { base: b, token: data.token || '', sites };
    });
}

function login() {
  return loginFor(relayBase());
}

function refreshSites() {
  const bases = gatewayBases();
  if (!bases.length) return Promise.resolve({ token: '', sites: cachedSites() });
  const base = relayBase() || bases[0];
  return loginFor(base).then((result) => ({ token: sessionToken(base), sites: cachedSites() }));
}

function bootstrap(onlyBases) {
  const bases = Array.isArray(onlyBases) ? onlyBases.filter(Boolean) : gatewayBases();
  if (!bases.length) {
    return Promise.resolve({ token: '', sites: cachedSites(), errors: [] });
  }
  const errors = [];
  let chain = Promise.resolve();
  bases.forEach((base) => {
    chain = chain.then(() => loginFor(base).catch((err) => { errors.push(err); }));
  });
  return chain.then(() => {
    const sites = cachedSites();
    const active = getStorage(KEY_ACTIVE, '');
    if (active && !sites.some((s) => s.site_id === active)) {
      setStorage(KEY_ACTIVE, '');
    }
    if (!sites.length && errors.length === bases.length) throw errors[0];
    return { token: sessionToken(relayBase()), sites, errors: errors.map((e) => (e && e.message) || String(e)) };
  });
}

function parseScanPayload(raw) {
  const text = String(raw || '').trim();
  let token = '';
  let base = '';
  let obj = null;
  try {
    obj = JSON.parse(text);
    token = obj && (obj.t || obj.token) || '';
    base = obj && (obj.u || obj.gateway_base) || '';
  } catch (e) {
    if (/^[A-Za-z0-9_-]{16,64}$/.test(text)) token = text;
  }
  if (!token) throw new Error('二维码内容无法识别');
  if (base) base = normalizeBase(base);
  else base = defaultBase();
  if (!base) throw new Error('二维码缺少网关地址，请更新插件后重新生成');
  return { token, gateway_base: base };
}

function ensureGatewaySession(base) {
  const b = normalizeBase(base || defaultBase());
  if (!b) return Promise.reject(new Error('二维码缺少网关地址'));
  if (sessionToken(b)) return Promise.resolve(b);
  return loginFor(b).then(() => b);
}

function pairPreview(token, base) {
  const b = normalizeBase(base || defaultBase());
  return ensureGatewaySession(b).then(() =>
    relayHttp('POST', '/api/relay/pair/info', { token }, { base: b })
  ).then((res) => {
    if (res.statusCode >= 400 || !res.body || !res.body.success) throw gatewayError(res);
    return Object.assign({ token }, res.body.data || {});
  });
}

function completePair(token, base) {
  const b = normalizeBase(base || defaultBase());
  let siteInfo = null;
  return ensureRandom(64)
    .then(() => pairPreview(token, b))
    .then((info) => {
      siteInfo = info;
      const keyPair = nacl.box.keyPair.fromSecretKey(randBytes(32));
      const deviceId = 'dev_' + Array.from(randBytes(8)).map((x) => x.toString(16).padStart(2, '0')).join('');
      const pub = b64encode(keyPair.publicKey);
      return relayHttp('POST', '/api/relay/pair/complete', {
        token,
        device_id: deviceId,
        device_pubkey: pub
      }, { base: b }).then((res) => {
        if (res.statusCode >= 400 || !res.body || !res.body.success) throw gatewayError(res);
        const data = res.body.data || {};
        setStorage('mp_relay_dev_' + data.site_id, {
          device_id: deviceId,
          priv: b64encode(keyPair.secretKey),
          pub
        });
        const site = normalizeSite(Object.assign({}, siteInfo, data), b);
        saveSites(cachedSites().filter((x) => x.site_id !== site.site_id).concat([site]));
        setStorage(KEY_ACTIVE, site.site_id);
        return loginFor(b).then(() => site).catch((err) => {
          if (data.pending_auth) return site;
          throw err;
        });
      });
    });
}

function unbindSite(siteId) {
  const sid = String(siteId || '').trim();
  if (!sid) return Promise.reject(new Error('缺少站点 ID'));
  const base = gatewayBaseForSite(sid);
  return relayHttp('POST', '/api/relay/site/unbind', { site_id: sid }, { base }).then((res) => {
    if (res.statusCode >= 400 || !res.body || !res.body.success) throw gatewayError(res);
    try { wx.removeStorageSync('mp_relay_dev_' + sid); } catch (e) { /* ignore */ }
    try { wx.removeStorageSync('mp_relay_auth_' + sid); } catch (e) { /* ignore */ }
    const sites = cachedSites().filter((s) => s.site_id !== sid);
    saveSites(sites);
    if (getStorage(KEY_ACTIVE, '') === sid) {
      setStorage(KEY_ACTIVE, '');
      auth.clearAuth();
    }
    return res.body.data || {};
  });
}

function selectSite(siteId) {
  const site = cachedSites().filter((s) => s.site_id === siteId)[0];
  if (!site) throw new Error('站点不存在');
  if (!deviceKeyRecord(siteId)) throw new Error('本机未绑定该 NAS 的密钥，请重新扫码绑定');
  setStorage(KEY_ACTIVE, siteId);
  const saved = getStorage('mp_relay_auth_' + siteId, null);
  if (saved && saved.token) auth.setAuth(saved.token, saved.user || {});
  else auth.clearAuth();
  return site;
}

function saveMpAuth(token, user) {
  const site = currentSite();
  if (!site) return;
  auth.setAuth(token, user || {});
  setStorage('mp_relay_auth_' + site.site_id, { token, user: user || {} });
}

function clearActiveMpAuth() {
  const active = getStorage(KEY_ACTIVE, '');
  if (active) {
    try { wx.removeStorageSync('mp_relay_auth_' + active); } catch (e) { /* ignore */ }
  }
  auth.clearAuth();
}

function sharedKeyFor(site, devPrivB64) {
  return nacl.box.before(b64decode(site.pubkey), b64decode(devPrivB64));
}

function encryptInner(inner, sharedKey) {
  const nonce = randBytes(24);
  const boxed = nacl.secretbox(utf8Encode(JSON.stringify(inner)), nonce, sharedKey);
  return b64encode(concatBytes(nonce, boxed));
}

function decryptBox(blob, sharedKey) {
  const raw = b64decode(blob);
  if (raw.length < 24 + 16) throw new Error('密文数据损坏');
  const nonce = raw.slice(0, 24);
  const ct = raw.slice(24);
  const opened = nacl.secretbox.open(ct, nonce, sharedKey);
  if (!opened) throw new Error('解密失败');
  return opened;
}

function buildInner(options) {
  const headers = Object.assign({ 'Content-Type': 'application/json' }, options.header || {});
  const token = auth.getToken();
  if (token && !headers.Authorization) headers.Authorization = 'Bearer ' + token;
  let bodyStr = '';
  if (typeof options.data === 'string') bodyStr = options.data;
  else if (options.data !== undefined && options.data !== null) bodyStr = JSON.stringify(options.data);
  return {
    method: String(options.method || 'GET').toUpperCase(),
    path: options.url,
    headers,
    body_b64: bodyStr ? b64encode(utf8Encode(bodyStr)) : ''
  };
}

function prepareRpc(siteId, options) {
  const site = siteId ? cachedSites().filter((s) => s.site_id === siteId)[0] : currentSite();
  if (!site) return Promise.reject(new Error('尚未选择 NAS'));
  const dev = deviceKeyRecord(site.site_id);
  if (!dev) return Promise.reject(new Error('本机未绑定该 NAS'));
  const base = normalizeBase(site.gateway_base || config.relayBaseUrl || '');
  if (!base) return Promise.reject(new Error('站点缺少网关地址，请重新扫码绑定'));
  if (!sessionToken(base)) return Promise.reject(new Error('微信登录已失效'));
  return ensureRandom(32).then(() => {
    const shared = sharedKeyFor(site, dev.priv);
    const inner = buildInner(options);
    const box = encryptInner(inner, shared);
    return { site, dev, shared, box, base };
  });
}

// 普通 RPC：返回内层 MP 响应（statusCode + body），与原生 wx.request 形状一致
function request(options, siteId) {
  return prepareRpc(siteId, options).then((ctx) => {
    return relayHttp('POST', '/api/relay/rpc/' + encodeURIComponent(ctx.site.site_id), {
      device_id: ctx.dev.device_id,
      box: ctx.box
    }, { timeout: options.timeout || 30000, base: ctx.base }).then((res) => {
      if (res.statusCode === 401) {
        // 网关会话失效：只对当前站点所属网关静默续期一次
        return loginFor(ctx.base).then(() => prepareRpc(siteId, options)).then((ctx2) => relayRpcCall(ctx2, options));
      }
      return relayRpcCall(ctx, options, res);
    });
  });
}

function relayRpcCall(ctx, options, preRes) {
  const run = (res) => {
    if (res.statusCode >= 400 || !res.body || !res.body.success) throw gatewayError(res);
    const box = res.body.data && res.body.data.box;
    if (!box) throw new Error('网关响应缺少密文');
    const plain = decryptBox(box, ctx.shared);
    const inner = JSON.parse(utf8Decode(plain));
    const bodyText = inner.body_b64 ? utf8Decode(b64decode(inner.body_b64)) : '';
    let body = bodyText;
    try { body = bodyText ? JSON.parse(bodyText) : {}; } catch (e) { body = bodyText; }
    return { statusCode: inner.status || 200, body, headers: inner.headers || {} };
  };
  if (preRes) return Promise.resolve(preRes).then(run);
  return relayHttp('POST', '/api/relay/rpc/' + encodeURIComponent(ctx.site.site_id), {
    device_id: ctx.dev.device_id,
    box: ctx.box
  }, { timeout: options.timeout || 30000, base: ctx.base }).then(run);
}

// SSE 流：NDJSON 每行 {"box": "..."}；第一段解密为 JSON 头，之后为原始 SSE 字节
function stream(options, handlers, siteId) {
  const h = handlers || {};
  let finished = false;
  let started = false;
  let lineBuffer = '';
  let task = null;
  const fail = (err) => {
    if (finished) return;
    finished = true;
    if (task && task.abort) { try { task.abort(); } catch (e) { /* ignore */ } }
    if (h.onFail) h.onFail(err instanceof Error ? err : new Error(String(err && err.message || err || '流式请求失败')));
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    if (h.onEnd) h.onEnd({ statusCode: 200 });
  };
  prepareRpc(siteId, options).then((ctx) => {
    task = wx.request({
      url: ctx.base + '/api/relay/rpc/' + encodeURIComponent(ctx.site.site_id),
      method: 'POST',
      enableChunked: true,
      timeout: options.timeout || 180000,
      header: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + sessionToken(ctx.base)
      },
      data: JSON.stringify({ device_id: ctx.dev.device_id, box: ctx.box, stream: true }),
      success: (res) => {
        if (res.statusCode === 401) {
          fail(new Error('微信会话已过期，请重新打开小程序'));
          return;
        }
        if (res.statusCode !== 200) {
          const body = res.data || {};
          fail(new Error((body && (body.detail || body.message)) || ('网关流式请求失败（' + res.statusCode + '）')));
          return;
        }
        finish();
      },
      fail: (err) => fail(new Error((err && err.errMsg) || '流式连接失败'))
    });
    if (task && task.onChunkReceived) {
      task.onChunkReceived((res) => {
        if (finished) return;
        try {
          lineBuffer += utf8Decode(new Uint8Array(res.data));
          let idx = lineBuffer.indexOf('\n');
          while (idx >= 0) {
            const line = lineBuffer.slice(0, idx).trim();
            lineBuffer = lineBuffer.slice(idx + 1);
            idx = lineBuffer.indexOf('\n');
            if (!line) continue;
            const frame = JSON.parse(line);
            if (frame.error) {
              fail(new Error(frame.error));
              return;
            }
            if (!frame.box) continue;
            const plain = decryptBox(frame.box, ctx.shared);
            if (!started) {
              started = true;
              const head = JSON.parse(utf8Decode(plain));
              if ((head.status || 200) >= 400) {
                fail(new Error('MoviePilot 返回错误（' + head.status + '）'));
                return;
              }
              if (h.onStart) h.onStart(head);
            } else if (h.onChunk) {
              h.onChunk(plain);
            }
          }
        } catch (err) {
          fail(err);
        }
      });
    }
  }).catch(fail);
}


function probeGateway(base) {
  const b = safeBase(base);
  if (!b) {
    return Promise.resolve({ base: '', online: false, error: '网关地址无效' });
  }
  return new Promise((resolve) => {
    wx.request({
      url: b + '/api/relay/healthz',
      method: 'GET',
      timeout: 4500,
      success: (res) => {
        const body = res && res.data;
        const ok = !!(res && res.statusCode === 200 && body && body.ok === true);
        resolve({
          base: b,
          online: ok,
          statusCode: res && res.statusCode,
          sites_online: Number(body && body.sites_online) || 0
        });
      },
      fail: (err) => resolve({
        base: b,
        online: false,
        error: (err && err.errMsg) || '网关不可达'
      })
    });
  });
}

function checkDevice(siteId, options) {
  const opts = options || {};
  const site = cachedSites().filter((s) => s.site_id === siteId)[0];
  if (!site) {
    return Promise.resolve({ online: false, gateway: false, reason: '本地没有该 NAS 的配对信息' });
  }
  if (!deviceKeyRecord(siteId)) {
    return Promise.resolve({ online: false, gateway: false, reason: '本机没有该 NAS 的设备密钥' });
  }
  const base = safeBase(site.gateway_base || config.relayBaseUrl || '');
  if (!base) {
    return Promise.resolve({ online: false, gateway: false, reason: '缺少网关地址' });
  }
  const gatewayPromise = opts.gatewayOnline === true
    ? Promise.resolve({ base, online: true })
    : probeGateway(base);
  return gatewayPromise.then((gw) => {
    if (!gw || !gw.online) {
      return { online: false, gateway: false, reason: '网关离线' };
    }
    return ensureGatewaySession(base)
      .then(() => request({ url: '/api/v1/system/ping', method: 'GET', timeout: opts.timeout || 8000 }, siteId))
      .then((res) => ({ online: true, gateway: true, statusCode: res && res.statusCode }))
      .catch((err) => ({
        online: false,
        gateway: true,
        reason: (err && err.message) || '设备不可达'
      }));
  });
}


// 普通 RPC 的二进制版本：只用于下载小图片/图标，不上传。
function requestRaw(options, siteId) {
  return prepareRpc(siteId, options).then((ctx) => {
    return relayHttp('POST', '/api/relay/rpc/' + encodeURIComponent(ctx.site.site_id), {
      device_id: ctx.dev.device_id,
      box: ctx.box
    }, { timeout: options.timeout || 30000, base: ctx.base }).then((res) => {
      if (res.statusCode === 401) {
        return loginFor(ctx.base).then(() => prepareRpc(siteId, options)).then((ctx2) => {
          return relayHttp('POST', '/api/relay/rpc/' + encodeURIComponent(ctx2.site.site_id), {
            device_id: ctx2.dev.device_id,
            box: ctx2.box
          }, { timeout: options.timeout || 30000, base: ctx2.base }).then((r2) => relayRpcRaw(ctx2, r2));
        });
      }
      return relayRpcRaw(ctx, res);
    });
  });
}

function relayRpcRaw(ctx, res) {
  if (res.statusCode >= 400 || !res.body || !res.body.success) throw gatewayError(res);
  const box = res.body.data && res.body.data.box;
  if (!box) throw new Error('网关响应缺少密文');
  const inner = JSON.parse(utf8Decode(decryptBox(box, ctx.shared)));
  const bytes = inner.body_b64 ? b64decode(inner.body_b64) : new Uint8Array(0);
  return { statusCode: inner.status || 200, headers: inner.headers || {}, bytes };
}

module.exports = {
  isRelayMode,
  safeBase,
  relayBase,
  gatewayBaseForSite,
  gatewayAdminUrl,
  gatewayBases,
  bootstrap,
  refreshSites,
  login,
  pairPreview,
  completePair,
  unbindSite,
  selectSite,
  currentSite,
  saveMpAuth,
  clearActiveMpAuth,
  request,
  requestRaw,
  stream,
  probeGateway,
  checkDevice,
  parseScanPayload,
  b64encode,
  b64decode,
  utf8Encode,
  utf8Decode,
  ensureRandom,
  cachedSites
};
