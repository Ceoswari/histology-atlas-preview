// Fix part of an outline (Caleb, Dec 17, 2026): when a large structure is close but not quite right, faculty erase the
// wrong stretch and draw the new piece, which joins onto the outline that is already there. Nothing else is redrawn.
//
//   Erase (E): drag over the outline; the part under the brush goes and leaves loose ends (gold dots).
//   Draw (D):  drag from one loose end to the other; the new line joins both and the outline closes again.
//              Starting and ending ON the outline (no erasing first) also works: the stretch between those two
//              points is replaced by what you drew (the shorter way round).
//   Undo (Cmd+Z or the button), Save (Enter), Cancel (Esc). Scroll zooms, hold Space and drag to move.
//
// One controller, used by the slide editor, the check view and the task screen (admin/review.html):
//   OutlineFix.start({ osd, W, H, rings, label, onSave(rings), onCancel() })
// rings are lists of [x, y] in image fractions; the drawing is even-odd, so an inner ring is a hole and stays one.
// Blue and gold only (Caleb is colorblind).
window.OutlineFix = (() => {
  const BLUE = '#2f80ed', GOLD = '#f2b705', BRUSH = 14, SNAP = 26;   // screen pixels
  let S = null;

  // ---- geometry, in image pixels ----
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const segDist2 = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    return [d2(p, [a[0] + t * dx, a[1] + t * dy]), t]; };
  const len = pts => pts.reduce((s, p, i) => i ? s + Math.sqrt(d2(p, pts[i - 1])) : 0, 0);
  const segs = path => { const n = path.pts.length, out = []; for (let i = 0; i < n - 1; i++) out.push([i, i + 1]); if (path.closed && n > 2) out.push([n - 1, 0]); return out; };
  // split long segments near p into short steps, so the brush cuts where it is rather than at the nearest corner
  function densifyNear(path, p, r){
    const out = [], n = path.pts.length, step = Math.max(r / 3, 0.5);
    for (let i = 0; i < n; i++) { const a = path.pts[i], b = path.pts[(i + 1) % n]; out.push(a);
      if (i === n - 1 && !path.closed) break;
      if (segDist2(p, a, b)[0] > r * r * 4) continue;
      const k = Math.ceil(Math.sqrt(d2(a, b)) / step); for (let s = 1; s < k; s++) out.push([a[0] + (b[0] - a[0]) * s / k, a[1] + (b[1] - a[1]) * s / k]); }
    path.pts = out;
  }
  // runs of kept points; a closed ring is rotated so a run never wraps across the start
  function runs(path, keep){
    const n = path.pts.length, idx = [...Array(n).keys()];
    if (path.closed) { const g = keep.indexOf(false); if (g < 0) return [path]; idx.push(...idx.splice(0, g + 1)); }
    const out = []; let cur = [];
    idx.forEach(i => { if (keep[i]) cur.push(path.pts[i]); else { if (cur.length >= 2) out.push({ pts: cur, closed: false }); cur = []; } });
    if (cur.length >= 2) out.push({ pts: cur, closed: false });
    return out;
  }
  function erase(p, r){
    let hit = false; const next = [];
    S.paths.forEach(path => {
      if (!path.pts.some((q, i, a) => i < a.length - 1 || path.closed ? segDist2(p, q, a[(i + 1) % a.length])[0] <= r * r : d2(p, q) <= r * r)) { next.push(path); return; }
      densifyNear(path, p, r);
      const keep = path.pts.map(q => d2(p, q) > r * r);
      if (keep.every(Boolean)) { next.push(path); return; }
      hit = true; next.push(...runs(path, keep));
    });
    S.paths = next; return hit;
  }
  // loose ends of open pieces near q: { k: piece index, end: 0 start / 1 end, d }
  function nearEnd(q, r, skip){
    let best = null;
    S.paths.forEach((path, k) => { if (path.closed) return;
      [0, 1].forEach(end => { if (skip && skip.k === k && skip.end === end) return;
        const e = end ? path.pts[path.pts.length - 1] : path.pts[0], d = d2(q, e);
        if (d <= r * r && (!best || d < best.d)) best = { k, end, d }; }); });
    return best;
  }
  // nearest point on a closed ring: { k, i (segment start), t, d }
  function nearRing(q, r){
    let best = null;
    S.paths.forEach((path, k) => { if (!path.closed) return;
      segs(path).forEach(([i, j]) => { const [d, t] = segDist2(q, path.pts[i], path.pts[j]); if (d <= r * r && (!best || d < best.d)) best = { k, i, t, d }; }); });
    return best;
  }
  const orient = (path, endAtTail) => endAtTail ? path.pts.slice() : path.pts.slice().reverse();
  // a drawn stroke s (image pixels), with snap radius r
  function stroke(s, r){
    if (s.length < 2) return 'short';
    const a = nearEnd(s[0], r), b = nearEnd(s[s.length - 1], r, a);
    if (a && b && a.k === b.k) {                                     // from one loose end of a piece to its other end: closes it
      const P = S.paths[a.k], pts = orient(P, a.end === 1).concat(s.slice(1, -1));
      S.paths[a.k] = { pts, closed: pts.length >= 3 }; return 'closed';
    }
    if (a && b) {                                                    // joins two pieces into one
      const A = orient(S.paths[a.k], a.end === 1), B = orient(S.paths[b.k], b.end === 0).slice();
      const joined = { pts: A.concat(s.slice(1, -1), b.end === 0 ? B : B.reverse()), closed: false };
      S.paths = S.paths.filter((_, k) => k !== a.k && k !== b.k).concat(joined);
      const z = nearEnd(joined.pts[0], r * 0.6), last = joined.pts[joined.pts.length - 1];
      if (Math.sqrt(d2(joined.pts[0], last)) <= r * 0.6 && joined.pts.length >= 3) joined.closed = true;
      return joined.closed ? 'closed' : 'joined';
    }
    if (a || b) {                                                    // carries one loose end further
      const e = a || b, P = S.paths[e.k], ss = a ? s.slice(1) : s.slice(0, -1).reverse();
      S.paths[e.k] = { pts: orient(P, e.end === 1).concat(ss), closed: false }; return 'extended';
    }
    const u = nearRing(s[0], r), v = nearRing(s[s.length - 1], r);
    if (u && v && u.k === v.k) {                                     // from the outline back to the outline: reshape that stretch
      const P = S.paths[u.k], n = P.pts.length, at = (w) => { const A = P.pts[w.i], B = P.pts[(w.i + 1) % n]; return [A[0] + (B[0] - A[0]) * w.t, A[1] + (B[1] - A[1]) * w.t]; };
      const pu = at(u), pv = at(v), fu = u.i + u.t, fv = v.i + v.t;
      // walk the ring forward from u to v (arc1) and from v to u (arc2), keeping the corners in between
      const walk = (f0, f1) => { const out = []; let i = Math.floor(f0) + 1; const stop = f1 >= f0 ? f1 : f1 + n;
        for (let g = Math.floor(f0) + 1; g <= stop; g++) out.push(P.pts[g % n]); return out; };
      const arc1 = walk(fu, fv), arc2 = walk(fv, fu);
      const keep = len([pu, ...arc1, pv]) <= len([pv, ...arc2, pu]) ? [pv, ...arc2, pu] : null;   // replace the shorter stretch
      const pts = keep ? s.concat(arc2) : s.slice().reverse().concat(arc1);
      if (pts.length >= 3) { S.paths[u.k] = { pts, closed: true }; return 'reshaped'; }
    }
    S.paths.push({ pts: s.slice(), closed: false }); return 'loose';
  }

  // ---- overlay ----
  const px = q => { const p = S.osd.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(q[0], q[1])); return [p.x, p.y]; };
  const scale = () => { const a = S.osd.viewport.viewerElementToImageCoordinates(new OpenSeadragon.Point(0, 0)), b = S.osd.viewport.viewerElementToImageCoordinates(new OpenSeadragon.Point(100, 0)); return (b.x - a.x) / 100; };
  const at = e => { const rc = S.svg.getBoundingClientRect(); const p = S.osd.viewport.viewerElementToImageCoordinates(new OpenSeadragon.Point(e.clientX - rc.left, e.clientY - rc.top)); return [p.x, p.y]; };
  function render(){
    if (!S) return; let h = '';
    const pl = (pts, closed, col) => { const p = pts.map(q => px(q).map(v => v.toFixed(1)).join(',')).join(' '), tag = closed ? 'polygon' : 'polyline';
      return `<${tag} points="${p}" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><${tag} points="${p}" fill="${closed ? 'rgba(47,128,237,.10)' : 'none'}" stroke="${col}" stroke-width="2.5" stroke-linejoin="round"/>`; };
    S.paths.forEach(p => { h += pl(p.pts, p.closed, p.closed ? BLUE : GOLD); });
    S.paths.forEach(p => { if (p.closed) return; [p.pts[0], p.pts[p.pts.length - 1]].forEach(q => { const [x, y] = px(q);
      h += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" fill="${GOLD}" stroke="#111" stroke-width="2"/>`; }); });
    if (S.live && S.live.length > 1) h += pl(S.live, false, GOLD);
    if (S.mode === 'erase' && S.cursor) h += `<circle cx="${S.cursor[0]}" cy="${S.cursor[1]}" r="${BRUSH}" fill="rgba(255,255,255,.25)" stroke="#111" stroke-width="1.5" stroke-dasharray="3 3"/>`;
    S.svg.innerHTML = h;
    const open = S.paths.filter(p => !p.closed).length;
    S.bar.querySelector('[data-of=save]').textContent = open && S.warned ? `Close ${open} gap${open > 1 ? 's' : ''} straight and save` : 'Save (Enter)';
    S.bar.querySelector('[data-of=undo]').disabled = !S.hist.length;
    S.bar.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === S.mode));
    S.svg.style.cursor = S.space ? 'grab' : S.mode === 'erase' ? 'none' : 'crosshair';
  }
  const snap = () => { S.warned = false; S.hist.push(JSON.stringify(S.paths)); };
  function say(t){ S.bar.querySelector('.of-msg').textContent = t; }
  function setMode(m){ S.mode = m; say(m === 'erase' ? 'Erase: drag over the part that is wrong. Loose ends turn gold.'
    : 'Draw: drag from one gold end to the other. You can also go from the outline back to the outline to reshape that stretch.'); render(); }
  function finish(save){
    if (!S) return; const s = S; S = null;
    removeEventListener('keydown', s.keys, true); removeEventListener('keyup', s.keys, true);
    s.osd.removeHandler('update-viewport', render); s.osd.setMouseNavEnabled(true); s.svg.remove(); s.bar.remove();
    if (!save) { s.onCancel && s.onCancel(); return; }
    const r4 = v => +v.toFixed(4);
    const rings = s.paths.filter(p => p.pts.length >= 3).map(p => p.pts.map(([x, y]) => [r4(Math.min(1, Math.max(0, x / s.W))), r4(Math.min(1, Math.max(0, y / s.H)))]))
      .map(ring => ring.filter((q, i, a) => !i || q[0] !== a[i - 1][0] || q[1] !== a[i - 1][1])).filter(ring => ring.length >= 3);
    s.onSave(rings);
  }

  function start(o){
    if (S) finish(false);
    if (!o.rings || !o.rings.length) return false;
    const host = o.osd.element;
    S = Object.assign({ mode: 'erase', hist: [], live: null, space: false, cursor: null }, o);
    S.paths = o.rings.map(r => ({ pts: r.map(([x, y]) => [x * o.W, y * o.H]), closed: true }));
    S.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Object.assign(S.svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: 30, touchAction: 'none' });
    host.style.position = host.style.position || 'relative'; host.appendChild(S.svg);
    S.bar = document.createElement('div'); S.bar.className = 'of-bar';
    S.bar.innerHTML = `<b>Fix part${o.label ? ' of ' + String(o.label).replace(/[<&]/g, '') : ''}</b>`
      + `<button data-mode="erase" title="Erase (E)">Erase</button><button data-mode="draw" title="Draw (D)">Draw</button>`
      + `<button data-of="undo" title="Undo (Cmd+Z)">Undo</button><button data-of="save" class="of-save">Save (Enter)</button><button data-of="cancel">Cancel (Esc)</button>`
      + `<span class="of-msg"></span><span class="of-hint">Scroll to zoom. Hold Space and drag to move.</span>`;
    Object.assign(S.bar.style, { position: 'absolute', left: '50%', top: '10px', transform: 'translateX(-50%)', zIndex: 31, background: '#fff', color: '#111',
      border: '1px solid #c9cfd6', borderRadius: '10px', boxShadow: '0 4px 16px rgba(0,0,0,.18)', padding: '8px 10px', display: 'flex', flexWrap: 'wrap',
      gap: '6px', alignItems: 'center', maxWidth: '92%', font: '13px/1.35 system-ui, sans-serif' });
    if (!document.getElementById('ofCss')) { const st = document.createElement('style'); st.id = 'ofCss';
      st.textContent = `.of-bar button{font:inherit;border:1px solid #c9cfd6;background:#f6f8fa;border-radius:7px;padding:4px 10px;cursor:pointer}
        .of-bar button.on{background:${BLUE};border-color:${BLUE};color:#fff}.of-bar button:disabled{opacity:.45;cursor:default}
        .of-bar .of-save{background:#1f5fae;border-color:#1f5fae;color:#fff}.of-bar .of-msg{flex-basis:100%;color:#333}.of-bar .of-hint{color:#666;font-size:12px}`;
      document.head.appendChild(st); }
    host.appendChild(S.bar);
    S.bar.addEventListener('pointerdown', e => e.stopPropagation());
    S.bar.onclick = e => { const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.mode) setMode(b.dataset.mode);
      else if (b.dataset.of === 'undo') undo(); else if (b.dataset.of === 'save') trySave(); else if (b.dataset.of === 'cancel') finish(false); };
    o.osd.setMouseNavEnabled(false);
    let down = false, last = null, erased = false;
    S.svg.addEventListener('pointerdown', e => { if (!S || S.space || e.button !== 0) return; e.preventDefault(); e.stopPropagation();
      S.svg.setPointerCapture(e.pointerId); down = true; last = [e.clientX, e.clientY];
      if (S.mode === 'erase') { snap(); erased = erase(at(e), BRUSH * scale()); render(); } else { S.live = [at(e)]; render(); } });
    S.svg.addEventListener('pointermove', e => { if (!S) return; const rc = S.svg.getBoundingClientRect(); S.cursor = [e.clientX - rc.left, e.clientY - rc.top];
      if (down && Math.hypot(e.clientX - last[0], e.clientY - last[1]) >= 3) { last = [e.clientX, e.clientY];
        if (S.mode === 'erase') { erased = erase(at(e), BRUSH * scale()) || erased; } else S.live.push(at(e)); }
      render(); });
    const up = () => { if (!S || !down) return; down = false;
      if (S.mode === 'erase') { if (!erased) S.hist.pop(); else say('Erased. Switch to Draw (D) and drag from one gold end to the other.'); erased = false; }
      else { const s = S.live; S.live = null; if (s && s.length > 1) { snap(); const r = stroke(s, SNAP * scale());
        say({ closed: 'Joined. The outline is closed again. Save, or keep fixing.', joined: 'Joined two pieces. Keep going to the next gold end.',
          extended: 'Line added to that end. Keep drawing to the other gold end.', reshaped: 'Reshaped that stretch. Save, or keep fixing.',
          loose: 'That line did not touch the outline or a gold end. Undo it, or start a stroke on a gold end.', short: '' }[r] || ''); } }
      render(); };
    S.svg.addEventListener('pointerup', up); S.svg.addEventListener('pointercancel', up);
    S.svg.addEventListener('pointerleave', () => { if (S) { S.cursor = null; render(); } });
    S.svg.addEventListener('wheel', e => { if (!S) return; e.preventDefault(); const rc = S.svg.getBoundingClientRect();
      const p = S.osd.viewport.pointFromPixel(new OpenSeadragon.Point(e.clientX - rc.left, e.clientY - rc.top));
      S.osd.viewport.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, p); S.osd.viewport.applyConstraints(); }, { passive: false });
    S.keys = e => { if (!S || e.target.closest && e.target.closest('textarea, input')) return;
      if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); const on = e.type === 'keydown'; if (S.space !== on) { S.space = on;
        S.svg.style.pointerEvents = on ? 'none' : 'auto'; S.osd.setMouseNavEnabled(on); render(); } return; }
      if (e.type !== 'keydown') return; const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); e.stopPropagation(); undo(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const act = { e: () => setMode('erase'), d: () => setMode('draw'), enter: () => trySave(), escape: () => finish(false) }[k];
      if (act) { e.preventDefault(); e.stopPropagation(); act(); } };
    addEventListener('keydown', S.keys, true); addEventListener('keyup', S.keys, true);
    o.osd.addHandler('update-viewport', render);
    setMode('erase'); return true;
  }
  // with gaps still open, the first Save only warns; a second Save closes each gap with a straight line
  function trySave(){ if (!S) return; const open = S.paths.filter(p => !p.closed).length;
    if (open && !S.warned) { S.warned = true; say(`${open} gap${open > 1 ? 's are' : ' is'} still open (gold dots). Draw across, or press Save again to close ${open > 1 ? 'them' : 'it'} with a straight line.`); return; }
    finish(true); }
  function undo(){ if (!S || !S.hist.length) return; S.paths = JSON.parse(S.hist.pop()); say('Undone.'); render(); }
  return { start, active: () => !!S, cancel: () => finish(false),
    _test: { load(paths){ S = { paths: JSON.parse(JSON.stringify(paths)) }; }, erase, stroke, get: () => S.paths, clear(){ S = null; } } };
})();
