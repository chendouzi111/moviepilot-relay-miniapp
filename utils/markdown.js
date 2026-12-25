// 轻量 Markdown -> rich-text HTML（无外部依赖，覆盖助手常用格式）
function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function inline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, '<code class="md-code">$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a class="md-link" href="$2">$1</a>');
  t = t.replace(/(https?:\/\/[^\s<]+)/g, '<a class="md-link" href="$1">$1</a>');
  return t;
}
function toHtml(md) {
  const text = String(md || '').replace(/\r\n/g, '\n');
  if (!text.trim()) return '';
  const out = [];
  const fence = /```([\s\S]*?)```/g;
  const parts = text.split(fence);
  function block(seg, isCode) {
    if (isCode) { out.push('<pre class="md-pre"><code>' + esc(seg.replace(/^\w*\n/, '')) + '</code></pre>'); return; }
    const lines = seg.split('\n');
    let inList = false;
    const flush = () => { if (inList) { out.push('</ul>'); inList = false; } };
    lines.forEach((line) => {
      const raw = line;
      if (!raw.trim()) { flush(); out.push('<div class="md-gap"></div>'); return; }
      const h = /^(#{1,4})\s+(.*)$/.exec(raw);
      if (h) { flush(); out.push('<div class="md-h">' + inline(h[2]) + '</div>'); return; }
      const li = /^\s*[-*•]\s+(.*)$/.exec(raw);
      if (li) { if (!inList) { out.push('<ul class="md-ul">'); inList = true; } out.push('<li>' + inline(li[1]) + '</li>'); return; }
      const ol = /^\s*(\d+)[.、)]\s+(.*)$/.exec(raw);
      if (ol) { flush(); out.push('<div class="md-ol"><span class="md-num">' + ol[1] + '.</span> ' + inline(ol[2]) + '</div>'); return; }
      const quote = /^>\s?(.*)$/.exec(raw);
      if (quote) { flush(); out.push('<div class="md-quote">' + inline(quote[1]) + '</div>'); return; }
      if (/^\s*(---|\*\*\*)\s*$/.test(raw)) { flush(); out.push('<div class="md-hr"></div>'); return; }
      flush(); out.push('<div class="md-p">' + inline(raw) + '</div>');
    });
    flush();
  }
  for (let i = 0; i < parts.length; i++) block(parts[i], i % 2 === 1);
  return out.join('');
}
module.exports = { toHtml, esc };
