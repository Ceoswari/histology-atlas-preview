// Import AI drafts (admin/drafts.html, #82 phase 5): read a model's file, show what it holds, then send it to
// Atlas.importDrafts (atlas_import_drafts). Same formats and rules as tools/db/import_drafts.py (docs/backend.md,
// "AI drafts import"): an outlines JSON {"slide/region": polygons} in fractions, a GeoJSON FeatureCollection in
// level-0 pixels (sent with units 'px'; the database divides by the image size), or an items list.
Admin.importer = (() => {
  const { $, esc, icons, say } = Admin;
  const PROPOSED = 'proposed';
  const isNum = v => typeof v === 'number' && isFinite(v);
  const asPolygons = o => Array.isArray(o) && o.length && Array.isArray(o[0]) && isNum(o[0][0]) ? [o] : o;
  const open = ring => { const r = (ring || []).map(p => [p[0], p[1]]);
    return r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r; };

  // mirror of atlas__draft_outline: { outline, box } or { err }
  function draftOutline(outline, w, h){
    if (!Array.isArray(outline) || !outline.length) return { err: 'no outline' };
    const polys = [], xs = [], ys = [], r6 = v => Math.round(v * 1e6) / 1e6;
    for (const poly of asPolygons(outline)) {
      if (!Array.isArray(poly)) return { err: 'outline is not a list of polygons' };
      let n = poly.length;
      if (n > 1 && JSON.stringify(poly[0]) === JSON.stringify(poly[n - 1])) n--;
      if (n < 3) return { err: 'a polygon has fewer than 3 points' };
      const pts = [];
      for (const p of poly.slice(0, n)) {
        if (!Array.isArray(p) || !isNum(p[0]) || !isNum(p[1])) return { err: 'a point is not [x, y]' };
        let x = p[0] / (w || 1), y = p[1] / (h || 1);
        if (x < -0.001 || x > 1.001 || y < -0.001 || y > 1.001) return { err: 'outline is outside the image' };
        x = r6(Math.min(Math.max(x, 0), 1)); y = r6(Math.min(Math.max(y, 0), 1));
        pts.push([x, y]); xs.push(x); ys.push(y);
      }
      polys.push(pts);
    }
    const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
    if (x1 - x0 <= 0 || y1 - y0 <= 0) return { err: 'outline has no area' };
    return { outline: polys, box: [x0, y0, r6(x1 - x0), r6(y1 - y0)] };
  }

  // file text -> { kind, items, model } (model: the one every item names, if they agree)
  function parse(text){
    let d; try { d = JSON.parse(text); } catch (e) { throw new Error('That file is not JSON (' + e.message + ')'); }
    let kind, items;
    if (d && d.type === 'FeatureCollection') {
      kind = 'GeoJSON, pixels'; const top = d.properties || {};
      items = (d.features || []).map(f => { const p = (f && f.properties) || {}, g = (f && f.geometry) || {};
        const rings = g.type === 'Polygon' ? (g.coordinates || []).map(open)
          : g.type === 'MultiPolygon' ? (g.coordinates || []).flatMap(poly => poly.map(open)) : null;
        const it = { slide: p.slide || top.slide || d.slide || null, region: p.region_key || p.region || p.label || null, outline: rings, units: 'px' };
        if (p.confidence != null) it.confidence = p.confidence;
        if (p.model || top.model) it.model = p.model || top.model;
        return it; });
    } else if (Array.isArray(d) || (d && Array.isArray(d.items))) {
      kind = 'items list'; items = Array.isArray(d) ? d : d.items;
    } else if (d && typeof d === 'object' && Object.keys(d).length && Object.keys(d).every(k => k.includes('/'))) {
      kind = 'outlines file, fractions';
      items = Object.entries(d).map(([k, v]) => { const i = k.indexOf('/'); return { slide: k.slice(0, i), region: k.slice(i + 1), outline: asPolygons(v) }; });
    } else throw new Error('Not a format the importer knows: use an outlines file {"slide/region": polygons}, a GeoJSON FeatureCollection or an items list.');
    const models = [...new Set(items.map(i => i && i.model).filter(Boolean))];
    return { kind, items, model: models.length === 1 ? models[0] : '' };
  }

  // what the database will do with each item, from the slides and structures we can see: { ok, why } per item
  function check(items, slides){
    const by = new Map(slides.map(s => [s.id, s]));
    return items.map(it => {
      if (!it || typeof it !== 'object') return { why: 'not an object' };
      if (it.slide === PROPOSED) return { why: 'proposed structure (no slide has it yet)' };
      const s = by.get(it.slide); if (!s) return { why: 'unknown slide' };
      const rs = s.regions || [], key = String(it.region || '');
      let r = rs.find(g => g.key === key);
      if (!r) { const m = rs.filter(g => String(g.label || '').trim().toLowerCase() === key.trim().toLowerCase());
        if (m.length > 1) return { why: 'region name matches more than one structure' }; r = m[0]; }
      if (!r) return { why: 'unknown region' };
      if (it.units !== 'px') { const o = draftOutline(it.outline); if (o.err) return { why: o.err }; }
      else if (!Array.isArray(it.outline) || !it.outline.length) return { why: 'no outline' };
      return { ok: true, slide: s, region: r };
    });
  }
  return { parse, check, draftOutline, asPolygons, PROPOSED };
})();

// The Import drafts dialog. G is the page's gate result ({ c, profile }); done() reloads the queue after an import.
Admin.importer.dialog = (G, done) => {
  const { $, esc, icons, say, ok } = Admin, I = Admin.importer, dlg = $('imp');
  let parsed = null, verdict = [];
  const reset = () => { parsed = null; verdict = []; $('impFile').value = ''; $('impModel').value = ''; $('impReplace').checked = false;
    $('impPreview').innerHTML = ''; $('impNote').textContent = ''; $('impGo').disabled = true; };
  const close = () => { if (dlg.open) dlg.close(); };
  const ready = () => { const n = verdict.filter(v => v.ok).length, model = $('impModel').value.trim();
    const needModel = parsed && parsed.items.some(i => i && !i.model);
    $('impGo').disabled = !n || (needModel && !model);
    $('impNote').textContent = !parsed ? '' : !n ? 'Nothing here can be imported.' : needModel && !model ? 'Name the model first.'
      : `${n} ${n === 1 ? 'draft' : 'drafts'} will be added.`; };
  function preview(){
    const items = parsed.items, good = verdict.filter(v => v.ok), slides = new Map(), skip = new Map();
    good.forEach(v => { const s = slides.get(v.slide.id) || { title: v.slide.title || v.slide.id, n: 0, regions: new Set() };
      s.n++; s.regions.add(v.region.label || v.region.key); slides.set(v.slide.id, s); });
    verdict.forEach((v, i) => { if (v.ok) return; const it = items[i] || {}, k = v.why;
      (skip.get(k) || skip.set(k, []).get(k)).push(`${it.slide || '?'} / ${it.region || '?'}`); });
    $('impPreview').innerHTML = `<div class="impstats"><div><b>${items.length}</b><span>in the file (${esc(parsed.kind)})</span></div>
        <div class="good"><b>${good.length}</b><span>ready to import</span></div><div class="${skip.size ? 'warn' : ''}"><b>${items.length - good.length}</b><span>will be skipped</span></div></div>
      ${slides.size ? `<h4>Slides and structures</h4><ul class="implist">${[...slides].map(([id, s]) => `<li><b>${esc(s.title)}</b> <span class="mono">${esc(id)}</span>
        <span class="note">${s.n} ${s.n === 1 ? 'draft' : 'drafts'}: ${esc([...s.regions].join(', '))}</span></li>`).join('')}</ul>` : ''}
      ${skip.size ? `<h4>Skipped, and why</h4><ul class="implist skip">${[...skip].map(([why, l]) => `<li><b>${esc(why)}</b> <span class="note">${l.length}:
        ${esc(l.slice(0, 6).join('; '))}${l.length > 6 ? `; and ${l.length - 6} more` : ''}</span></li>`).join('')}</ul>` : ''}`;
    ready();
  }
  async function read(file){
    say('');
    try {
      parsed = I.parse(await file.text());
      if (!$('impModel').value.trim()) $('impModel').value = parsed.model || file.name.replace(/\.(geo)?json$/i, '');
      const ids = [...new Set(parsed.items.map(i => i && i.slide).filter(Boolean))];
      const rows = ids.length ? ok(await G.c.from('atlas_slides').select('id, title, regions:atlas_regions(key, label)').in('id', ids)) : [];
      verdict = I.check(parsed.items, rows || []);
      preview();
    } catch (e) { parsed = null; verdict = []; $('impPreview').innerHTML = `<p class="msg err">${esc(e.message)}</p>`; ready(); }
  }
  async function go(){
    const model = $('impModel').value.trim(), replace = $('impReplace').checked;
    const items = parsed.items.filter((_, i) => verdict[i] && verdict[i].ok);
    $('impGo').disabled = true; $('impNote').textContent = 'Importing...';
    try {
      const r = await Atlas.importDrafts(items, model, replace);
      close();
      const why = Object.entries(r.reasons || {}).map(([k, n]) => `${n} ${k}`).join(', ');
      say(`Imported ${r.added} ${r.added === 1 ? 'draft' : 'drafts'} from ${model}${r.replaced ? `, replacing ${r.replaced} waiting` : ''}.`
        + (r.skipped ? ` Skipped ${r.skipped}: ${why}.` : ''), r.added ? 'ok' : 'warn');
      await done(model);
    } catch (e) { $('impNote').textContent = 'Could not import: ' + e.message; ready(); }
  }
  $('impFile').onchange = e => { const f = e.target.files[0]; if (f) read(f); };
  $('impModel').oninput = ready;
  $('impGo').onclick = go;
  $('impCancel').onclick = $('impClose').onclick = close;
  return { open(){ reset(); dlg.showModal(); icons(); } };
};
