// Row editor behind three admin pages (#82): home-page.html (systems, atlas_systems), body-map.html (atlas_content kind body_spot)
// and settings.html (kind site). Each page names its kind on <body data-kind>. Basics topics are modules now (modules.html).
// Deep links: home-page.html?system=<id>, body-map.html?spot=<id>, settings.html?key=<id>. (Was admin/content.html.) The edit form is generated from the shape of the rows:
// text, long text, numbers, lists (one per line), pairs ("slide id | name" per line) and anything else as JSON.
// Body spots also get a click-to-place picker on the same 200x420 figure as wireframe/body.html.
Admin.content = (() => {
  const { $, esc, icons, ok, say, inline, visSwitch } = Admin;
  const LONG = new Set(['intro', 'lede', 'note', 'description', 'summary']);
  const NAMES = { system: 'system', basics_topic: 'basics topic', body_spot: 'body spot', site: 'setting' };
  const TEMPLATES = { basics_topic: { id: '', title: '', lede: '', types: [], see: [] },
    body_spot: { id: '', x: 100, y: 200, label: '', organ: '', slide: '' }, site: { id: '', title: '', value: '' } };
  const PREVIEW = { system: () => '../wireframe/home.html?backend=supabase', basics_topic: id => `../wireframe/basics.html?backend=supabase#${encodeURIComponent(id)}`,
    body_spot: () => '../wireframe/body.html?backend=supabase', site: () => '../wireframe/home.html?backend=supabase' };
  // what each row shows on, for the "Shows on" line once one is open
  const SHOWS = { system: id => [[['Home', 'home.html#systems'], ['its system page', `system.html?system=${id}`]], `system.html?system=${id}`],
    body_spot: () => [[['Body map', 'body.html']], 'body.html'], site: () => [[['Every page', 'home.html']], 'home.html'] };
  let G = null, ED = false, kit = null, tab = 'system', items = [], slides = [], cur = null, plan = [], sortList = null;

  // ---- form generated from the JSON shape ----
  function typeOf(k, v){
    if (k === 'slide') return 'slide';
    if (k === 'see') return 'pairs';   // basics: [[slide id, name], ...]
    if (typeof v === 'number') return 'number';
    if (typeof v === 'boolean') return 'bool';
    if (Array.isArray(v)) return v.every(x => typeof x === 'string') ? 'lines'
      : v.every(x => Array.isArray(x) && x.every(y => typeof y === 'string')) ? 'pairs' : 'json';
    if (v == null || typeof v === 'string') return LONG.has(k) || String(v || '').length > 90 ? 'text' : 'string';
    return 'json';
  }
  // one plan per kind, from every row: a key's type comes from the first row where it has a value
  function planFor(rows){
    const keys = [], seen = {};
    rows.forEach(r => Object.keys(r).forEach(k => { if (!keys.includes(k)) keys.push(k);
      const v = r[k], empty = v == null || v === '' || (Array.isArray(v) && !v.length);
      if (!seen[k] || (seen[k].empty && !empty)) seen[k] = { t: typeOf(k, v), empty }; }));
    return keys.map(k => [k, seen[k].t]);
  }
  const label = k => (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, ' ');
  const HINT = { lines: ' (one per line)', pairs: ' (one per line: slide id | name)', json: ' (JSON)', text: '' };
  function control(k, t, v, isNew){
    const ro = k === 'id' && !isNew ? ' readonly title="The id is part of the key; make a new one to change it"' : '';
    if (t === 'number') return `<input type="number" data-k="${k}" step="any" value="${v == null ? '' : esc(v)}">`;
    if (t === 'bool') return `<input type="checkbox" data-k="${k}"${v ? ' checked' : ''}>`;
    if (t === 'text') return `<textarea data-k="${k}" rows="4">${esc(v)}</textarea>`;
    if (t === 'lines') return `<textarea data-k="${k}" rows="5">${esc((v || []).join('\n'))}</textarea>`;
    if (t === 'pairs') return `<textarea data-k="${k}" rows="3">${esc((v || []).map(p => p.join(' | ')).join('\n'))}</textarea>`;
    if (t === 'json') return `<textarea data-k="${k}" rows="4" style="font-family:ui-monospace,Menlo,monospace">${esc(JSON.stringify(v, null, 2))}</textarea>`;
    if (t === 'slide') return `<select data-k="${k}"><option value="">(no slide)</option>${slides.map(s => `<option value="${esc(s.id)}"${s.id === v ? ' selected' : ''}>${esc(s.title || s.id)}</option>`).join('')}${v && !slides.some(s => s.id === v) ? `<option selected value="${esc(v)}">${esc(v)} (missing)</option>` : ''}</select>`;
    return `<input type="text" data-k="${k}" value="${esc(v)}"${ro}>`;
  }
  const fieldsHtml = (obj, isNew) => plan.map(([k, t]) => `<label class="f"><span>${label(k)}${HINT[t] || ''}</span>${control(k, t, obj[k], isNew)}</label>`).join('');
  function readFields(base){
    const out = JSON.parse(JSON.stringify(base));
    for (const [k, t] of plan) {
      const el = $('fields').querySelector(`[data-k="${k}"]`); if (!el) continue;
      const v = el.value;
      if (t === 'number') out[k] = v === '' ? null : +v;
      else if (t === 'bool') out[k] = el.checked;
      else if (t === 'lines') out[k] = v.split('\n').map(x => x.trim()).filter(Boolean);
      else if (t === 'pairs') out[k] = v.split('\n').map(x => x.trim()).filter(Boolean).map(x => x.split('|').map(y => y.trim()));
      else if (t === 'json') { try { out[k] = JSON.parse(v); } catch (e) { throw new Error(`${label(k)} is not valid JSON: ${e.message}`); } }
      else if (k === 'intro' || k === 'year') out[k] = v.trim() || null;
      else out[k] = v.trim();
    }
    return out;
  }

  // ---- rows: { key, name, visible, sort, obj } where obj is what the form edits ----
  const TABLE = () => tab === 'system' ? ['atlas_systems', 'id'] : ['atlas_content', 'key'];
  async function load(){
    if (tab === 'system') {
      const rows = ok(await G.c.from('atlas_systems').select('id, title, year, sort, intro, visible').order('sort'));
      items = rows.map(r => ({ key: r.id, name: r.title, sub: r.year, visible: r.visible, sort: r.sort, obj: { id: r.id, title: r.title, year: r.year, intro: r.intro } }));
    } else {
      const rows = ok(await G.c.from('atlas_content').select('key, kind, data, sort, visible').eq('kind', tab).order('sort'));
      items = rows.map(r => ({ key: r.key, name: (r.data && (r.data.title || r.data.label)) || r.key, sub: r.data && r.data.id, visible: r.visible, sort: r.sort, obj: r.data || {} }));
    }
    plan = planFor(items.length ? items.map(i => i.obj) : [tab === 'system' ? { id: '', title: '', year: '', intro: '' } : TEMPLATES[tab]]);
    renderList();
  }
  function renderList(){
    $('items').innerHTML = items.length ? items.map(i => `<li data-key="${esc(i.key)}"${cur && cur.key === i.key ? ' class="on"' : ''}>
      ${ED ? '<span class="handle" title="Drag to reorder"><i data-lucide="grip-vertical"></i></span>' : ''}<span class="grow"><b>${esc(i.name)}</b><span class="note">${esc(i.sub || '')}</span></span>
      ${visSwitch(i.visible, { disabled: !ED, short: true })}</li>`).join('')
      : `<li class="empty">No ${NAMES[tab]}s yet.</li>`;
    $('items').querySelectorAll('li[data-key]').forEach(li => li.onclick = e => { if (!e.target.closest('label, .handle')) open(li.dataset.key); });
    $('items').querySelectorAll('[data-act="visible"]').forEach(el => el.onchange = () => setVisible(el.closest('li').dataset.key, el.checked, el));
    if (sortList) sortList.destroy();
    sortList = ED && window.Sortable ? new Sortable($('items'), { handle: '.handle', animation: 120, onEnd: reorder }) : null;
    icons();
  }
  async function setVisible(key, on, el){
    const [table, col] = TABLE();
    try {
      const rows = ok(await G.c.from(table).update({ visible: on }).eq(col, key).select(col));
      if (!rows || !rows.length) throw new Error('nothing changed (editors only)');
      items.find(i => i.key === key).visible = on; renderList(); say(`${on ? 'Visible to students' : 'Hidden from students'}: ${items.find(i => i.key === key).name}.`, 'ok');
    } catch (e) { el.checked = !on; say('Could not change visibility: ' + e.message, 'err'); }
  }
  async function reorder(){
    const [table, col] = TABLE(), keys = [...$('items').querySelectorAll('li[data-key]')].map(li => li.dataset.key);
    try {
      for (const [n, key] of keys.entries()) { const i = items.find(x => x.key === key);
        if (i.sort !== n + 1) { ok(await G.c.from(table).update({ sort: n + 1 }).eq(col, key).select(col)); i.sort = n + 1; } }
      items.sort((a, b) => a.sort - b.sort); say('Order saved.', 'ok');
    } catch (e) { say('Could not save the order: ' + e.message, 'err'); await load(); }
  }

  // ---- the open row ----
  function fill(item){
    cur = item; const isNew = !item.key;
    $('pickHint').classList.add('hidden'); $('fields').classList.remove('hidden');
    const body = tab === 'body_spot';
    $('picker').classList.toggle('hidden', !body);
    $(body ? 'gen2' : 'gen').innerHTML = fieldsHtml(item.obj, isNew); $(body ? 'gen' : 'gen2').innerHTML = '';
    $('del').classList.toggle('hidden', isNew || tab === 'system' || !ED);
    $('preview').href = PREVIEW[tab](item.obj.id || ''); $('preview').classList.toggle('hidden', isNew);
    if (!isNew && SHOWS[tab]) { const x = SHOWS[tab](item.obj.id || ''); Admin.showsOn(x[0], x[1]); if (tab === 'system') Admin.setSystem(item.obj.id); }
    inline($('saveMsg'), ''); if (body) drawSpots(); renderList();
    if (!ED) Admin.readOnly($('fields'));
    kit.set(isNew && ED);
  }
  function open(key){
    if (cur && cur.key === key) return;
    if (!kit.confirmLeave()) return;
    fill(items.find(i => i.key === key));
  }
  function drawSpots(){
    const v = k => { const el = $('fields').querySelector(`[data-k="${k}"]`); return el ? +el.value : null; };
    $('spots').innerHTML = items.filter(i => i !== cur).map(i => `<circle class="spot" cx="${+i.obj.x || 0}" cy="${+i.obj.y || 0}" r="6"><title>${esc(i.name)}</title></circle>`).join('')
      + `<circle class="spot on" id="curSpot" cx="${v('x') || 0}" cy="${v('y') || 0}" r="8"></circle>`;
  }
  function place(e){
    if (!ED || !cur) return;
    const svg = $('body'), pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    const x = $('fields').querySelector('[data-k="x"]'), y = $('fields').querySelector('[data-k="y"]'); if (!x || !y) return;
    x.value = Math.round(Math.max(0, Math.min(200, p.x))); y.value = Math.round(Math.max(0, Math.min(420, p.y)));
    drawSpots(); kit.set(true);
  }

  async function save(){
    let obj;
    try { obj = readFields(cur.obj); } catch (e) { inline($('saveMsg'), e.message); return; }
    const isNew = !cur.key, id = String(obj.id || '').trim();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) { inline($('saveMsg'), 'The id must be lowercase letters, numbers and hyphens, like lymph-nodes.'); return; }
    const next = Math.max(0, ...items.map(i => i.sort || 0)) + 1;
    inline($('saveMsg'), 'Saving...', '');
    try {
      let key = cur.key;
      if (tab === 'system') {
        if (!obj.title) throw new Error('A system needs a title.');
        if (isNew) { ok(await G.c.from('atlas_systems').insert({ id, title: obj.title, year: obj.year, intro: obj.intro, sort: next, visible: false }).select('id')); key = id; }
        else if (!(ok(await G.c.from('atlas_systems').update({ title: obj.title, year: obj.year, intro: obj.intro }).eq('id', key).select('id')) || []).length)
          throw new Error('nothing changed (editors only)');
      } else {
        if (isNew) {
          key = tab + ':' + id;
          if (items.some(i => i.key === key)) throw new Error(`There is already a ${NAMES[tab]} with the id ${id}.`);
          ok(await G.c.from('atlas_content').insert({ key, kind: tab, data: obj, sort: next, visible: false }).select('key'));
        } else if (!(ok(await G.c.from('atlas_content').update({ data: obj }).eq('key', key).select('key')) || []).length)
          throw new Error('nothing changed (editors only)');
      }
      kit.set(false); cur = null; await load(); fill(items.find(i => i.key === key) || items[0]);
      inline($('saveMsg'), isNew ? `Added. New ${NAMES[tab]}s start hidden; switch it to visible when it is ready.` : 'Saved.', 'ok');
    } catch (e) { inline($('saveMsg'), e.message); }   // includes the database's own message (em dash, duplicate id, ...)
  }
  async function del(){
    if (!cur || !cur.key || tab === 'system' || !confirm(`Delete ${cur.name}? It stays in Recent changes on the dashboard, where you can restore it.`)) return;
    try {
      const rows = ok(await G.c.from('atlas_content').delete().eq('key', cur.key).select('key'));
      if (!rows || !rows.length) throw new Error('nothing deleted (editors only)');
      say(`Deleted ${cur.name}.`, 'ok'); kit.set(false); cur = null;
      $('fields').classList.add('hidden'); $('pickHint').classList.remove('hidden'); await load();
    } catch (e) { inline($('saveMsg'), 'Could not delete: ' + e.message); }
  }
  async function switchTab(t){
    if (t === tab || !kit.confirmLeave()) return;
    tab = t; cur = null; kit.set(false);
    document.querySelectorAll('.tabs2 button').forEach(b => { b.classList.toggle('on', b.dataset.t === tab); b.setAttribute('aria-selected', String(b.dataset.t === tab)); });
    $('newLabel').textContent = 'New ' + NAMES[tab];
    $('fields').classList.add('hidden'); $('pickHint').classList.remove('hidden');
    try { await load(); } catch (e) { say('Could not load: ' + e.message, 'err'); }
  }

  async function start(){
    tab = document.body.dataset.kind || 'system';   // home-page.html, body-map.html, settings.html
    G = await Admin.gate(); if (!G) return;
    ED = Admin.canEdit(G.profile);
    $('app').classList.remove('hidden');
    if (!ED) say(Admin.ROLE_NOTE.reviewer, 'warn');
    kit = Admin.editKit({ save, button: $('save'), editable: ED });
    $('fields').addEventListener('input', e => { kit.set(true); if (tab === 'body_spot' && /^[xy]$/.test(e.target.dataset.k || '')) drawSpots(); });
    $('fields').addEventListener('change', () => kit.set(true));
    $('body').addEventListener('click', place);
    $('del').onclick = del;
    $('newItem').onclick = () => { if (!kit.confirmLeave()) return;
      const blank = {}; plan.forEach(([k, t]) => { blank[k] = t === 'number' ? (k === 'y' ? 200 : 100) : t === 'bool' ? false : ['lines', 'pairs'].includes(t) ? [] : t === 'json' ? null : ''; });
      fill({ key: null, name: '', obj: blank }); };
    document.querySelectorAll('.tabs2 button').forEach(b => b.onclick = () => switchTab(b.dataset.t));
    $('newLabel').textContent = 'New ' + NAMES[tab];
    if (!ED) { Admin.readOnly($('app')); $('newItem').classList.add('hidden'); }   // New sits in the title row, outside #app
    try {
      slides = ok(await G.c.from('atlas_slides').select('id, title').order('id')) || [];
      await load();
      const q = new URLSearchParams(location.search), want = q.get('system') || q.get('spot') || q.get('key');
      const it = want && items.find(i => i.key === want || i.key === tab + ':' + want);
      if (it) { fill(it); const li = $('items').querySelector(`li[data-key="${CSS.escape(it.key)}"]`); if (li) li.scrollIntoView({ block: 'nearest' }); }
      else if (want) say(`There is no ${NAMES[tab]} called ${want} here.`, 'warn');
    } catch (e) { say('Could not load site content: ' + e.message, 'err'); }
    icons();
  }
  return { start };
})();
