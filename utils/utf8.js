// 增量 UTF-8 解码器：处理流式分片把中文字符截断的情况
function codePointToString(cp) {
  if (cp <= 0xFFFF) return String.fromCharCode(cp);
  cp -= 0x10000;
  return String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
}

function decodeBytes(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i];
    let cp = 0;
    if (b0 < 0x80) {
      cp = b0;
      i += 1;
    } else if (b0 >= 0xC0 && b0 < 0xE0) {
      cp = ((b0 & 0x1F) << 6) | (bytes[i + 1] & 0x3F);
      i += 2;
    } else if (b0 >= 0xE0 && b0 < 0xF0) {
      cp = ((b0 & 0x0F) << 12) | ((bytes[i + 1] & 0x3F) << 6) | (bytes[i + 2] & 0x3F);
      i += 3;
    } else if (b0 >= 0xF0) {
      cp = ((b0 & 0x07) << 18) | ((bytes[i + 1] & 0x3F) << 12) | ((bytes[i + 2] & 0x3F) << 6) | (bytes[i + 3] & 0x3F);
      i += 4;
    } else {
      cp = 0xFFFD;
      i += 1;
    }
    out += codePointToString(cp);
  }
  return out;
}

class Utf8Stream {
  constructor() {
    this.pending = new Uint8Array(0);
  }

  push(arrayBuffer) {
    const chunk = new Uint8Array(arrayBuffer);
    let bytes = chunk;
    if (this.pending.length) {
      const merged = new Uint8Array(this.pending.length + chunk.length);
      merged.set(this.pending, 0);
      merged.set(chunk, this.pending.length);
      bytes = merged;
    }
    // 找出末尾不完整的 UTF-8 序列并将其留到下一次解码
    let end = bytes.length;
    let i = bytes.length - 1;
    while (i >= 0 && (bytes[i] & 0xC0) === 0x80) i -= 1;
    if (i >= 0) {
      const lead = bytes[i];
      let need = 1;
      if (lead >= 0xF0) need = 4;
      else if (lead >= 0xE0) need = 3;
      else if (lead >= 0xC0) need = 2;
      if (bytes.length - i < need) end = i;
    }
    this.pending = bytes.slice(end);
    if (end === 0) return '';
    return decodeBytes(bytes.subarray(0, end));
  }
}

module.exports = { Utf8Stream };
