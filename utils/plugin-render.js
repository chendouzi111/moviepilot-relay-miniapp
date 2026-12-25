// 插件 Vuetify JSON -> 小程序原生表单/页面描述（不渲染文件上传字段，不使用 WebView）
function asList(v) { return Array.isArray(v) ? v : (v ? [v] : []); }

function flattenForm(conf) {
  const fields = [];
  const alerts = [];
  function walk(nodes) {
    asList(nodes).forEach((node) => {
      if (!node || typeof node !== 'object') return;
      const comp = String(node.component || '');
      const props = node.props || {};
      if (comp === 'VAlert') {
        if (props.text) alerts.push({ type: props.type || 'info', text: String(props.text) });
      } else if (comp === 'VTextField' || comp === 'VTextarea' || comp === 'VInput') {
        const model = props.model || props.name || '';
        if (!model) return;
        const type = String(props.type || '').toLowerCase();
        if (type === 'file') return; // 上传字段不渲染
        fields.push({
          key: model, kind: comp === 'VTextarea' ? 'textarea' : 'text',
          label: props.label || model, hint: props.hint || props.placeholder || '',
          value: '', placeholder: props.placeholder || '', password: type === 'password'
        });
      } else if (comp === 'VSwitch') {
        const model = props.model || '';
        if (!model) return;
        fields.push({ key: model, kind: 'switch', label: props.label || model, hint: props.hint || '', value: false });
      } else if (comp === 'VSelect') {
        const model = props.model || '';
        if (!model) return;
        const items = asList(props.items).map((it) => {
          if (it && typeof it === 'object') return { title: String(it.title || it.text || it.label || it.value || it.name || ''), value: it.value !== undefined ? it.value : it.title };
          return { title: String(it), value: it };
        });
        fields.push({ key: model, kind: 'select', multiple: !!props.multiple, label: props.label || model, hint: props.hint || '', items: items.map((it) => Object.assign({}, it, { selected: false })), value: props.multiple ? [] : '' });
      } else if (comp === 'VSlider') {
        const model = props.model || '';
        if (!model) return;
        fields.push({ key: model, kind: 'slider', label: props.label || model, min: Number(props.min || 0), max: Number(props.max || 100), step: Number(props.step || 1), value: Number(props.min || 0) });
      }
      if (node.content) walk(node.content);
    });
  }
  walk(conf);
  return { fields, alerts };
}

function fillForm(result, model) {
  const m = model && typeof model === 'object' ? model : {};
  result.fields.forEach((f) => {
    const val = m[f.key];
    if (f.kind === 'switch') f.value = val === undefined ? false : !!val;
    else if (f.kind === 'select') {
      if (f.multiple) {
        f.value = Array.isArray(val) ? val : (val === undefined || val === null || val === '' ? [] : [val]);
        f.items = f.items.map((it) => Object.assign({}, it, { selected: f.value.indexOf(it.value) >= 0 }));
        f.selectedText = f.items.filter((it) => it.selected).map((it) => it.title).join('、');
      } else { f.value = val === undefined || val === null ? '' : val; f.selectedText = (f.items.filter((it) => it.value === f.value)[0] || {}).title || ''; }
    } else if (f.kind === 'slider') f.value = Number(val === undefined ? f.min : val);
    else if (typeof val === 'object') f.value = val === null ? '' : JSON.stringify(val);
    else f.value = val === undefined || val === null ? '' : String(val);
  });
}

function flattenPage(nodes) {
  const blocks = [];
  function pushTextBlock(comp, props) {
    const text = props.text || props.title || props.label || '';
    if (!text) return;
    blocks.push({ key: 'b' + blocks.length, type: comp === 'VAlert' ? 'alert' : 'text', text: String(text), level: props.type || props.color || 'info', title: props.title || '' });
  }
  function walk(list, depth) {
    asList(list).forEach((node) => {
      if (!node || typeof node !== 'object') return;
      const comp = String(node.component || '');
      const props = node.props || {};
      if (comp === 'VAlert') { pushTextBlock(comp, props); return; }
      if (comp === 'VCard' || comp === 'VSheet' || comp === 'VExpansionPanel') {
        if (props.title) blocks.push({ key: 'c' + blocks.length, type: 'card', title: String(props.title), text: String(props.text || props.subtitle || '') });
      }
      if (comp === 'VBtn') {
        const label = props.text || props.title || props.label || '';
        if (label) {
          const click = props.events && props.events.click;
          blocks.push({
            key: 'btn' + blocks.length, type: 'button', text: String(label),
            api: click && click.api ? String(click.api) : '', method: (click && click.method) || 'get',
            color: props.color || ''
          });
        }
      }
      if (comp === 'VImg' && (props.src || props.width)) {
        // 仅展示公网/相对图片，不处理复杂 data
        if (props.src && String(props.src).indexOf('http') === 0) blocks.push({ key: 'img' + blocks.length, type: 'image', src: String(props.src), alt: String(props.alt || '') });
      }
      if (comp === 'VTable') {
        const data = props.data || [];
        if (Array.isArray(data) && data.length) {
          blocks.push({ key: 't' + blocks.length, type: 'table', rows: data.slice(0, 100).map((r) => JSON.stringify(r)) });
        }
      } else if (comp === 'VDataTable') {
        const items = props.items || props.data || [];
        if (Array.isArray(items) && items.length) blocks.push({ key: 't' + blocks.length, type: 'table', rows: items.slice(0, 100).map((r) => JSON.stringify(r)) });
      } else if (props.text && comp !== 'VAlert') {
        pushTextBlock(comp, props);
      }
      if (node.content && depth < 8) walk(node.content, depth + 1);
    });
  }
  walk(nodes, 0);
  return blocks;
}
module.exports = { flattenForm, fillForm, flattenPage, asList };
