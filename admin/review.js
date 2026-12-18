// Task mode for checking AI outlines (admin/review.html?slide=<id>[&need=1][&draft=<shape id>]).
// Caleb, Dec 17, 2026: tasks get only what is needed to finish them. One outline at a time, zoomed in, three answers:
// Looks right (accepted, as the spot when the structure has none or only a rough box, otherwise as one more example),
// Redraw it (he draws the outline himself right here; it is accepted with his shape), Wrong (rejected). No dialogs.
// Redraw: drag to draw; lifting the mouse pauses (zoom with the wheel, hold Space to move), pressing again continues
// the same outline; Save closes it. Accept goes through atlas_set_draft_status, then the redrawn geometry is written
// onto that accepted shape with Atlas.saveSlide on the fresh document the accept returned.
// Fix part of it (F): erase the wrong stretch and draw the new piece onto the outline (wireframe/outline-fix.js); saved the same way.
Admin.review = (() => {
  const $ = id => document.getElementById(id);
  const P = new URLSearchParams(location.search);
  const SID = P.get('slide') || '', NEED = P.get('need') === '1', HIGH = 0.85;
  let G = null, doc = null, osd = null, W = 1, H = 1, queue = [], pos = 0, busy = false;
  let wantDraft = P.get('draft') || '';
  // drawing state: strokes is a list of point lists in image fractions; the outline is all strokes joined in order
  let drawing = false, strokes = [], live = null, space = false;
  const BLUE = '#2f80ed', GOLD = '#f2b705';   // blue vs gold: he is colorblind (no red vs green or orange)
  const r4 = v => +v.toFixed(4);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const st = (t, k = '') => { const e = $('rvStatus'); e.textContent = t || ''; e.className = 'rv-status ' + k; };
  const cur = () => queue[pos] || null;
  const fullUrl = (x) => `../wireframe/slide.html?slide=${encodeURIComponent(SID)}&mode=edit&backend=supabase`
    + (x ? `#s=${encodeURIComponent(x.r.id)}&d=${encodeURIComponent(x.d.id)}` : '');

  function build(){
    queue = [];
    (doc.regions || []).forEach(r => (r && r.ai_drafts || []).forEach(d => {
      if (d.status !== 'ai_draft' || !(d.box || (d.outline && d.outline.length))) return;
      if (NEED && d.confidence != null && +d.confidence >= HIGH) return;
      queue.push({ r, d });
    }));
  }
  const rough = r => !!r.box && !(r.outline && r.outline.length);
  const asExample = r => !(rough(r) || (!r.box && !r.outline));

  // ---- the viewer ----
  function toScreen(x, y){ const p = osd.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(x * W, y * H)); return [p.x, p.y]; }
  function toImage(e){ const rect = $('ink').getBoundingClientRect();
    const p = osd.viewport.viewerElementToImageCoordinates(new OpenSeadragon.Point(e.clientX - rect.left, e.clientY - rect.top));
    return [Math.min(1, Math.max(0, p.x / W)), Math.min(1, Math.max(0, p.y / H))]; }
  function shapePts(d){ if (d.outline && d.outline.length) return d.outline;
    const [x, y, w, h] = d.box; return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]]; }
  function draw(){
    const svg = $('ink'); if (!osd || !W) { svg.innerHTML = ''; return; }
    const x = cur(); let h = '';
    const poly = (ring, col, close, dash) => { const pts = ring.map(([a, b]) => toScreen(a, b).map(v => v.toFixed(1)).join(',')).join(' ');
      const tag = close ? 'polygon' : 'polyline';
      return `<${tag} points="${pts}" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>`
        + `<${tag} points="${pts}" fill="${close ? 'rgba(47,128,237,.10)' : 'none'}" stroke="${col}" stroke-width="2.5" stroke-linejoin="round"${dash ? ' stroke-dasharray="7 5"' : ''}/>`; };
    if (x && !drawing) shapePts(x.d).forEach(ring => { h += poly(ring, BLUE, true); });
    if (x && drawing) { shapePts(x.d).forEach(ring => { h += `<polygon points="${ring.map(([a, b]) => toScreen(a, b).join(',')).join(' ')}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.5" stroke-dasharray="4 4"/>`; });
      const all = strokes.flat().concat(live || []);
      if (all.length > 1) h += poly(all, GOLD, false);
      if (all.length > 2) { const a = toScreen(...all[all.length - 1]), b = toScreen(...all[0]);
        h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${GOLD}" stroke-width="1.5" stroke-dasharray="3 5"/>`; } }
    svg.innerHTML = h;
  }
  function zoomTo(d){
    const ring = shapePts(d).flat(), xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
    let x0 = Math.min(...xs) * W, x1 = Math.max(...xs) * W, y0 = Math.min(...ys) * H, y1 = Math.max(...ys) * H;
    const w = Math.max((x1 - x0) * 2.4, 400), h = Math.max((y1 - y0) * 2.4, 300), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    osd.viewport.fitBounds(osd.viewport.imageToViewportRectangle(cx - w / 2, cy - h / 2, w, h), false);
  }

  // ---- one outline at a time ----
  function show(){
    stopDraw(true);
    const x = cur();
    $('rvCount').textContent = queue.length ? `Outline ${pos + 1} of ${queue.length} left to check` : '';
    $('rvDone').hidden = !!x; $('decide').hidden = !x; document.querySelector('.rv-ask').hidden = !x; $('noteBox').hidden = !x;
    $('rvFull').href = fullUrl(x);
    if (!x) { draw(); return; }
    $('rvName').textContent = x.r.label || x.r.id;
    $('rvLook').innerHTML = x.r.identify ? `<b>Look for:</b> ${esc(x.r.identify)}` : '';
    $('noteTxt').value = ''; $('noteBox').open = false;
    if (osd && W > 1) zoomTo(x.d);
    draw();
  }
  async function reload(keepId){
    doc = await Atlas.getSlide(SID); build();
    const k = keepId ? queue.findIndex(q => q.d.id === keepId) : -1;
    if (k >= 0) pos = k; else if (pos >= queue.length) pos = 0;
  }
  async function decide(kind, fixed){
    const x = cur(); if (!x || busy) return; busy = true;
    const next = queue[(pos + 1) % queue.length]; const nextId = next && next.d.id !== x.d.id ? next.d.id : '';
    try {
      st(kind === 'no' ? 'Removing it...' : 'Saving...');
      const ex = asExample(x.r);
      const res = await Atlas.setDraftStatus(x.d.id, kind === 'no' ? 'rejected' : 'accepted', ex);
      if (kind === 'redraw') {
        const rings = fixed || [strokes.flat().map(([a, b]) => [r4(a), r4(b)])], pts = rings.flat(), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)].map(r4);
        const r = (res.regions || []).find(q => q.id === x.r.id);
        const tgt = !r ? null : ex ? (r.examples || [])[(r.examples || []).length - 1] : r;
        if (!tgt) throw new Error('could not find the accepted outline to update');
        tgt.outline = rings; tgt.box = box; delete tgt.marker; delete tgt.angle;
        await Atlas.saveSlide(res, `Redrew the AI outline of ${x.r.label || x.r.id} in the outline check`);
      }
      await reload(nextId);
      st(kind === 'no' ? 'Removed.' : kind === 'redraw' ? 'Your outline is saved.' : 'Saved.', 'ok');
      show();
    } catch (e) { st('That did not save: ' + e.message, 'err'); }
    busy = false;
  }
  function startFix(){
    const x = cur(); if (!x || !osd || busy) return; stopDraw(true);
    $('decide').hidden = true; st('');
    window.OutlineFix.start({ osd, W, H, rings: shapePts(x.d), label: x.r.label || x.r.id,
      onSave: rings => { $('decide').hidden = false; $('ink').style.visibility = '';
        if (!rings.length) { st('Nothing was left to save.', 'err'); return; } decide('redraw', rings); },
      onCancel: () => { $('decide').hidden = false; $('ink').style.visibility = ''; } });
    $('ink').style.visibility = 'hidden';
  }
  function skip(){ if (queue.length < 2) { st('This is the last one left.'); return; } pos = (pos + 1) % queue.length; st(''); show(); }

  // ---- redraw ----
  function hint(t){ const h = $('rvHint'); h.hidden = !t; h.textContent = t || ''; }
  function startDraw(){
    if (!cur()) return; drawing = true; strokes = []; live = null;
    $('decide').hidden = true; $('drawing').hidden = false; $('dDone').disabled = true; $('dUndo').disabled = true;
    document.querySelector('.rv-view').classList.add('draw'); osd.setMouseNavEnabled(false);
    hint('Drag along the edge. Let go to pause: scroll to zoom, hold Space and drag to move. Press again to keep going.'); st(''); draw();
  }
  function stopDraw(silent){
    if (!drawing && silent) { $('drawing').hidden = true; return; }
    drawing = false; strokes = []; live = null; space = false;
    document.querySelector('.rv-view').classList.remove('draw', 'pan'); if (osd) osd.setMouseNavEnabled(true);
    $('drawing').hidden = true; $('decide').hidden = !cur(); hint(''); draw();
  }
  function wireInk(){
    const ink = $('ink'); let last = null;
    ink.addEventListener('pointerdown', e => { if (!drawing || space || e.button !== 0) return; e.preventDefault();
      ink.setPointerCapture(e.pointerId); live = [toImage(e)]; last = [e.clientX, e.clientY]; draw(); });
    ink.addEventListener('pointermove', e => { if (!live) return;
      if (Math.hypot(e.clientX - last[0], e.clientY - last[1]) < 3) return;
      last = [e.clientX, e.clientY]; live.push(toImage(e)); draw(); });
    const up = () => { if (!live) return; if (live.length > 1) strokes.push(live); live = null;
      const n = strokes.flat().length; $('dDone').disabled = n < 3; $('dUndo').disabled = !strokes.length; draw(); };
    ink.addEventListener('pointerup', up); ink.addEventListener('pointercancel', up);
    ink.addEventListener('wheel', e => { if (!drawing) return; e.preventDefault();
      const rect = ink.getBoundingClientRect(), at = osd.viewport.pointFromPixel(new OpenSeadragon.Point(e.clientX - rect.left, e.clientY - rect.top));
      osd.viewport.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, at); osd.viewport.applyConstraints(); }, { passive: false });
  }
  const setSpace = on => { if (!drawing || space === on) return; space = on; document.querySelector('.rv-view').classList.toggle('pan', on); osd.setMouseNavEnabled(on); };

  function keys(e){
    if (e.target.closest('textarea, input')) return;
    if (e.code === 'Space') { if (drawing) { e.preventDefault(); setSpace(e.type === 'keydown'); } return; }
    if (e.type !== 'keydown' || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (drawing) { if (k === 'enter' && !$('dDone').disabled) decide('redraw'); else if (k === 'escape') stopDraw(); return; }
    if (window.OutlineFix && OutlineFix.active()) return;
    if (k === 'f') { startFix(); return; }
    if (k === 'y') decide('yes'); else if (k === 'n') decide('no'); else if (k === 'r') startDraw(); else if (k === 's') skip();
  }
  async function saveNote(){
    const x = cur(), v = $('noteTxt').value.trim(); if (!x || !v) return;
    try { st('Saving the note...');
      const d = await Atlas.getSlide(SID), r = (d.regions || []).find(q => q.id === x.r.id); if (!r) throw new Error('structure not found');
      const p = G.profile || {};
      (r.review_notes = r.review_notes || []).push({ note: v, by: p.display_name || p.username || p.email || 'editor', at: new Date().toISOString(), draft: x.d.id });
      await Atlas.saveSlide(d, 'Note for Claude from the outline check'); $('noteTxt').value = ''; $('noteBox').open = false; st('Note saved.', 'ok');
    } catch (e) { st('The note did not save: ' + e.message, 'err'); }
  }

  async function start(){
    G = await Admin.gate(); if (!G) return;
    if (window.lucide) lucide.createIcons();
    if (!SID) { $('rvSlide').textContent = 'No slide given'; return; }
    if (!Admin.canEdit(G.profile)) st('Your account can look but not decide. Ask Caleb or Thirth for editor access.', 'err');
    try { await reload(); } catch (e) { st('Could not open the slide: ' + e.message, 'err'); return; }
    $('rvSlide').textContent = doc.title || SID;
    if (wantDraft) { const k = queue.findIndex(q => q.d.id === wantDraft); if (k >= 0) pos = k; else st('That outline was already checked. Here is the next one.'); wantDraft = ''; }
    $('bYes').onclick = () => decide('yes'); $('bNo').onclick = () => decide('no'); $('bSkip').onclick = skip; $('bRedraw').onclick = startDraw; $('bFix').onclick = startFix;
    $('dDone').onclick = () => decide('redraw'); $('dCancel').onclick = () => stopDraw();
    $('dUndo').onclick = () => { strokes.pop(); $('dUndo').disabled = !strokes.length; $('dDone').disabled = strokes.flat().length < 3; draw(); };
    $('noteSave').onclick = saveNote;
    document.addEventListener('keydown', keys); document.addEventListener('keyup', keys);
    const img = doc.image || {};
    if (!img.file) { st('This slide has no image yet.', 'err'); show(); return; }
    OpenSeadragon.setImageFormatsSupported({ webp: true });
    osd = OpenSeadragon({ element: $('osd'), tileSources: `../images/${img.file}`, showNavigationControl: false, showNavigator: true,
      navigatorPosition: 'TOP_LEFT', navigatorSizeRatio: 0.14, maxZoomPixelRatio: 2.2, visibilityRatio: 0.5, crossOriginPolicy: 'Anonymous',
      gestureSettingsMouse: { clickToZoom: false, dblClickToZoom: true } });
    osd.addHandler('open', () => { const sz = osd.world.getItemAt(0).getContentSize(); W = sz.x; H = sz.y; show(); });
    osd.addHandler('update-viewport', draw); osd.addHandler('resize', draw);
    wireInk(); show();
  }
  return { start };
})();
