// The guided slide section editor in the module builder (#116): pick the slide (searchable), set the starting view on a live
// slide ("Use current view", "Whole slide"), write the text, and link terms. "Link to structure" in the text toolbar opens the
// picker: a structure on the slide (and which of its examples) or a one-off arrow (click the slide for the arrowhead, drag to
// aim it); then what shows on hover (arrow, outline or both) and the arrow angle (auto or set). Linked terms are listed under
// the text; a term whose structure is no longer on the slide is marked and holds the save. Data model: docs/guided-slides.md.
// Uses wireframe/guided-slide.js (the same viewer students get) and admin/rich-editor.js (the term mark).
Admin.guided = (() => {
  const { esc } = Admin;
  const slideDocs = {};   // full slide documents (structures with their spots), by id
  const getDoc = id => slideDocs[id] || (slideDocs[id] = Atlas.getSlide(id).catch(e => { delete slideDocs[id]; throw e; }));
  const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const parse = (x, dflt) => { try { const v = JSON.parse(x); return v == null ? dflt : v; } catch (e) { return dflt; } };
  // per row: { terms, view, slide (doc), v (viewer) }
  function state(li){
    if (li._g) return li._g;
    const box = li.querySelector('.ge');
    return (li._g = { terms: parse(box && box.dataset.terms, []), view: parse(box && box.dataset.view, null), slide: null, v: null });
  }
  const rt = li => { const el = li.querySelector('[data-rich="html"]'); return el && el._rt; };
  const htmlOf = li => { const el = li.querySelector('[data-rich="html"]'); return !el ? '' : el._rt ? el._rt.getHTML() : el.dataset.html || ''; };

  function body(st, ctx, { inp, richBox }){
    const d = st.data || {};
    return `<div class="ge-warn" role="status" hidden></div><div class="two"><div class="f"><span class="lbl">Slide <small>(type to search)</small></span>
        <input type="search" class="ge-find" placeholder="Search slides by name" aria-label="Search slides">
        <select data-k="slide" aria-label="Slide">${ctx.slideOpts(st.slide)}</select></div>
      <label class="f"><span>Section title <small>(optional; empty uses the slide title)</small></span>${inp('title', d.title)}</label></div>
      <div class="ge" data-terms="${esc(JSON.stringify(d.terms || []))}" data-view="${esc(JSON.stringify(d.view || null))}">
        <div class="ge-slide"><div class="ge-slot"></div>
          <p class="ge-place" hidden><b>Placing an arrow.</b> Click where the arrowhead should touch, then drag to aim it. <button type="button" class="btn sm" data-x="placeCancel">Cancel</button></p></div>
        <div class="ge-bar"><span class="note">Starting view:</span><b class="ge-viewtxt"></b>
          <button type="button" class="btn sm" data-x="useView" data-edit title="Students start this section where the slide is now">Use current view</button>
          <button type="button" class="btn sm" data-x="wholeView" data-edit title="Students start this section on the whole slide">Whole slide</button></div></div>
      <div class="f"><span class="lbl">Text <small>One or two short paragraphs. Select words, then Link to structure; linked terms are underlined.</small></span>
        ${richBox('html', d.html || '', 'guided', 'Section text')}<div class="ge-pickhost"></div></div>
      <div class="ge-termsbox"><b>Linked terms</b><div class="ge-terms" role="list"></div></div>`;
  }
  // the row back to the document atlas_save_module takes; terms the text no longer links are dropped
  function read(li, v, html){
    const g = state(li), ids = AtlasRich.termIds(html);
    return { kind: 'guided', slide: v('slide'), data: { title: v('title') || null, html: AtlasRich.isEmpty(html) ? null : html, view: g.view || null,
      terms: g.terms.filter(t => ids.includes(t.id)).map(t => ({ id: t.id, region: t.region || null, example: t.region ? (t.example | 0) : null,
        show: t.region ? (t.show || 'both') : 'arrow', point: t.point || null, angle: t.angle == null ? null : +t.angle })) } };
  }
  // what holds the save (the database says the same: atlas__guided_data)
  function problem(st, ctx){
    if (!st.slide) return 'Pick a slide for this section, or remove the step.';
    const s = ctx && ctx.slides ? ctx.slides.find(x => x.id === st.slide) : null, keys = s ? (s.regions || []).map(r => r.key) : null;
    const L = window.GuidedSlide ? GuidedSlide.labels(st.data.html) : {};
    for (const t of st.data.terms) {
      if (t.region && keys && !keys.includes(t.region)) return `The linked term "${L[t.id] || t.id}" points at a structure that is no longer on this slide. Click it in the text to link it again, or unlink it.`;
      if (!t.region && !t.point) return `Place the arrow for "${L[t.id] || t.id}" on the slide.`;
    }
    const missing = AtlasRich.termIds(st.data.html).filter(id => !st.data.terms.some(t => t.id === id));
    if (missing.length) return `The text links "${L[missing[0]] || missing[0]}" but it points at nothing. Click it and link it again.`;
    return null;
  }
  // a short id from the words ("white pulp" -> white-pulp), unique in the row
  function newId(li, text){
    const base = norm(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'term';
    const used = new Set([...state(li).terms.map(t => t.id), ...AtlasRich.termIds(htmlOf(li))]);
    let id = base, n = 2; while (used.has(id)) id = `${base}-${n++}`; return id;
  }
  const exLabel = (i, n) => i === 0 ? `Example 1 of ${n} (its own spot)` : `Example ${i + 1} of ${n}`;
  function target(g, t){
    if (!t.region) return t.point ? 'an arrow placed on the slide' : 'an arrow (not placed yet)';
    const r = g.slide && GuidedSlide.regions(g.slide).find(x => x.id === t.region);
    if (!r) return g.slide ? null : t.region;
    const n = GuidedSlide.spots(r).length;
    const i = t.example | 0;
    return (r.label || r.id) + (i >= n ? `, example ${i + 1} (no longer on the slide)` : n > 1 ? `, ${exLabel(i, n).toLowerCase()}` : '');
  }
  // #116 follow-up: a target that is on the slide but not marked (no accepted box or outline) still saves, with an amber warning
  const stat = (g, t) => g.slide && t ? GuidedSlide.check(g.slide, t) : 'ok';
  function fallback(g, t){ const r = GuidedSlide.regions(g.slide).find(x => x.id === t.region), S = r ? GuidedSlide.spots(r) : [];
    const i = S[0] ? 0 : S.findIndex(Boolean); return i < 0 ? 'nothing' : `example ${i + 1}`; }
  function warnText(g, t){
    const st = stat(g, t), r = GuidedSlide.regions(g.slide || {}).find(x => x.id === t.region), name = r ? r.label || r.id : t.region;
    if (st === 'unmarked') return `${name} is not marked on this slide yet. Students see these words as plain text until someone marks it.`;
    if (st === 'example') return `Example ${(t.example | 0) + 1} of ${name} is not marked; students see ${fallback(g, t)} instead.`;
    return '';
  }
  // the step's warning: terms whose structure is not marked yet, with "Assign a task" to mark each one (#86 task board)
  function warnBox(li, list){
    const g = state(li), box = li.querySelector('.ge-warn'); if (!box) return;
    const un = list.filter(x => x.t && stat(g, x.t) === 'unmarked'), ex = list.filter(x => x.t && stat(g, x.t) === 'example');
    li.classList.toggle('has-unmarked', !!(un.length || ex.length));
    if (!un.length && !ex.length) { box.hidden = true; box.innerHTML = ''; return; }
    const ctx = li._ctx || {}, s = g.slide, sName = s.title || s.id, n = [...li.parentNode.children].indexOf(li) + 1;
    const mod = (document.getElementById('fTitle') || {}).value || 'this module';
    const regs = [...new Map(un.map(x => [x.t.region, GuidedSlide.regions(s).find(r => r.id === x.t.region)])).values()].filter(Boolean);
    const task = r => window.Tasks && ctx.profile ? Tasks.button(ctx.profile, { link_kind: 'structure', link_slide: s.id, link_region: r.id, link_label: `${r.label || r.id}, ${sName}` },
      `Mark ${r.label || r.id} on ${sName}`, { details: `A guided section (step ${n} of ${mod}) links to it, but it has no outline or box on the slide yet, so students cannot see it.` }) : '';
    box.hidden = false;
    box.innerHTML = `<p><i data-lucide="triangle-alert"></i><b>${un.length ? `${un.length} linked ${un.length === 1 ? 'term points at a structure that is' : 'terms point at structures that are'}n't marked on the slide yet.` : ''}
      ${ex.length ? `${ex.length} linked ${ex.length === 1 ? 'term uses an example' : 'terms use examples'} that ${ex.length === 1 ? 'is' : 'are'} not marked.` : ''}</b>
      Students see ${un.length ? 'those words as plain text' : 'another spot'} until ${un.length + ex.length === 1 ? 'it is' : 'they are'} marked. Saving still works.</p>
      ${regs.map(r => `<div class="ge-warnrow"><span>${esc(r.label || r.id)}</span>${task(r)}</div>`).join('')}`;
    if (window.lucide) lucide.createIcons();
  }

  // ---- the list of linked terms under the text, the broken marks in the text, and the editor slide's terms ----
  function refresh(li){
    const g = state(li), html = htmlOf(li), ids = AtlasRich.termIds(html), L = GuidedSlide.labels(html);
    const list = ids.map(id => ({ id, t: g.terms.find(x => x.id === id) }));
    const broken = list.filter(x => !x.t || target(g, x.t) === null || (!x.t.region && !x.t.point)).map(x => x.id);
    const warns = list.filter(x => x.t && !broken.includes(x.id) && /^(unmarked|example)$/.test(stat(g, x.t))).map(x => x.id);
    li.querySelector('.ge-terms').innerHTML = list.length ? list.map(({ id, t }) => { const bad = broken.includes(id), tg = t && target(g, t), w = warns.includes(id);
      return `<div role="listitem" data-id="${esc(id)}"${bad ? ' class="bad"' : w ? ' class="warn"' : ''}><span class="rt-term">${esc(L[id] || id)}</span>
        <span class="ge-to">${bad ? (t ? 'structure missing from this slide' : 'points at nothing') : esc(tg)}${w ? `<em class="ge-badge">${stat(g, t) === 'unmarked' ? 'Not marked yet' : 'Example not marked'}</em>` : ''}${t && !bad ? `<small>shows ${t.region ? esc(t.show || 'both') : 'arrow'}${t.angle != null ? `, angle ${+t.angle}°` : ''}</small>` : ''}</span>
        <button type="button" class="btn sm" data-x="edit" data-edit>Edit</button><button type="button" class="btn sm" data-x="unlink" data-edit>Unlink</button></div>`; }).join('')
      : '<div class="empty">No linked terms yet. Select words in the text, then Link to structure.</div>';
    li.querySelectorAll('.ge-terms [data-x]').forEach(b => b.onclick = () => { const id = b.closest('[data-id]').dataset.id;
      if (b.dataset.x === 'unlink') unlink(li, id); else { const r = rt(li), at = r && r.termRange(id); if (at) pick(li, { id, from: at.from, to: at.to, text: L[id] || id }); } });
    let st = li.querySelector('style.ge-broken'); if (!st) { st = document.createElement('style'); st.className = 'ge-broken'; li.append(st); }
    st.textContent = (broken.length ? broken.map(id => `.steplist li .rt-term[data-term="${id}"]`).join(',') + '{background:#F6E3DF !important;border-bottom-color:#A23B2A !important;text-decoration:wavy underline #A23B2A}' : '')
      + (warns.length ? warns.map(id => `.steplist li .rt-term[data-term="${id}"]`).join(',') + '{background:#FBF0D9 !important;border-bottom:2px dashed #B7791F !important}' : '');   // amber: not marked yet, saves anyway
    warnBox(li, list);
    if (g.v && g.slide) { if (li._pickPreview) li._pickPreview(); else g.v.setTerms(g.terms.filter(t => ids.includes(t.id)).map(t => ({ key: t.id, term: t, slide: g.slide, label: L[t.id] }))); }
    viewText(li);
  }
  function viewText(li){ const g = state(li), v = g.view;
    li.querySelector('.ge-viewtxt').textContent = v ? `a ${Math.round(Math.min(1, v[2]) * 100)}% wide part of the slide` : 'the whole slide'; }
  async function loadSlide(li){
    const g = state(li), id = li.querySelector('[data-k="slide"]').value;
    if (!g.v) { g.v = GuidedSlide.viewer(); g.v.mount(li.querySelector('.ge-slot')); }
    g.slide = null;
    if (!id) { g.v.show(null, null); refresh(li); return; }
    try { g.slide = await getDoc(id); } catch (e) { g.slide = null; }
    if (li.querySelector('[data-k="slide"]').value !== id) return;   // changed again while loading
    g.v.show(g.slide, g.view); refresh(li);
  }
  function unlink(li, id){ const g = state(li), r = rt(li); if (r) r.unlinkTerm(id); g.terms = g.terms.filter(t => t.id !== id); closePick(li); refresh(li); li._changed(); }

  function wire(li, changed, ctx){
    const g = state(li), sel = li.querySelector('[data-k="slide"]'), find = li.querySelector('.ge-find');
    li._changed = changed; li._gRefresh = () => refresh(li); li._ctx = ctx;
    find.oninput = () => { const q = norm(find.value).trim();
      [...sel.options].forEach(o => { o.hidden = !!q && !!o.value && !norm(o.textContent + ' ' + o.value).includes(q); });
      const first = [...sel.options].find(o => o.value && !o.hidden); const now = sel.selectedOptions[0];
      if (q && first && (!now || !now.value || now.hidden)) { sel.value = first.value; sel.onchange(); } };   // the best match is picked as you type
    find.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const first = [...sel.options].find(o => o.value && !o.hidden); if (first) { sel.value = first.value; sel.onchange(); } } };
    sel.onchange = () => { g.view = null; loadSlide(li); changed(); };
    li.querySelector('[data-x="useView"]').onclick = () => { if (!g.v || !g.v.current()) return; g.view = g.v.current(); g.v.view = g.view; viewText(li); changed(); };
    li.querySelector('[data-x="wholeView"]').onclick = () => { g.view = null; if (g.v) { g.v.view = null; g.v.home(); } viewText(li); changed(); };
    li.querySelector('[data-x="placeCancel"]').onclick = () => { if (li._place) li._place(false); };
    // hovering a linked term in the text shows it on this slide too
    const area = li.querySelector('[data-rich="html"]');
    area.addEventListener('mouseover', e => { const s = e.target.closest('span.rt-term[data-term]'); if (s && g.v) g.v.enter(s.dataset.term); });
    area.addEventListener('mouseout', e => { const s = e.target.closest('span.rt-term[data-term]'); if (s && g.v) g.v.leave(s.dataset.term); });
    loadSlide(li);
  }
  // hooks for the rich editor of a guided step: the toolbar button and clicks on a linked term
  function editorHooks(li){
    return { onLinkTerm: x => pick(li, x),
      onTermClick: (id, el) => { const r = rt(li), at = r && r.termRange(id); if (at) pick(li, { id, from: at.from, to: at.to, text: el.textContent }); } };
  }

  // ---- the picker: link the selected words to a structure (and example) or to a placed arrow ----
  function closePick(li){ if (li._place) li._place(false); const h = li.querySelector('.ge-pickhost'); if (h) h.innerHTML = ''; li._pickPreview = null; refresh(li); }
  function pick(li, x){
    const g = state(li), host = li.querySelector('.ge-pickhost'), t0 = x.id ? g.terms.find(t => t.id === x.id) : null;
    if (!g.slide) { const r = rt(li); if (r) r.say('Pick the slide for this section first.', 'err'); return; }
    const cur = { mode: t0 && !t0.region ? 'arrow' : 'region', region: t0 ? t0.region || null : null, example: t0 ? t0.example | 0 : 0,
      show: t0 && t0.region ? t0.show || 'both' : 'both', point: t0 ? t0.point || null : null, angle: t0 && t0.angle != null ? +t0.angle : null };
    const R = GuidedSlide.regions(g.slide), marked = r => GuidedSlide.spots(r).some(Boolean);   // unmarked ones are listed too, with a badge
    host.innerHTML = `<div class="ge-pick" role="dialog" aria-label="Link to structure"><header><b>Link "${esc(x.text)}" to</b>
        <button type="button" class="ge-x" data-x="cancel" aria-label="Close">&times;</button></header>
      <div class="ge-seg" role="group" aria-label="What it points at"><button type="button" data-mode="region">A structure on the slide</button><button type="button" data-mode="arrow">An arrow I place</button></div>
      <div data-pm="region"><input type="search" class="ge-rfind" placeholder="Find a structure" aria-label="Find a structure">
        <div class="ge-rlist" role="list">${R.map(r => `<button type="button" data-r="${esc(r.id)}"><span class="gs-chip" style="--c:${esc(r.style && r.style.outline || r.color || '#0b8f8f')}"></span>${esc(r.label || r.id)}${marked(r) ? '' : '<em class="ge-badge">Not marked yet</em>'}</button>`).join('')
          || '<p class="empty">No structures are marked on this slide yet. Place an arrow instead.</p>'}</div>
        <label class="ge-ex" hidden>Which example <select aria-label="Which example"></select></label><p class="ge-pnote" role="status" hidden></p></div>
      <div data-pm="arrow"><button type="button" class="btn sm" data-x="place"><i data-lucide="mouse-pointer-click"></i>Place it on the slide</button> <span class="ge-pstat note"></span></div>
      <div class="ge-row" role="radiogroup" aria-label="Show on hover"><span>Show on hover:</span>${['arrow', 'outline', 'both'].map(k => `<label><input type="radio" name="ge-show-${esc(x.from)}" value="${k}"> ${k === 'both' ? 'Both' : k[0].toUpperCase() + k.slice(1)}</label>`).join('')}</div>
      <div class="ge-row"><span>Arrow angle:</span><select data-x="angmode" aria-label="Arrow angle"><option value="">Auto (points from the middle of the screen)</option><option value="set">Set it</option></select>
        <input type="range" min="0" max="345" step="15" data-x="ang" aria-label="Angle in degrees"><output></output></div>
      <footer><button type="button" class="btn sm primary" data-x="ok">${t0 ? 'Save link' : 'Link'}</button>${t0 ? '<button type="button" class="btn sm danger" data-x="unlink">Unlink</button>' : ''}
        <button type="button" class="btn sm" data-x="cancel">Cancel</button><span class="msg err ge-perr"></span></footer></div>`;
    const P = s => host.querySelector(s), err = t => { P('.ge-perr').textContent = t || ''; };
    const term = () => cur.mode === 'arrow' ? { id: '__edit', region: null, show: 'arrow', point: cur.point, angle: cur.angle }
      : { id: '__edit', region: cur.region, example: cur.example, show: cur.show, angle: cur.angle };
    // the link being made, drawn (pinned) on this step's slide
    li._pickPreview = () => { const html = htmlOf(li), ids = AtlasRich.termIds(html), L = GuidedSlide.labels(html);
      g.v.setTerms(g.terms.filter(t => ids.includes(t.id) && t.id !== (t0 && t0.id)).map(t => ({ key: t.id, term: t, slide: g.slide, label: L[t.id] }))
        .concat((cur.mode === 'arrow' ? cur.point : cur.region) ? [{ key: '__edit', term: term(), slide: g.slide }] : []));
      if ((cur.mode === 'arrow' ? cur.point : cur.region)) g.v.pin('__edit', true); };
    function paint(){
      host.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === cur.mode)));
      host.querySelectorAll('[data-pm]').forEach(d => { d.hidden = d.dataset.pm !== cur.mode; });
      host.querySelectorAll('[data-r]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.r === cur.region)));
      const r = R.find(z => z.id === cur.region), S = r ? GuidedSlide.spots(r) : [], n = S.length, ex = P('.ge-ex');
      ex.hidden = n < 2; if (n > 1) ex.querySelector('select').innerHTML = S.map((x, i) => `<option value="${i}"${i === cur.example ? ' selected' : ''}>${exLabel(i, n)}${x ? '' : ' (not marked yet)'}</option>`).join('');
      const note = cur.mode === 'region' && r ? warnText(g, { region: cur.region, example: cur.example }) : '';
      P('.ge-pnote').hidden = !note; P('.ge-pnote').innerHTML = note ? `<em class="ge-badge">${S.some(Boolean) ? 'Example not marked' : 'Not marked yet'}</em> ${esc(note)} You can still link it.` : '';
      host.querySelectorAll('input[type="radio"]').forEach(i => { i.checked = cur.mode === 'arrow' ? i.value === 'arrow' : i.value === cur.show; i.disabled = cur.mode === 'arrow' && i.value !== 'arrow'; });
      P('[data-x="angmode"]').value = cur.angle == null ? '' : 'set'; P('[data-x="ang"]').hidden = cur.angle == null; P('[data-x="ang"]').value = cur.angle == null ? 225 : ((cur.angle % 360) + 360) % 360;
      P('output').textContent = cur.angle == null ? '' : `${P('[data-x="ang"]').value}°`;
      P('.ge-pstat').textContent = cur.point ? 'Placed. Place it again to move it.' : 'Not placed yet.';
      li._pickPreview();
    }
    host.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { cur.mode = b.dataset.mode; err(); paint(); });
    host.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { if (cur.region !== b.dataset.r) cur.example = 0; cur.region = b.dataset.r; err(); paint(); });
    P('.ge-rfind').oninput = e => { const q = norm(e.target.value).trim(); host.querySelectorAll('[data-r]').forEach(b => { b.hidden = !!q && !norm(b.textContent).includes(q); }); };
    P('.ge-ex select').onchange = e => { cur.example = +e.target.value; paint(); };
    host.querySelectorAll('input[type="radio"]').forEach(i => i.onchange = () => { if (cur.mode === 'region') cur.show = i.value; paint(); });
    P('[data-x="angmode"]').onchange = e => { cur.angle = e.target.value ? +P('[data-x="ang"]').value : null; paint(); };
    P('[data-x="ang"]').oninput = e => { cur.angle = +e.target.value; paint(); };
    P('[data-x="place"]').onclick = () => place(li, p => { cur.point = p.point; if (p.angle != null) cur.angle = p.angle; paint(); });
    host.querySelectorAll('[data-x="cancel"]').forEach(b => b.onclick = () => closePick(li));
    if (P('[data-x="unlink"]')) P('[data-x="unlink"]').onclick = () => unlink(li, t0.id);
    P('[data-x="ok"]').onclick = () => {
      if (cur.mode === 'region' && !cur.region) return err('Pick a structure.');
      if (cur.mode === 'arrow' && !cur.point) return err('Place the arrow on the slide first.');
      const t = cur.mode === 'arrow' ? { id: t0 ? t0.id : newId(li, x.text), region: null, example: null, show: 'arrow', point: cur.point, angle: cur.angle }
        : { id: t0 ? t0.id : newId(li, x.text), region: cur.region, example: cur.example, show: cur.show, point: null, angle: cur.angle };
      g.terms = g.terms.filter(z => z.id !== t.id).concat([t]);
      const r = rt(li); if (!t0 && r) r.linkTerm(t.id, x.from, x.to);
      closePick(li); li._changed();
    };
    host.querySelector('.ge-pick').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closePick(li); } });
    if (window.lucide) lucide.createIcons();
    paint(); host.scrollIntoView({ block: 'nearest' }); (P('[data-r][aria-pressed="true"]') || P('[aria-pressed="true"]') || P('button')).focus();
  }

  // place an arrow: click on the slide for the arrowhead, drag to aim (the tail follows the pointer); panning is off meanwhile
  function place(li, done){
    const g = state(li), v = g.v, osd = v && v.osd; if (!osd) return;
    const stage = v.el, hint = li.querySelector('.ge-place'); let tip = null, drag = false;
    const at = e => { const r = stage.getBoundingClientRect(), { W, H } = v.size;
      const p = osd.viewport.viewerElementToImageCoordinates(new OpenSeadragon.Point(e.clientX - r.left, e.clientY - r.top));
      return [Math.min(1, Math.max(0, Math.round(p.x / W * 1e5) / 1e5)), Math.min(1, Math.max(0, Math.round(p.y / H * 1e5) / 1e5))]; };
    const down = e => { if (e.target.closest('.gs-btn, .gs-drawer')) return; e.preventDefault(); e.stopPropagation();
      tip = { point: at(e), x: e.clientX, y: e.clientY }; drag = true; stage.setPointerCapture(e.pointerId); done({ point: tip.point, angle: null }); };
    const move = e => { if (!drag) return; e.stopPropagation(); const dx = e.clientX - tip.x, dy = e.clientY - tip.y;
      if (Math.hypot(dx, dy) > 12) done({ point: tip.point, angle: Math.round(((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360) }); };
    const up = e => { if (!drag) return; e.stopPropagation(); drag = false; li._place(false); };
    li._place = on => { if (on) return;
      stage.removeEventListener('pointerdown', down, true); stage.removeEventListener('pointermove', move, true); stage.removeEventListener('pointerup', up, true);
      osd.setMouseNavEnabled(true); stage.classList.remove('ge-placing'); hint.hidden = true; li._place = null; };
    stage.addEventListener('pointerdown', down, true); stage.addEventListener('pointermove', move, true); stage.addEventListener('pointerup', up, true);
    osd.setMouseNavEnabled(false); stage.classList.add('ge-placing'); hint.hidden = false;
  }
  return { body, read, problem, wire, editorHooks, refresh };
})();
