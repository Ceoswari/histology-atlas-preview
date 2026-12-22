// Guided slide sections edited in place (#132, admin/module-edit.html): the section text becomes the rich editor with
// "Link to structure"; the student viewer beside it is where faculty point. Select words, press Link to structure, then click
// a structure on the slide (GuidedSlide viewer pickMode), or New arrow (click the tip, drag to aim), or pick from a list.
// Clicking a linked term opens its popover: example, show arrow / outline / both, angle, move the arrow, point elsewhere,
// unlink. "Use this view" and "Whole slide" on the slide set where the section starts. A term whose structure is gone is red
// and holds the publish; one whose structure is not marked yet is amber, with Assign a task. Data model: docs/guided-slides.md.
Admin.meTerms = (() => {
  const { esc, icons } = Admin;
  const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const ids = html => window.AtlasRich ? AtlasRich.termIds(html || '') : [];
  const stat = (s, t) => (s && t && t.region ? GuidedSlide.check(s, t) : 'ok');
  const regionOf = (s, t) => s && t && t.region ? GuidedSlide.regions(s).find(r => r.id === t.region) : null;
  const broken = (s, t) => !t || (t.region ? !!s && !regionOf(s, t) : !t.point);
  // for the Publish checklist: linked terms pointing at structures that are not marked yet (students see plain text)
  function unmarked(st, byId){
    if (st.kind !== 'guided' || !st.slide) return 0;
    const s = byId[st.slide], d = st.data || {}, on = ids(d.html);
    return s ? (d.terms || []).filter(t => on.includes(t.id) && !broken(s, t) && /^(unmarked|example)$/.test(stat(s, t))).length : 0;
  }
  function decorate(root, step, i, ctx){
    const d = step.data || (step.data = {}), s = ctx.byId[step.slide], v = root._gsv, col = root.querySelector('.gs-col');
    if (!Array.isArray(d.terms)) d.terms = [];
    if (!col || !v) return;
    const K = Admin.meKinds, L = () => GuidedSlide.labels(d.html);
    K.line(root.querySelector('.gs-title h2'), d.title, `Section title (empty: ${s ? s.title : 'the slide title'})`, x => { d.title = x; }, ctx);
    const hint = col.querySelector('.gs-hint'); if (hint) hint.textContent = ctx.ed ? 'Select words, press Link to structure, then click the structure on the slide. Click a linked term to change it.' : '';
    const old = col.querySelector('.gs-text'), host = document.createElement('div'); host.className = 'gs-text me-gtext'; old.replaceWith(host);
    const box = document.createElement('div'); box.className = 'me-gwarn'; host.after(box);
    // the slide's name in the footer picks another slide
    const where = root.querySelector('.gs-where');
    if (where && ctx.ed) { where.innerHTML = `<button type="button" class="me-where" title="Pick another slide for this section">${esc(s ? s.title : 'Pick a slide')} <span>(change slide)</span></button>`;
      where.querySelector('button').onclick = async () => { const id = await K.pickSlide(ctx, step.slide); if (id && id !== step.slide) { step.slide = id; d.view = null; ctx.restructure(); } }; }
    // start view buttons on the slide
    v.el.querySelectorAll('.me-viewbtns, .me-hint').forEach(x => x.remove()); v.pickMode(null);
    if (ctx.ed) { v.el.insertAdjacentHTML('beforeend', `<div class="me-viewbtns"><span class="me-viewtxt"></span><button type="button" class="gs-btn" data-v="use" title="Students start this section where the slide is now">Use this view</button>
        <button type="button" class="gs-btn" data-v="whole" title="Students start this section on the whole slide">Whole slide</button></div>`);
      const txt = () => { v.el.querySelector('.me-viewtxt').textContent = d.view ? `Starts on ${Math.round(Math.min(1, d.view[2]) * 100)}% of the slide` : 'Starts on the whole slide'; };
      v.el.querySelector('[data-v="use"]').onclick = () => { const c = v.current(); if (!c) return; d.view = c; v.view = c; txt(); ctx.changed(); };
      v.el.querySelector('[data-v="whole"]').onclick = () => { d.view = null; v.view = null; v.home(); txt(); ctx.changed(); };
      txt(); }
    let rt = null;
    // draw the linked terms on the slide, mark red and amber ones in the text, fill the warning card
    function refresh(){
      const on = ids(d.html), lab = L();
      if (s) v.setTerms(d.terms.filter(t => on.includes(t.id) && !broken(s, t)).map(t => ({ key: t.id, term: t, slide: s, label: lab[t.id] })));
      const bad = on.filter(x => broken(s, d.terms.find(t => t.id === x))), warn = on.filter(x => !bad.includes(x) && /^(unmarked|example)$/.test(stat(s, d.terms.find(t => t.id === x))));
      let st = host.querySelector('style.me-marks'); if (!st) { st = document.createElement('style'); st.className = 'me-marks'; host.append(st); }
      st.textContent = (bad.length ? bad.map(x => `.me-gtext .rt-term[data-term="${x}"]`).join(',') + '{background:#F6E3DF !important;border-bottom:2px solid #A23B2A !important}' : '')
        + (warn.length ? warn.map(x => `.me-gtext .rt-term[data-term="${x}"]`).join(',') + '{background:#FBF0D9 !important;border-bottom:2px dashed #B7791F !important}' : '');
      const regs = [...new Map(warn.map(x => { const t = d.terms.find(z => z.id === x); return [t.region, regionOf(s, t)]; })).values()].filter(Boolean);
      const task = r => window.Tasks && ctx.profile && ctx.ed ? Tasks.button(ctx.profile, { link_kind: 'structure', link_slide: s.id, link_region: r.id, link_label: `${r.label || r.id}, ${s.title || s.id}` },
        `Mark ${r.label || r.id} on ${s.title || s.id}`, { details: `A guided section (section ${i} of ${ctx.doc.title || 'a module'}) links to it, but it has no outline or box on the slide yet, so students cannot see it.` }) : '';
      box.innerHTML = (bad.length ? `<p class="me-red"><b>${bad.length === 1 ? 'A linked term points' : bad.length + ' linked terms point'} at nothing on this slide:</b> ${bad.map(x => esc(lab[x] || x)).join(', ')}. Click ${bad.length === 1 ? 'it' : 'each'} in the text to link it again or unlink it. This holds the publish.</p>` : '')
        + (warn.length ? `<div class="me-amber"><p><b>${warn.length === 1 ? 'A linked term points at a structure' : warn.length + ' linked terms point at structures'} not marked on the slide yet.</b> Students see plain text until it is marked. Saving and publishing still work.</p>
          ${regs.map(r => `<div class="me-warnrow"><span>${esc(r.label || r.id)}</span>${task(r)}</div>`).join('')}</div>` : '');
      icons();
    }
    const changedHtml = h => { d.html = h; const on = ids(h); d.terms = d.terms.filter(t => on.includes(t.id)); refresh(); };
    // the rich editor calls back for its Link to structure button and for clicks on a linked term
    K.rich(host, d.html || '', 'guided', 'Section text', 'One or two short paragraphs. Select words, then Link to structure.', changedHtml, ctx,
      { onLinkTerm: x => (x.id ? termPop(x.id) : startPick(x)), onTermClick: (id, el) => termPop(id, el) })
      .then(a => { rt = a || null; refresh(); });
    host.addEventListener('mouseover', e => { const t = e.target.closest('span.rt-term[data-term]'); if (t) v.enter(t.dataset.term); });
    host.addEventListener('mouseout', e => { const t = e.target.closest('span.rt-term[data-term]'); if (t) v.leave(t.dataset.term); });

    // ---- linking: click a structure on the slide, place an arrow, or pick from a list ----
    function newId(text){
      const base = norm(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'term';
      const used = new Set([...d.terms.map(t => t.id), ...ids(d.html)]); let id = base, n = 2;
      while (used.has(id)) id = `${base}-${n++}`; return id;
    }
    function hintBar(html){ v.el.querySelectorAll('.me-hint').forEach(x => x.remove()); if (!html) return null;
      v.el.insertAdjacentHTML('beforeend', `<div class="me-hint" role="status">${html}</div>`); return v.el.querySelector('.me-hint'); }
    function endPick(){ v.pickMode(null); hintBar(null); if (place.off) place.off(); }
    // x: { from, to, text } for new words, or { id, text } to point an existing term elsewhere
    function startPick(x){
      if (!s) { if (rt) rt.say('Pick the slide for this section first.', 'err'); return; }
      endPick(); Admin.meKinds.close();
      const h = hintBar(`<span>Click a structure for <b>"${esc(x.text)}"</b>, or</span><button type="button" class="gs-btn" data-h="arrow">New arrow</button>
        <button type="button" class="gs-btn" data-h="list">Find in a list</button><button type="button" class="gs-btn" data-h="cancel">Cancel</button>`);
      const done = target => { endPick(); finish(x, target); };
      v.pickMode(region => done({ region }));
      h.querySelector('[data-h="arrow"]').onclick = () => { v.pickMode(null);
        hintBar(`<span><b>New arrow:</b> click where the arrowhead should touch, then drag to aim it.</span><button type="button" class="gs-btn" data-h="cancel">Cancel</button>`)
          .querySelector('[data-h="cancel"]').onclick = endPick;
        place(p => done({ point: p.point, angle: p.angle })); };
      h.querySelector('[data-h="list"]').onclick = () => listPick(h.querySelector('[data-h="list"]'), region => done({ region }));
      h.querySelector('[data-h="cancel"]').onclick = endPick;
    }
    function finish(x, target){
      const t0 = x.id ? d.terms.find(t => t.id === x.id) : null, id = t0 ? t0.id : newId(x.text);
      const t = target.region ? { id, region: target.region, example: 0, show: t0 && t0.region ? t0.show || 'both' : 'both', point: null, angle: t0 ? t0.angle : null }
        : { id, region: null, example: null, show: 'arrow', point: target.point, angle: target.angle == null ? null : target.angle };
      d.terms = d.terms.filter(z => z.id !== id).concat([t]);
      if (!t0 && rt) rt.linkTerm(id, x.from, x.to); else { refresh(); ctx.changed(); }
      setTimeout(() => { termPop(id); v.pin(id, true); }, 60);
    }
    // structures by name, unmarked ones too (with a badge)
    function listPick(anchor, cb){
      const R = GuidedSlide.regions(s), marked = r => GuidedSlide.spots(r).some(Boolean);
      const p = Admin.meKinds.popover(anchor, `<header><b>Structures on this slide</b></header><input type="search" class="me-find" placeholder="Find a structure" aria-label="Find a structure">
        <div class="me-rlist">${R.map(r => `<button type="button" data-r="${esc(r.id)}">${esc(r.label || r.id)}${marked(r) ? '' : '<em class="me-badge">Not marked yet</em>'}</button>`).join('') || '<p class="empty">No structures on this slide.</p>'}</div>`, ctx);
      p.classList.add('me-keep');
      p.querySelector('.me-find').oninput = e => { const q = norm(e.target.value).trim(); p.querySelectorAll('[data-r]').forEach(b => { b.hidden = !!q && !norm(b.textContent).includes(q); }); };
      p.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { Admin.meKinds.close(); cb(b.dataset.r); });
      p.querySelector('.me-find').focus();
    }
    // place an arrow: click for the tip, drag to aim (the tail follows the pointer); panning is off meanwhile
    function place(cb){
      const osd = v.osd; if (!osd) return;
      const stage = v.el; let tip = null, drag = false;
      const at = e => { const r = stage.getBoundingClientRect(), { W, H } = v.size;
        const p = osd.viewport.viewerElementToImageCoordinates(new OpenSeadragon.Point(e.clientX - r.left, e.clientY - r.top));
        return [Math.min(1, Math.max(0, Math.round(p.x / W * 1e5) / 1e5)), Math.min(1, Math.max(0, Math.round(p.y / H * 1e5) / 1e5))]; };
      let last = null;
      const down = e => { if (e.target.closest('.gs-btn, .gs-drawer, .me-hint, .me-viewbtns')) return; e.preventDefault(); e.stopPropagation();
        tip = { point: at(e), x: e.clientX, y: e.clientY }; drag = true; last = { point: tip.point, angle: null }; stage.setPointerCapture(e.pointerId); };
      const move = e => { if (!drag) return; e.stopPropagation(); const dx = e.clientX - tip.x, dy = e.clientY - tip.y;
        if (Math.hypot(dx, dy) > 12) last = { point: tip.point, angle: Math.round(((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360) }; };
      const up = e => { if (!drag) return; e.stopPropagation(); drag = false; place.off(); cb(last); };
      place.off = () => { stage.removeEventListener('pointerdown', down, true); stage.removeEventListener('pointermove', move, true); stage.removeEventListener('pointerup', up, true);
        osd.setMouseNavEnabled(true); stage.classList.remove('ge-placing'); place.off = null; };
      stage.addEventListener('pointerdown', down, true); stage.addEventListener('pointermove', move, true); stage.addEventListener('pointerup', up, true);
      osd.setMouseNavEnabled(false); stage.classList.add('ge-placing');
    }

    // ---- one linked term: what it points at and how it shows ----
    function termPop(id, el){
      endPick();
      const t = d.terms.find(z => z.id === id), lab = L()[id] || id;
      const span = el || host.querySelector(`.rt-term[data-term="${CSS.escape(id)}"]`) || host;
      if (!t) { startPick({ id, text: lab }); return; }
      const r = regionOf(s, t), S = r ? GuidedSlide.spots(r) : [], bad = broken(s, t), w = !bad && t.region ? stat(s, t) : 'ok';
      const seg = (name, opts, cur, off) => `<span class="me-seg" role="group" aria-label="${name}">${opts.map(([k, l]) => `<button type="button" data-${name}="${k}" aria-pressed="${String(cur) === k}"${off && off(k) ? ' disabled' : ''}>${l}</button>`).join('')}</span>`;
      const p = Admin.meKinds.popover(span, `<header><b>"${esc(lab)}"</b><button type="button" class="btn sm" data-x="close">Done</button></header>
        <p>${bad ? `<span class="me-red">${t.region ? 'Its structure is no longer on this slide.' : 'The arrow is not placed yet.'}</span>` : t.region ? `Points at <b>${esc(r.label || r.id)}</b>` : 'Points with an arrow placed on the slide.'}
          ${w === 'unmarked' ? '<em class="me-badge">Not marked yet</em>' : w === 'example' ? '<em class="me-badge">Example not marked</em>' : ''}</p>
        ${S.length > 1 ? `<label class="f"><span>Which example</span><select data-x="ex">${S.map((x, n) => `<option value="${n}"${n === (t.example | 0) ? ' selected' : ''}>${n ? `Example ${n + 1}` : 'Its own spot'}${x ? '' : ' (not marked yet)'}</option>`).join('')}</select></label>` : ''}
        <p class="me-prow"><span>Show on hover</span>${seg('show', [['arrow', 'Arrow'], ['outline', 'Outline'], ['both', 'Both']], t.region ? t.show || 'both' : 'arrow', k => !t.region && k !== 'arrow')}</p>
        <p class="me-prow"><span>Arrow angle</span>${seg('ang', [['auto', 'Auto'], ['set', 'Set']], t.angle == null ? 'auto' : 'set')}
          <input type="range" min="0" max="345" step="15" data-x="deg" value="${t.angle == null ? 225 : t.angle}"${t.angle == null ? ' hidden' : ''} aria-label="Angle in degrees"><output>${t.angle == null ? '' : t.angle + '°'}</output></p>
        <p class="row">${!t.region ? '<button type="button" class="btn sm" data-x="move"><i data-lucide="move"></i>Place the arrow again</button>' : ''}
          <button type="button" class="btn sm" data-x="repoint"><i data-lucide="crosshair"></i>Point at something else</button>
          <button type="button" class="btn sm danger" data-x="unlink"><i data-lucide="unlink"></i>Unlink</button></p>`, ctx);
      p.classList.add('me-keep');
      const redraw = () => { refresh(); ctx.changed(); if (!broken(s, t)) v.pin(id, true); };
      p.querySelector('[data-x="close"]').onclick = () => Admin.meKinds.close();
      if (p.querySelector('[data-x="ex"]')) p.querySelector('[data-x="ex"]').onchange = e => { t.example = +e.target.value; redraw(); termPop(id, el); };
      p.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { if (!t.region) return; t.show = b.dataset.show; redraw(); termPop(id, el); });
      p.querySelectorAll('[data-ang]').forEach(b => b.onclick = () => { t.angle = b.dataset.ang === 'auto' ? null : 225; redraw(); termPop(id, el); });
      const deg = p.querySelector('[data-x="deg"]'); deg.oninput = () => { t.angle = +deg.value; p.querySelector('output').textContent = t.angle + '°'; redraw(); };
      if (p.querySelector('[data-x="move"]')) p.querySelector('[data-x="move"]').onclick = () => { Admin.meKinds.close();
        hintBar(`<span><b>Move the arrow:</b> click where the arrowhead should touch, then drag to aim it.</span><button type="button" class="gs-btn" data-h="cancel">Cancel</button>`)
          .querySelector('[data-h="cancel"]').onclick = endPick;
        place(x => { hintBar(null); t.point = x.point; if (x.angle != null) t.angle = x.angle; redraw(); termPop(id, el); }); };
      p.querySelector('[data-x="repoint"]').onclick = () => { Admin.meKinds.close(); startPick({ id, text: lab }); };
      p.querySelector('[data-x="unlink"]').onclick = () => { Admin.meKinds.close(); if (rt) rt.unlinkTerm(id); d.terms = d.terms.filter(z => z.id !== id); refresh(); ctx.changed(); };
      if (!ctx.ed) Admin.readOnly(p);
      if (!bad) v.pin(id, true);
    }
  }
  return { decorate, unmarked };
})();
