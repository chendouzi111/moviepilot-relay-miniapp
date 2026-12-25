// 插件 Vuetify JSON -> 小程序原生表单/页面描述（不渲染文件上传字段，不使用 WebView）
function asList(v) { return Array.isArray(v) ? v : (v ? [v] : []); }
function truth(v) { return v === true || v === 1 || v === '1' || v === 'true'; }
function showExpr(props) {
  const raw = props && (props['v-show'] !== undefined ? props['v-show'] : (props.show !== undefined ? props.show : props.visible));
  if (raw === undefined || raw === null || raw === true || raw === 'true') return '';
  if (raw === false || raw === 'false') return 'false';
  return String(raw || '').trim();
}
function expressionOk(expr, model) {
  if (!expr) return true;
  const m = model || {};
  if (expr === 'false') return false;
  const e = expr.trim();
  if (/^[!A-Za-z_$][\w$]*$/.test(e)) {
    const neg = e.charAt(0) === '!';
    const key = neg ? e.slice(1) : e;
    const val = truth(m[key]);
    return neg ? !val : val;
  }
  const cmp = /^([A-Za-z_$][\w$]*)\s*(===|==|!==|!=)\s*(.+)$/.exec(e);
  if (cmp) {
    const val = m[cmp[1]];
    let want = cmp[3].trim();
    if ((want.startsWith("'") && want.endsWith("'")) || (want.startsWith('"') && want.endsWith('"'))) want = want.slice(1, -1);
    if (want === 'true') want = true;
    if (want === 'false') want = false;
    const eq = String(val) === String(want);
    return cmp[2] === '===' || cmp[2] === '==' ? eq : !eq;
  }
  if (e.indexOf('&&') >= 0) return e.split('&&').every((x) => expressionOk(x, m));
  if (e.indexOf('||') >= 0) return e.split('||').some((x) => expressionOk(x, m));
  return true; // 不支持的复杂表达式默认显示，避免字段缺失
}
function optionItems(raw) {
  return asList(raw).map((it) => {
    if (it && typeof it === 'object') return { title: String(it.title || it.text || it.label || it.value || it.name || ''), value: it.value !== undefined ? it.value : it.title };
    return { title: String(it), value: it };
  });
}
function flattenForm(conf) {
  const fields = [];
  const alerts = [];
  function addText(model, props, comp) {
    const type = String(props.type || '').toLowerCase();
    if (type === 'file') return; // 上传字段不渲染
    fields.push({
      key: model, kind: (comp === 'VTextarea' || type === 'textarea') ? 'textarea' : 'text',
      label: props.label || props.title || model, hint: props.hint || props['persistent-hint'] || '',
      value: '', placeholder: props.placeholder || '', password: type === 'password', inputType: type === 'number' ? 'number' : 'text',
      showIf: showExpr(props)
    });
  }
  function addSelect(model, props, kind) {
    const items = optionItems(props.items || props.options || []);
    fields.push({
      key: model, kind: 'select', multiple: !!props.multiple, label: props.label || props.title || model,
      hint: props.hint || '', items: items.map((it) => Object.assign({}, it, { selected: false })),
      value: props.multiple ? [] : '', showIf: showExpr(props), allowCustom: kind === 'combobox' || kind === 'autocomplete' || !!props.tags
    });
  }
  function walk(nodes) {
    asList(nodes).forEach((node) => {
      if (!node || typeof node !== 'object') return;
      const comp = String(node.component || '');
      const props = node.props || {};
      if (comp === 'VAlert') {
        if (props.text) alerts.push({ type: props.type || 'info', text: String(props.text) });
      } else if (comp === 'VTextField' || comp === 'VTextarea' || comp === 'VInput') {
        const model = props.model || props.name || '';
        if (model) addText(model, props, comp);
      } else if (comp === 'VSwitch' || comp === 'VCheckbox') {
        const model = props.model || '';
        if (model) fields.push({ key: model, kind: 'switch', label: props.label || props.title || model, hint: props.hint || '', value: false, showIf: showExpr(props) });
      } else if (comp === 'VSelect' || comp === 'VRadioGroup') {
        const model = props.model || '';
        if (model) addSelect(model, props, 'select');
      } else if (comp === 'VCombobox' || comp === 'VAutocomplete') {
        const model = props.model || '';
        if (!model) return;
        if (props.multiple) {
          fields.push({ key: model, kind: 'tags', label: props.label || props.title || model, hint: props.hint || '', value: '', placeholder: props.placeholder || '多个值用逗号分隔', showIf: showExpr(props), items: optionItems(props.items || props.options || []) });
        } else {
          addSelect(model, props, comp.toLowerCase());
          const f = fields[fields.length - 1];
          if (!f.items.length) { fields.pop(); addText(model, props, 'VTextField'); fields[fields.length - 1].hint = props.hint || '可手动输入'; }
        }
      } else if (comp === 'VCronField' || comp === 'VDatePicker' || comp === 'VColorPicker' || comp === 'VTimePicker') {
        const model = props.model || '';
        if (model) {
          const p2 = Object.assign({}, props, { label: props.label || ({ VCronField: 'Cron 表达式', VDatePicker: '日期', VColorPicker: '颜色', VTimePicker: '时间' })[comp] });
          addText(model, p2, 'VTextField');
          fields[fields.length - 1].hint = props.hint || (comp === 'VColorPicker' ? '如 #9E7AF5' : (comp === 'VCronField' ? '如 0 8 * * *' : ''));
        }
      } else if (comp === 'VSlider' || comp === 'VRangeSlider') {
        const model = props.model || '';
        if (model) fields.push({ key: model, kind: 'slider', label: props.label || model, min: Number(props.min !== undefined ? props.min : 0), max: Number(props.max !== undefined ? props.max : 100), step: Number(props.step || 1), value: Number(props.min || 0), showIf: showExpr(props) });
      } else if (comp === 'VFileInput') {
        // 上传类字段明确不渲染
      }
      if (node.content) walk(node.content);
    });
  }
  walk(conf);
  return { fields, alerts };
}

function normalizeSelectValue(f, val) {
  if (f.multiple) {
    const arr = Array.isArray(val) ? val.slice() : (val === undefined || val === null || val === '' ? [] : [val]);
    return arr;
  }
  return val === undefined || val === null ? '' : val;
}
function refreshField(f, model) {
  const val = model[f.key];
  f.visible = f.showIf ? expressionOk(f.showIf, model) : true;
  if (f.kind === 'switch') f.value = val === undefined ? false : truth(val);
  else if (f.kind === 'select') {
    if (f.multiple) {
      f.value = normalizeSelectValue(f, val);
      f.extraText = f.value.filter((v) => !f.items.some((it) => String(it.value) === String(v))).join(', ');
      f.items = f.items.map((it) => Object.assign({}, it, { selected: f.value.some((v) => String(v) === String(it.value)) }));
      f.selectedText = f.items.filter((it) => it.selected).map((it) => it.title).concat(f.extraText ? [f.extraText] : []).join('、');
    } else {
      f.value = normalizeSelectValue(f, val);
      const hit = f.items.filter((it) => String(it.value) === String(f.value))[0];
      f.items = f.items.map((it) => Object.assign({}, it, { selected: !!hit && it.value === hit.value }));
      f.selectedText = hit ? hit.title : (f.allowCustom && f.value !== '' ? String(f.value) : '');
      f.extraText = hit ? '' : String(f.value || '');
    }
  } else if (f.kind === 'slider') f.value = Number(val === undefined ? f.min : val);
  else if (f.kind === 'tags') f.value = Array.isArray(val) ? val.join(', ') : (val === undefined || val === null ? '' : String(val));
  else if (typeof val === 'object') f.value = val === null ? '' : JSON.stringify(val);
  else f.value = val === undefined || val === null ? '' : String(val);
  return f;
}
function fillForm(result, model) {
  const m = model && typeof model === 'object' ? model : {};
  result.fields.forEach((f) => {
    if (f.kind === 'tags' && f.items) f.items = f.items.map((it) => Object.assign({}, it, { selected: false }));
    refreshField(f, m);
  });
  return result;
}
function refreshVisibility(result, model) {
  (result.fields || []).forEach((f) => refreshField(f, model || {}));
}
function formFromModel(model) {
  const m = model && typeof model === 'object' ? model : {};
  const fields = [];
  Object.keys(m).forEach((key) => {
    if (key === 'enabled') return; // enabled 开关由插件列表控制
    const val = m[key];
    if (val === true || val === false) {
      fields.push({ key, kind: 'switch', label: key, hint: '', value: val, showIf: '' });
    } else if (typeof val === 'number') {
      fields.push({ key, kind: 'text', label: key, hint: '', value: String(val), placeholder: '', inputType: 'number', showIf: '' });
    } else if (val && typeof val === 'object') {
      fields.push({ key, kind: 'textarea', label: key, hint: 'JSON 格式', value: JSON.stringify(val, null, 2), placeholder: '', showIf: '' });
    } else {
      fields.push({ key, kind: 'text', label: key, hint: '', value: val === undefined || val === null ? '' : String(val), placeholder: '', showIf: '' });
    }
  });
  return { fields, alerts: [] };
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
module.exports = { flattenForm, fillForm, refreshVisibility, formFromModel, flattenPage, asList, expressionOk };
