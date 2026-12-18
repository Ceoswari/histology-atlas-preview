// Paint a structure (Caleb, Dec 18, 2026): "whatever is inside the painted area is considered the structure". For ring
// structures (a capsule, a mantle zone) and for structures too big to trace by hand.
//
//   Paint (B): drag to paint. Erase (E): drag to take paint away (a hole stays a hole: the drawing is even-odd).
//   Brush size: the slider, or [ and ]. Fill inside: paints every gap the paint surrounds (paint the border, then fill).
//   Undo (Cmd+Z), Save (Enter), Cancel (Esc). Scroll zooms, hold Space and drag to move.
//
// It starts from the outline that is already there (if any), so painting adds to it and erasing trims it. On Save the
// painted area is turned back into outline rings (its edge, holes included) and handed to onSave, like OutlineFix:
//   PaintTool.start({ osd, W, H, rings, label, onSave(rings), onCancel() })
// rings are lists of [x, y] in image fractions. Blue and gold only (Caleb is colorblind).
//
// How it works: the paint is a grid of cells in image pixels, kept in 256 x 256 tiles so only painted parts take memory.
// The cell size is set at the start from the zoom (about one screen pixel), kept fine enough for the outline being
// painted and coarse enough that a whole-capsule outline does not make a billion cells.
window.PaintTool = (() => {
  const BLUE = '#2f80ed', GOLD = '#f2b705', TS = 256, MAXCELLS = 40e6;
  let S = null;
  const key = (tx, ty) => tx + ',' + ty;

  // ---- the paint grid ----
  function tile(tx, ty, make){
    const k = key(tx, ty); let t = S.tiles.get(k);
    if (!t && make) { t = { tx, ty, a: new Uint8Array(TS * TS), cv: null, dirty: true }; S.tiles.set(k, t); }
    return t;
  }
  function touch(t){ if (S.undo && !S.undo.has(key(t.tx, t.ty))) S.undo.set(key(t.tx, t.ty), t.a.slice()); }
  function setCell(cx, cy, v){
    if (cx < 0 || cy < 0 || cx >= S.GW || cy >= S.GH) return;
    const tx = Math.floor(cx / TS), ty = Math.floor(cy / TS), t = tile(tx, ty, v);
    if (!t) return; const i = (cy - ty * TS) * TS + (cx - tx * TS);
    if (t.a[i] === v) return; touch(t); t.a[i] = v; t.dirty = true;
  }
  // a round brush of radius r (image pixels) at p (image pixels)
  function stamp(p, r, v){
    const c = S.cell, cx = p[0] / c, cy = p[1] / c, rc = Math.max(0.5, r / c), r2 = rc * rc;
    for (let y = Math.floor(cy - rc); y <= Math.ceil(cy + rc); y++) for (let x = Math.floor(cx - rc); x <= Math.ceil(cx + rc); x++)
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r2) setCell(x, y, v);
  }
  function stroke(a, b, r, v){
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / Math.max(r / 2, S.cell)));
    for (let i = 1; i <= n; i++) stamp([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n], r, v);
  }
  // fill the existing outline into the grid (even-odd, one scanline per row of cells)
  function rasterize(rings){
    const c = S.cell, E = [];
    rings.forEach(g => g.forEach((p, i) => { const q = g[(i + 1) % g.length]; E.push([p[0] * S.W, p[1] * S.H, q[0] * S.W, q[1] * S.H]); }));
    const ys = E.flatMap(e => [e[1], e[3]]); if (!ys.length) return;
    const y0 = Math.max(0, Math.floor(Math.min(...ys) / c)), y1 = Math.min(S.GH - 1, Math.ceil(Math.max(...ys) / c));
    for (let cy = y0; cy <= y1; cy++) {
      const y = (cy + 0.5) * c, xs = [];
      E.forEach(([ax, ay, bx, by]) => { if ((ay <= y) !== (by <= y)) xs.push(ax + (y - ay) / (by - ay) * (bx - ax)); });
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let cx = Math.max(0, Math.round(xs[k] / c)); cx < Math.min(S.GW, Math.round(xs[k + 1] / c)); cx++) setCell(cx, cy, 1);
    }
  }
  // every painted cell as one array over the painted area's bounding box, shrunk by f until it fits MAXCELLS
  function dense(){
    const T = [...S.tiles.values()].filter(t => t.a.some(Boolean)); if (!T.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    T.forEach(t => { for (let i = 0; i < TS * TS; i++) if (t.a[i]) { const x = t.tx * TS + i % TS, y = t.ty * TS + (i / TS | 0);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } });
    let f = 1; while (Math.ceil((x1 - x0 + 3) / f) * Math.ceil((y1 - y0 + 3) / f) > MAXCELLS) f *= 2;
    x0 -= 1; y0 -= 1; const w = Math.ceil((x1 - x0 + 2) / f) + 1, h = Math.ceil((y1 - y0 + 2) / f) + 1, m = new Uint8Array(w * h);
    T.forEach(t => { for (let i = 0; i < TS * TS; i++) if (t.a[i]) { const x = t.tx * TS + i % TS, y = t.ty * TS + (i / TS | 0);
      m[((y - y0) / f | 0) * w + ((x - x0) / f | 0)] = 1; } });
    return { m, w, h, x0, y0, f };
  }
  // Fill inside: any unpainted cell the paint fully surrounds becomes paint
  function fillInside(){
    const D = dense(); if (!D) { say('Paint something first.'); return; }
    if (D.f > 1) { say('This area is too large to fill in one go. Fill smaller parts, zoomed in.'); return; }
    const { m, w, h, x0, y0 } = D, out = new Uint8Array(w * h), st = [];
    for (let x = 0; x < w; x++) st.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) st.push(y * w, y * w + w - 1);
    while (st.length) { const i = st.pop(); if (out[i] || m[i]) continue; out[i] = 1; const x = i % w, y = i / w | 0;
      if (x > 0) st.push(i - 1); if (x < w - 1) st.push(i + 1); if (y > 0) st.push(i - w); if (y < h - 1) st.push(i + w); }
    begin(); let n = 0;
    for (let i = 0; i < w * h; i++) if (!m[i] && !out[i]) { setCell(x0 + i % w, y0 + (i / w | 0), 1); n++; }
    end(); say(n ? 'Filled the inside.' : 'Nothing was enclosed. Close the painted border all the way round first.'); render();
  }

  // ---- painted area back to outline rings: follow the cell edges between paint and no paint, then simplify ----
  function trace(D){
    const { m, w, h } = D, V = w + 1, at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x];
    const out = new Map();                                   // vertex -> list of [to vertex, direction]
    const add = (ax, ay, bx, by, d) => { const k = ay * V + ax; (out.get(k) || out.set(k, []).get(k)).push([by * V + bx, d]); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) {   // paint on the right of each edge, clockwise
      if (!at(x, y - 1)) add(x, y, x + 1, y, 0); if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1, 1);
      if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1, 2); if (!at(x - 1, y)) add(x, y + 1, x, y, 3); }
    const rings = [];
    for (const [k0, list0] of out) {
      while (list0.length) {
        let [k, d] = list0.pop(); const ring = [[k0 % V, k0 / V | 0]];
        for (let guard = 0; k !== k0 && guard < 5e6; guard++) {
          ring.push([k % V, k / V | 0]); const L = out.get(k);
          // at a corner where two pieces touch, keep turning the same way so each piece closes on itself
          let j = 0; for (const pref of [(d + 1) % 4, d, (d + 3) % 4]) { const q = L.findIndex(e => e[1] === pref); if (q >= 0) { j = q; break; } }
          [k, d] = L.splice(j, 1)[0];
        }
        if (ring.length >= 4) rings.push(ring);
      }
    }
    return rings;
  }
  function simplify(ring, tol){
    if (ring.length < 8) return ring;
    let far = 0, best = -1; ring.forEach((p, i) => { const d = (p[0] - ring[0][0]) ** 2 + (p[1] - ring[0][1]) ** 2; if (d > best) { best = d; far = i; } });
    const dp = pts => { const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
      while (st.length) { const [a, b] = st.pop(); let mx = -1, mi = -1; const [ax, ay] = pts[a], [bx, by] = pts[b], L = Math.hypot(bx - ax, by - ay) || 1;
        for (let i = a + 1; i < b; i++) { const dd = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L; if (dd > mx) { mx = dd; mi = i; } }
        if (mx > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
      return pts.filter((_, i) => keep[i]); };
    const A = dp(ring.slice(0, far + 1)), B = dp(ring.slice(far).concat([ring[0]]));
    return A.concat(B.slice(1, -1));
  }
  const area = r => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  function toRings(){
    const D = dense(); if (!D) return [];
    const c = S.cell * D.f, r4 = v => +v.toFixed(5);
    return trace(D).filter(r => area(r) >= 3).map(r => simplify(r, 0.9))
      .map(r => r.map(([x, y]) => [r4(Math.min(1, Math.max(0, (D.x0 * S.cell + x * c) / S.W))), r4(Math.min(1, Math.max(0, (D.y0 * S.cell + y * c) / S.H)))]))
      .filter(r => r.length >= 3);
  }

  // ---- screen ----
  const scr = (x, y) => { const p = S.osd.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(x, y)); return [p.x, p.y]; };
  const scale = () => { const a = scr(0, 0), b = scr(1000, 0); return 1000 / Math.max(1e-9, b[0] - a[0]); };   // image px per screen px
  function at(e){ const rc = S.cv.getBoundingClientRect();
    const p = S.osd.viewport.viewerElementToImageCoordinates(new OpenSeadragon.Point(e.clientX - rc.left, e.clientY - rc.top)); return [p.x, p.y]; }
  function render(){
    if (!S) return;
    const cv = S.cv, dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.imageSmoothingEnabled = false;
    const span = TS * S.cell;
    S.tiles.forEach(t => {
      const a = scr(t.tx * span, t.ty * span), b = scr((t.tx + 1) * span, (t.ty + 1) * span);
      if (b[0] < 0 || b[1] < 0 || a[0] > w || a[1] > h) return;
      if (t.dirty || !t.cv) { if (!t.cv) { t.cv = document.createElement('canvas'); t.cv.width = t.cv.height = TS; }
        const x = t.cv.getContext('2d'), im = x.createImageData(TS, TS), d = im.data;
        for (let i = 0; i < TS * TS; i++) if (t.a[i]) { d[i * 4] = 47; d[i * 4 + 1] = 128; d[i * 4 + 2] = 237; d[i * 4 + 3] = 110; }
        x.putImageData(im, 0, 0); t.dirty = false; }
      g.drawImage(t.cv, a[0], a[1], b[0] - a[0], b[1] - a[1]);
    });
    if (S.cursor && !S.space) { g.beginPath(); g.arc(S.cursor[0], S.cursor[1], S.brush, 0, Math.PI * 2);
      g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 1.5; g.strokeStyle = S.mode === 'erase' ? GOLD : BLUE; g.setLineDash(S.mode === 'erase' ? [5, 4] : []); g.stroke(); g.setLineDash([]); }
    S.bar.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === S.mode));
    S.bar.querySelector('[data-pt=undo]').disabled = !S.hist.length;
    S.bar.querySelector('[data-pt=size]').value = S.brush; S.bar.querySelector('.pt-n').textContent = S.brush + ' px';
    cv.style.cursor = S.space ? 'grab' : 'none';
  }
  function say(t){ if (S) S.bar.querySelector('.pt-msg').textContent = t; }
  function setMode(m){ S.mode = m; say(m === 'erase' ? 'Erase: drag over paint to take it away.' : 'Paint: drag over the structure. Everything painted becomes the structure.'); render(); }
  const begin = () => { S.undo = new Map(); };
  const end = () => { if (S.undo && S.undo.size) { S.hist.push(S.undo); if (S.hist.length > 40) S.hist.shift(); } S.undo = null; };
  function undo(){ if (!S.hist.length) return; const u = S.hist.pop();
    u.forEach((a, k) => { const t = S.tiles.get(k); if (t) { t.a = a; t.dirty = true; } }); say('Undone.'); render(); }
  function finish(save){
    if (!S) return; const s = S;
    let rings = null; if (save) { say('Turning the paint into an outline...'); rings = toRings(); }
    S = null;
    removeEventListener('keydown', s.keys, true); removeEventListener('keyup', s.keys, true);
    s.osd.removeHandler('update-viewport', render); s.osd.setMouseNavEnabled(true); s.cv.remove(); s.bar.remove();
    if (!save) { s.onCancel && s.onCancel(); return; }
    s.onSave(rings);
  }

  function start(o){
    if (S) finish(false);
    const host = o.osd.element, rings = o.rings || [];
    S = Object.assign({ mode: 'paint', hist: [], undo: null, tiles: new Map(), space: false, cursor: null, brush: 24 }, o);
    // cell: about one screen pixel at this zoom, but coarse enough that the existing outline fits in a few million cells
    const ext = rings.flat(), ex = ext.length ? Math.max(Math.max(...ext.map(p => p[0])) - Math.min(...ext.map(p => p[0])), 0) * o.W : 0,
      ey = ext.length ? Math.max(Math.max(...ext.map(p => p[1])) - Math.min(...ext.map(p => p[1])), 0) * o.H : 0;
    // about one screen pixel, but never coarser than 1/16 of the outline's thickness (so a thin capsule keeps its shape when
    // painting starts zoomed out) and never finer than the outline's box allows in about 30 million cells; nor coarser than its own point spacing
    let A = 0, P = 0; rings.forEach(g => g.forEach((p, i) => { const q = g[(i + 1) % g.length], ax = p[0] * o.W, ay = p[1] * o.H, bx = q[0] * o.W, by = q[1] * o.H;
      A += ax * by - bx * ay; P += Math.hypot(bx - ax, by - ay); }));
    const n = rings.reduce((k, g) => k + g.length, 0), seg = n ? P / n : 0, thick = P ? 2 * Math.abs(A / 2) / P : 0;
    const lo = Math.max(1, Math.sqrt(ex * ey / 30e6)), hi = P ? Math.max(lo, Math.min(thick / 16, seg / 1.5)) : Infinity;   // keep the outline's own detail
    S.cell = Math.max(lo, Math.min(scale(), hi));
    S.GW = Math.ceil(o.W / S.cell); S.GH = Math.ceil(o.H / S.cell);
    rasterize(rings);
    S.cv = document.createElement('canvas');
    Object.assign(S.cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: 30, touchAction: 'none' });
    host.style.position = host.style.position || 'relative'; host.appendChild(S.cv);
    S.bar = document.createElement('div'); S.bar.className = 'of-bar pt-bar';
    S.bar.innerHTML = `<b>Paint${o.label ? ' ' + String(o.label).replace(/[<&]/g, '') : ''}</b>`
      + `<button data-mode="paint" title="Paint (B)">Paint</button><button data-mode="erase" title="Erase (E)">Erase</button>`
      + `<label class="pt-size">Brush <input type="range" data-pt="size" min="3" max="200" step="1"><span class="pt-n"></span></label>`
      + `<button data-pt="fill" title="Paint every gap the paint surrounds">Fill inside</button>`
      + `<button data-pt="undo" title="Undo (Cmd+Z)">Undo</button><button data-pt="save" class="of-save">Save (Enter)</button><button data-pt="cancel">Cancel (Esc)</button>`
      + `<span class="pt-msg of-msg"></span><span class="of-hint">Scroll to zoom. Hold Space and drag to move. [ and ] change the brush.</span>`;
    Object.assign(S.bar.style, { position: 'absolute', left: '50%', top: '10px', transform: 'translateX(-50%)', zIndex: 31, background: '#fff', color: '#111',
      border: '1px solid #c9cfd6', borderRadius: '10px', boxShadow: '0 4px 16px rgba(0,0,0,.18)', padding: '8px 10px', display: 'flex', flexWrap: 'wrap',
      gap: '6px', alignItems: 'center', maxWidth: '92%', font: '13px/1.35 system-ui, sans-serif' });
    if (!document.getElementById('ptCss')) { const st = document.createElement('style'); st.id = 'ptCss';
      st.textContent = `.pt-bar button{font:inherit;border:1px solid #c9cfd6;background:#f6f8fa;border-radius:7px;padding:4px 10px;cursor:pointer}
        .pt-bar button.on{background:${BLUE};border-color:${BLUE};color:#fff}.pt-bar button:disabled{opacity:.45;cursor:default}
        .pt-bar .of-save{background:#1f5fae;border-color:#1f5fae;color:#fff}.pt-bar .pt-msg{flex-basis:100%;color:#333}.pt-bar .of-hint{color:#666;font-size:12px}
        .pt-size{display:inline-flex;gap:6px;align-items:center}.pt-size input{width:110px}.pt-n{min-width:44px;color:#555}`;
      document.head.appendChild(st); }
    host.appendChild(S.bar);
    S.bar.addEventListener('pointerdown', e => e.stopPropagation());
    S.bar.addEventListener('wheel', e => e.stopPropagation());
    S.bar.querySelector('[data-pt=size]').oninput = e => { S.brush = +e.target.value; render(); };
    S.bar.onclick = e => { const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.mode) setMode(b.dataset.mode); else ({ undo, fill: fillInside, save: () => finish(true), cancel: () => finish(false) })[b.dataset.pt]?.(); };
    o.osd.setMouseNavEnabled(false);
    let down = false, last = null;
    S.cv.addEventListener('pointerdown', e => { if (!S || S.space || e.button !== 0) return; e.preventDefault(); e.stopPropagation();
      S.cv.setPointerCapture(e.pointerId); down = true; begin(); last = at(e); stamp(last, S.brush * scale(), S.mode === 'erase' ? 0 : 1); render(); });
    S.cv.addEventListener('pointermove', e => { if (!S) return; const rc = S.cv.getBoundingClientRect(); S.cursor = [e.clientX - rc.left, e.clientY - rc.top];
      if (down) { const p = at(e); stroke(last, p, S.brush * scale(), S.mode === 'erase' ? 0 : 1); last = p; }
      render(); });
    const up = () => { if (!S || !down) return; down = false; end(); render(); };
    S.cv.addEventListener('pointerup', up); S.cv.addEventListener('pointercancel', up);
    S.cv.addEventListener('pointerleave', () => { if (S) { S.cursor = null; render(); } });
    S.cv.addEventListener('wheel', e => { if (!S) return; e.preventDefault(); const rc = S.cv.getBoundingClientRect();
      const p = S.osd.viewport.pointFromPixel(new OpenSeadragon.Point(e.clientX - rc.left, e.clientY - rc.top));
      S.osd.viewport.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, p); S.osd.viewport.applyConstraints(); }, { passive: false });
    S.keys = e => { if (!S || e.target.closest && e.target.closest('textarea, input:not([type=range])')) return;
      if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); const on = e.type === 'keydown'; if (S.space !== on) { S.space = on;
        S.cv.style.pointerEvents = on ? 'none' : 'auto'; S.osd.setMouseNavEnabled(on); render(); } return; }
      if (e.type !== 'keydown') return; const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); e.stopPropagation(); undo(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const act = { b: () => setMode('paint'), p: () => setMode('paint'), e: () => setMode('erase'), '[': () => { S.brush = Math.max(3, Math.round(S.brush / 1.25)); render(); },
        ']': () => { S.brush = Math.min(200, Math.round(S.brush * 1.25)); render(); }, enter: () => finish(true), escape: () => finish(false) }[k];
      if (act) { e.preventDefault(); e.stopPropagation(); act(); } };
    addEventListener('keydown', S.keys, true); addEventListener('keyup', S.keys, true);
    o.osd.addHandler('update-viewport', render);
    setMode('paint');
    if (S.cell > scale() * 1.5) say(`Paint: drag over the structure. This outline is large, so paint is drawn in steps of ${Math.round(S.cell)} image pixels.`);
    return true;
  }
  return { start, active: () => !!S, cancel: () => finish(false),
    _test: { get S(){ return S; }, toRings, stamp, stroke, fillInside, begin, end } };
})();
