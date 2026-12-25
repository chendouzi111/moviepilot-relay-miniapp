// 通用 SSE 解析：先按字节缓冲，找到帧边界后再 UTF-8 解码，避免中文在 chunk 边界被截断。
const utf8 = require('./utf8');
const decoders = {};

function utf8DecodeBytes(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  // 使用纯 JS 的 UTF-8 解码，支持跨 chunk 拼接后的完整字节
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

function concat(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0); out.set(b, a.length);
  return out;
}

function createParser(handlers) {
  const h = handlers || {};
  let buffer = new Uint8Array(0);
  let eventName = 'message';
  let dataLines = [];
  function emit() {
    if (!dataLines.length) return;
    const data = dataLines.join('\n');
    dataLines = [];
    const name = eventName || 'message';
    eventName = 'message';
    if (h.onEvent) h.onEvent(name, data);
    if (name === 'message' && h.onMessage) {
      let parsed = data;
      try { parsed = JSON.parse(data); } catch (e) { /* keep text */ }
      h.onMessage(parsed, data);
    } else if (h['on_' + name]) {
      h['on_' + name](data);
    }
  }
  function feed(chunk) {
    const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    buffer = concat(buffer, bytes);
    // 只按 0x0A 分出完整的行；SSE 帧以空行结束
    let line = [];
    let i = 0;
    const lines = [];
    for (; i < buffer.length; i += 1) {
      if (buffer[i] === 0x0A) {
        let end = line.length;
        if (end > 0 && line[end - 1] === 0x0D) end -= 1;
        lines.push(utf8DecodeBytes(new Uint8Array(line.slice(0, end))));
        line = [];
      } else {
        line.push(buffer[i]);
      }
    }
    buffer = new Uint8Array(line);
    lines.forEach((ln) => {
      if (ln === '') { emit(); return; }
      if (ln.charAt(0) === ':') return;
      const idx = ln.indexOf(':');
      const field = idx < 0 ? ln : ln.slice(0, idx);
      let value = idx < 0 ? '' : ln.slice(idx + 1);
      if (value.charAt(0) === ' ') value = value.slice(1);
      if (field === 'event') eventName = value || 'message';
      else if (field === 'data') dataLines.push(value);
      else if (field === 'id' && h.onId) h.onId(value);
    });
  }
  function reset() { buffer = new Uint8Array(0); eventName = 'message'; dataLines = []; }
  function end() { if (buffer.length) feed(new Uint8Array([10])); emit(); }
  return { feed, reset, end };
}

module.exports = { createParser, utf8DecodeBytes };
