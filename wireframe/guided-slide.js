// Guided slide sections (#116): a section's text beside a real whole-slide viewer, WebPath style. Hovering a linked term
// (<span class="rt-term" data-term="id"> in the rich text, targets in step.data.terms) draws its arrow and/or its
// structure's outline on the slide, gliding there first when it is off screen. Click, tap or Enter pins a term; hovering a
// drawn shape lights up its term. A Structures drawer lists the slide's structures; "Back to section view" re-centers.
// The review section (all terms of the module, Highlight all, Hide labels self-test, quiz link) uses the same viewer.
// Plan and data model: docs/guided-slides.md. Used by module-render.js (students and the builder preview) and by the
// builder's own editor slide. Needs OpenSeadragon. Drawing copies the slide page's marker approach (slide.html markerSVG
// and slide-style.js read slide.html's globals, so they are copied here, not imported).
// Students only receive accepted shapes (Atlas.getSlide); an ai_drafts key, when staff have one, is never read.
window.GuidedSlide = (() => {
  const PAL = ['#0b8f8f', '#d99a00', '#2563c9', '#2e9e4f', '#e8711a', '#0fb2d0', '#8fa000', '#5b6b82', '#c27c0e', '#1f7a5a'];   // slide.html
  const ARROW = '#0fb2d0', K = 'rgba(0,0,0,.6)', LEN = 72, IMG = '../images/';
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // every place a structure appears: its own spot is example 0, region.examples 1..N (schema, #38)
  // A spot is "marked" when it has a box, or a traced outline (its box is then the outline's bounds). Students only ever receive
  // accepted shapes (atlas_get_slide), so an AI draft never counts. spots(r): every spot in order, null where it is not marked;
  // index 0 is the structure's own spot, N its example N (a term's "example").
  const mark = e => { if (!e) return null; if (Array.isArray(e.box) && e.box.length === 4) return e;
    const pts = Array.isArray(e.outline) ? e.outline.flat().filter(q => Array.isArray(q) && q.length === 2) : [];
    if (!pts.length) return null; const xs = pts.map(q => +q[0]), ys = pts.map(q => +q[1]), x = Math.min(...xs), y = Math.min(...ys);
    return { ...e, box: [x, y, Math.max(...xs) - x, Math.max(...ys) - y] }; };
  const spots = r => [{ box: r.box, outline: r.outline, marker: r.marker, angle: r.angle }, ...(r.examples || [])].map(mark);
  const exs = r => spots(r).filter(Boolean);
  // what a term points at, before drawing: 'ok', 'example' (its example is not marked; it falls back to another spot),
  // 'unmarked' (the structure has no marked spot: students see plain text), 'missing' (no such structure on the slide),
  // 'unplaced' (an arrow with no point)
  function check(s, t){
    if (!t.region) return Array.isArray(t.point) && t.point.length === 2 ? 'ok' : 'unplaced';
    const r = regions(s).find(g => g.id === t.region); if (!r) return 'missing';
    const S = spots(r); if (!S.some(Boolean)) return 'unmarked';
    return S[t.example | 0] ? 'ok' : 'example';
  }
  const regions = s => ((s && s.regions) || []).filter(r => r && r.visible !== false);
  const styleOf = r => r && r.style && typeof r.style === 'object' && Object.keys(r.style).length ? r.style : null;
  const colorOf = (s, r) => { const st = styleOf(r), i = (s.regions || []).indexOf(r); return (st && st.outline) || r.color || PAL[Math.max(0, i) % PAL.length]; };
  const dash = (line, w) => line === 'dashed' ? `${w * 2.4} ${w * 1.6}` : line === 'dotted' ? `0 ${w * 2}` : line === 'dash-dot' ? `${w * 2.4} ${w * 1.4} 0 ${w * 1.4}` : 'none';
  const SHOWS = ['arrow', 'outline', 'both'];

  // a term on a slide -> what to draw: { key, id, slide, view, region, ex, color, style, label, show, point, angle, ok }
  function resolve(s, t, key, extra){
    const show = SHOWS.includes(t.show) ? t.show : t.region ? 'both' : 'arrow';
    const o = { key: key || t.id, id: t.id, slide: s, show, angle: t.angle == null || t.angle === '' ? null : +t.angle,
      point: Array.isArray(t.point) && t.point.length === 2 ? t.point.map(Number) : null, ok: false, ...(extra || {}) };
    if (!s) return o;
    if (t.region) {
      // the chosen example, else the structure's own spot, else its first marked one (#116 follow-up)
      const r = regions(s).find(g => g.id === t.region), S = r ? spots(r) : [];
      const i = S[t.example | 0] ? t.example | 0 : S[0] ? 0 : S.findIndex(Boolean), ex = i >= 0 ? S[i] : null;
      o.status = check(s, t);
      if (r && ex) Object.assign(o, { region: r, ex, exIndex: i, color: colorOf(s, r), style: styleOf(r), label: o.label || r.label || r.id, ok: true });
    } else if (o.point) Object.assign(o, { color: ARROW, show: 'arrow', ok: true });
    if (!o.status) o.status = o.ok ? 'ok' : 'unplaced';
    return o;
  }

  // ---- drawing, in screen pixels (P maps image fractions to the viewer) ----
  function spotSVG(P, ex, c, st){
    const [x, y, w, h] = ex.box, m = ex.marker || (ex.outline ? 'outline' : 'circle');
    const lw = (st && st.width) || (m === 'line' ? 3.5 : 2.5), dsh = st && st.line && st.line !== 'solid' ? dash(st.line, lw) : 'none';
    const fill = st && st.fill && m !== 'line' ? ` fill="${esc(st.fill)}" fill-opacity="${st.fill_opacity == null ? 0.25 : +st.fill_opacity}"` : ' fill="none"';
    const pair = (tag, attrs, closed) => `<${tag} ${attrs} class="hit"${closed ? fill : ' fill="none"'} stroke="${K}" stroke-width="${lw * 2}"/>`
      + `<${tag} ${attrs} fill="none" stroke="${esc(c)}" stroke-width="${lw}" stroke-dasharray="${dsh}" stroke-linecap="round"/>`;
    const path = close => ex.outline.map(Q => 'M' + Q.map(([a, b]) => { const p = P(a, b); return p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join('L') + (close ? 'Z' : '')).join(' ');
    if (m === 'arrow') { const t = P(x + w / 2, y + h / 2); return arrowSVG(t, ex.angle == null ? 225 : ex.angle, c); }
    if (m === 'line' && ex.outline && ex.outline[0]) return pair('path', `d="${path(false)}" stroke-linejoin="round"`, false);
    if (m === 'outline' && ex.outline && ex.outline[0]) return pair('path', `d="${path(true)}" fill-rule="evenodd"`, true);
    const a = P(x, y), b = P(x + w, y + h);
    if (m === 'rect') return pair('rect', `x="${a.x}" y="${a.y}" width="${b.x - a.x}" height="${b.y - a.y}"`, true);
    return pair('ellipse', `cx="${(a.x + b.x) / 2}" cy="${(a.y + b.y) / 2}" rx="${Math.max((b.x - a.x) / 2, 6)}" ry="${Math.max((b.y - a.y) / 2, 6)}"`, true);
  }
  // a WebPath-style arrow: the head touches t; ang is the direction from the tip back to the tail (degrees, 0 = right)
  function arrowSVG(t, ang, c){
    const a = ang * Math.PI / 180, tx = t.x + Math.cos(a) * LEN, ty = t.y + Math.sin(a) * LEN;
    const hx = t.x + Math.cos(a) * 16, hy = t.y + Math.sin(a) * 16, px = -Math.sin(a) * 8, py = Math.cos(a) * 8;
    const head = `${t.x},${t.y} ${hx + px},${hy + py} ${hx - px},${hy - py}`;
    return `<line class="hit" x1="${tx}" y1="${ty}" x2="${hx}" y2="${hy}" stroke="${K}" stroke-width="8" stroke-linecap="round"/>`
      + `<polygon class="hit" points="${head}" fill="${K}" stroke="${K}" stroke-width="4" stroke-linejoin="round"/>`
      + `<line x1="${tx}" y1="${ty}" x2="${hx}" y2="${hy}" stroke="${esc(c)}" stroke-width="4" stroke-linecap="round"/>`
      + `<polygon points="${head}" fill="${esc(c)}" stroke="${esc(c)}" stroke-width="1" stroke-linejoin="round"/>`;
  }
  // a name tag (Highlight all, the drawer) or a number (self-test) next to a shape
  function labelSVG(x, y, text, st, c){
    const w = Math.round(String(text).length * 7.1 + 12), bg = (st && st.label_bg) || '#fff', fg = (st && st.label_text) || '#111';
    return `<g class="gs-lab" transform="translate(${Math.round(x)},${Math.round(y)})"><rect class="hit" x="0" y="-11" width="${w}" height="22" rx="4" fill="${esc(bg)}" stroke="${esc(c || '#333')}" stroke-width="1.5"/>`
      + `<text x="6" y="4.5" fill="${esc(fg)}">${esc(text)}</text></g>`;
  }
  // the automatic arrow direction: the tail points toward the middle of the screen, so it is never drawn off the edge
  function autoAngle(tip, mid){
    const dx = mid.x - tip.x, dy = mid.y - tip.y;
    if (Math.hypot(dx, dy) < 40) return 225;
    return Math.round(Math.atan2(dy, dx) * 180 / Math.PI / 15) * 15;
  }

  // ---- one viewer: kept across guided steps (and across the builder preview's re-renders) ----
  // viewer() -> { el, mount(slot), show(slide, view), setTerms(list), bind(container), home(), mode(o), pin(key), ... }
  function viewer(opts = {}){
    const el = document.createElement('div'); el.className = 'gs-stage';
    el.innerHTML = `<div class="gs-osd"></div><svg class="gs-olay" aria-hidden="true"></svg><div class="gs-ph" hidden></div>
      <button type="button" class="gs-btn gs-structs" aria-expanded="false">Structures</button>
      <button type="button" class="gs-btn gs-home" title="Back to where this section starts">Back to section view</button>
      <div class="gs-drawer" role="region" aria-label="Structures on this slide" hidden><header><b>Structures</b>
        <button type="button" class="gs-x" aria-label="Close the structure list">&times;</button></header><div class="gs-tree"></div></div>`;
    const q = s => el.querySelector(s), svg = q('.gs-olay'), drawer = q('.gs-drawer');
    let osd = null, slide = null, openFile = null, W = 1, H = 1, view = null, terms = new Map(), pinned = new Set(), hover = null, hot = null;
    let picked = new Set(), all = false, numbers = false, revealed = new Set(), chosen = null, hoverT = 0, opening = Promise.resolve();
    const auto = new Map(), texts = new Set(); let lastView = null, pickCb = null;
    const P = (fx, fy) => osd.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(fx * W, fy * H));
    const vpRect = ([x, y, w, h]) => osd.viewport.imageToViewportRectangle(x * W, y * H, w * W, h * H);
    const ready = () => !!(osd && openFile && osd.world.getItemCount());

    function ensure(){
      if (osd || !window.OpenSeadragon) return;
      osd = OpenSeadragon({ element: q('.gs-osd'), showNavigationControl: false, maxZoomPixelRatio: 2.2, animationTime: 0.9,
        visibilityRatio: 0.3, gestureSettingsMouse: { clickToZoom: false }, gestureSettingsTouch: { clickToZoom: false } });
      ['animation', 'update-viewport', 'resize'].forEach(ev => osd.addHandler(ev, draw));
      osd.addHandler('animation-finish', () => { el.classList.remove('gs-gliding'); draw(); });
    }
    // open a slide at a view: the same slide glides there, another slide fades out, opens at the view, fades in
    function show(s, v){
      slide = s || null; view = Array.isArray(v) && v.length === 4 ? v.map(Number) : null; picked.clear(); auto.clear(); tips.clear(); drawerList();
      const file = s && s.image && s.image.file;
      q('.gs-ph').hidden = !!file; q('.gs-osd').hidden = !file; q('.gs-home').hidden = !file; q('.gs-structs').hidden = !file || !regions(s).some(r => exs(r).length);
      if (!file) { q('.gs-ph').textContent = s ? `${s.stain || ''} image of ${s.title} (placeholder)` : 'Pick a slide for this section.'; openFile = null; svg.innerHTML = ''; return (opening = Promise.resolve()); }
      ensure(); if (!osd) return (opening = Promise.resolve());
      // the same slide: glide to the new view (a re-render with the same view, such as the builder preview while typing, stays put)
      if (file === openFile && osd.world.getItemCount()) { const k = JSON.stringify(view); if (k !== lastView) home(); lastView = k; return (opening = Promise.resolve()); }
      lastView = JSON.stringify(view);
      const first = !openFile; openFile = file; el.classList.add('gs-swap');
      return (opening = new Promise(res => setTimeout(() => {
        const done = () => { const it = osd.world.getItemAt(0); if (it) { const sz = it.getContentSize(); W = sz.x; H = sz.y; }
          home(true); requestAnimationFrame(() => { el.classList.remove('gs-swap'); draw(); }); res(); };
        osd.addOnceHandler('open', done); osd.addOnceHandler('open-failed', () => { el.classList.remove('gs-swap'); res(); });
        osd.open(IMG + file);
      }, first ? 0 : 200)));
    }
    function home(now){ if (!ready()) return; if (view) osd.viewport.fitBounds(vpRect(view), !!now); else osd.viewport.goHome(!!now); }
    // the view on screen as [x, y, w, h] fractions of the image (the builder's "Use current view")
    function current(){
      if (!ready()) return null; const r = osd.viewport.viewportToImageRectangle(osd.viewport.getBounds(true));
      return [r.x / W, r.y / H, r.width / W, r.height / H].map(n => Math.round(n * 1e5) / 1e5);
    }
    // terms: [{ key, term, slide, view?, label? }]; a term for another slide (the review) swaps to it when used
    function setTerms(list){
      terms = new Map(); pinned.clear(); hover = null; revealed.clear(); chosen = null; auto.clear(); tips.clear();
      (list || []).forEach(x => terms.set(x.key, resolve(x.slide, x.term, x.key, { view: x.view, label: x.label, group: x.group })));
      draw(); paintText();
    }
    const T = key => terms.get(key);
    // what a term covers on the image, for gliding: [x, y, w, h]
    function bounds(t){
      if (t.ex && t.show !== 'arrow') return t.ex.box;
      if (t.point) return [t.point[0], t.point[1], 0, 0];
      const [x, y, w, h] = t.ex.box; return [x + w / 2, y + h / 2, 0, 0];
    }
    // Thirth, Dec 22, 2026: hovering a term never zooms out past the view its section starts on, and the view never leaves the
    // slide. A structure as big as the slide (a capsule, a medulla) used to be framed at three times its size.
    const aspect = r => { const cs = osd.viewport.getContainerSize(), ar = cs.x / cs.y, w = Math.max(r.width, r.height * ar), c = r.getCenter();
      return new OpenSeadragon.Rect(c.x - w / 2, c.y - w / ar / 2, w, w / ar); };
    const homeRect = () => AtlasMarks.fit(osd, aspect(view ? vpRect(view) : osd.viewport.getHomeBounds()));
    // the points a shape is drawn through, and the one nearest the middle of a view (null when none is inside it)
    const edge = ex => ex.outline && ex.outline.length ? ex.outline.flat() : [0, 1, 2, 3, 4, 5, 6, 7].map(n => { const [x, y, w, h] = ex.box, a = n * Math.PI / 4;
      return [x + w / 2 + Math.cos(a) * w / 2, y + h / 2 + Math.sin(a) * h / 2]; });
    function edgeIn(ex, v, inset = 0.05){
      const c = v.getCenter(), dx = v.width * inset, dy = v.height * inset; let best = null;
      edge(ex).forEach(([fx, fy]) => { const p = osd.viewport.imageToViewportCoordinates(fx * W, fy * H), d = Math.hypot(p.x - c.x, p.y - c.y);
        if (p.x > v.x + dx && p.x < v.x + v.width - dx && p.y > v.y + dy && p.y < v.y + v.height - dy && (!best || d < best.d)) best = { d, at: [fx, fy], p }; });
      return best;
    }
    const spread = (ex, v) => { const b = vpRect(ex.box); return b.width > v.width * 0.6 || b.height > v.height * 0.6; };   // most of the view or more
    // glide so the term is on screen: stays put when it already is, keeps the zoom when it fits, zooms in on a tiny cell
    function glide(t){
      if (!ready() || !t || !t.ok || t.slide !== slide) return;
      const vp = osd.viewport, vb = vp.getBounds(true), cs = vp.getContainerSize(), px = vb.width / cs.x, ar = cs.x / cs.y;
      const r = vpRect(bounds(t)), arrow = t.show !== 'outline', pad = (arrow ? LEN + 24 : 28) * px;
      const big = t.ex ? vpRect(t.ex.box) : r, home = homeRect(), most = Math.max(vb.width, home.width);
      const holds = (v, b, m) => b.x >= v.x + m && b.y >= v.y + m && b.x + b.width <= v.x + v.width - m && b.y + b.height <= v.y + v.height - m;
      const at = (c, w) => AtlasMarks.fit(osd, new OpenSeadragon.Rect(c.x - w / 2, c.y - w / ar / 2, w, w / ar));
      let dest = null;
      if (t.ex && spread(t.ex, vb)) {   // large on this screen: enough of its edge showing is enough
        if (holds(vb, big, 0) || edgeIn(t.ex, vb)) return point(t, vb);
        if (holds(home, big, 0) || edgeIn(t.ex, home)) dest = home;
        else { const c = vb.getCenter(), n = edge(t.ex).map(([fx, fy]) => vp.imageToViewportCoordinates(fx * W, fy * H)).reduce((a, p) => (!a || p.distanceTo(c) < a.distanceTo(c) ? p : a), null); dest = at(n, vb.width); }
      } else if (big.width / px < 12 && big.height / px < 12) {   // a cell that is a dot at this zoom: bring it up to about 60 px
        // about 90 px, but never past 2.5 times the scan (Caleb, Dec 21, 2026: a Barr body zoomed in far too close)
        dest = at(big.getCenter(), Math.min(most, Math.max(Math.max(big.width, big.height, 1e-6) * cs.x / 90, cs.x / (2.5 * W))));
      } else {
        // Caleb, Dec 21, 2026: zoom out one more step, so a cell sits in its surroundings instead of filling the screen
        const need = Math.max(r.width + 2 * pad, (r.height + 2 * pad) * ar), want = Math.max(need, big.width * 3, big.height * 3 * ar, cs.x / (2.5 * W));
        const w = Math.min(want, most), R = at(big.getCenter(), w);
        if (holds(vb, R, -1e-6 - vb.width * 0.001) || (w >= vb.width * 0.99 && holds(vb, big, Math.min(pad, vb.width * 0.02)))) return point(t, vb);
        dest = w <= vb.width ? at(big.getCenter(), vb.width) : at(big.getCenter(), Math.min(w * 1.2, most));
      }
      point(t, dest);
      el.classList.add('gs-gliding'); vp.fitBounds(dest);
    }
    // Caleb, Dec 23, 2026: picking a structure (a term, the Structures list) zooms to it, even when it already fits on screen;
    // picking it again goes back to the section's view. A cell keeps its surroundings, a bigger structure fills more of the
    // view, and one that runs through the whole slide (marrow, a capsule) is shown close up at its edge nearest the middle.
    function zoomTo(t){
      if (!ready() || !t || !t.ok || t.slide !== slide) return;
      const vp = osd.viewport, cs = vp.getContainerSize(), ar = cs.x / cs.y, home = homeRect(), sharp = cs.x / (2.5 * W);   // never past 2.5 times the scan
      const wide = r => Math.max(r.width, r.height * ar);
      let ex = t.ex || { box: [t.point[0], t.point[1], 0, 0] }, b = vpRect(ex.box);
      if (wide(b) > home.width * 0.25 && ex.outline && ex.outline.length > 1) {   // many pieces: the biggest one and the pieces beside it stand for them
        const box = Q => { let [x0, y0] = Q[0], [x1, y1] = Q[0]; Q.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }); return { Q, x0, y0, x1, y1 }; };
        const all = ex.outline.filter(Q => Q && Q.length > 2).map(box).sort((m, n) => (n.x1 - n.x0) * (n.y1 - n.y0) - (m.x1 - m.x0) * (m.y1 - m.y0)), top = all[0];
        if (top) { const gx = (top.x1 - top.x0) / 2, gy = (top.y1 - top.y0) / 2;
          const near = all.filter(o => o.x0 < top.x1 + gx && o.x1 > top.x0 - gx && o.y0 < top.y1 + gy && o.y1 > top.y0 - gy);
          const x = Math.min(...near.map(o => o.x0)), y = Math.min(...near.map(o => o.y0));
          ex = { box: [x, y, Math.max(...near.map(o => o.x1)) - x, Math.max(...near.map(o => o.y1)) - y], outline: near.map(o => o.Q) }; b = vpRect(ex.box); }
      }
      let c = b.getCenter(), w;
      if (wide(b) > home.width * 0.6) { const e = edgeIn(ex, home) || { p: c }; c = e.p; w = home.width * 0.25; }
      else { const f = wide(b) / home.width; w = Math.max(wide(b) * (f < 0.1 ? 3 : f < 0.3 ? 2 : 1.35), 1e-6); }
      w = Math.min(home.width, Math.max(w, sharp));
      const dest = AtlasMarks.fit(osd, new OpenSeadragon.Rect(c.x - w / 2, c.y - w / ar / 2, w, w / ar));
      point(t, dest); el.classList.add('gs-gliding'); vp.fitBounds(dest);
    }
    // where a term's arrow touches and which way it leans, worked out for the view it will be seen in, so it does not swing while gliding
    const tips = new Map();
    function point(t, v){
      if (t.show === 'outline') return;
      if (t.ex && !t.point && spread(t.ex, v)) { const e = edgeIn(t.ex, v, 0.12) || edgeIn(t.ex, v); if (e) tips.set(t.key, e.at); } else tips.delete(t.key);
      if (t.angle == null) { const a = tips.get(t.key), tip = a ? osd.viewport.imageToViewportCoordinates(a[0] * W, a[1] * H) : vpRect(bounds(t)).getCenter(), mid = v.getCenter(), k = osd.viewport.getContainerSize().x / v.width;
        auto.set(t.key, autoAngle({ x: tip.x * k, y: tip.y * k }, { x: mid.x * k, y: mid.y * k })); }
      draw();
    }
    const inSight = t => { const v = osd.viewport.getBounds(true), b = vpRect(bounds(t)); return b.x < v.x + v.width && b.x + b.width > v.x && b.y < v.y + v.height && b.y + b.height > v.y; };
    // use a term: another slide (review) swaps first; then draw and glide
    function use(t, now, zoom){
      if (!t || !t.ok) return Promise.resolve();
      const go = () => { draw(); clearTimeout(hoverT); hoverT = setTimeout(() => { if (hover !== t.key && !pinned.has(t.key)) return;
        if (zoom) zoomTo(t); else if (now || !pinned.has(t.key) || !inSight(t)) glide(t); }, now ? 0 : 140); };   // pointing at a kept term again never moves the view
      if (t.slide !== slide) return show(t.slide, t.view).then(go);
      return opening.then(go);
    }

    // ---- drawing: pinned terms, the hovered one, Highlight all or the self-test, and structures picked in the drawer ----
    const sig = t => t.region ? `r:${t.region.id}:${t.exIndex}:${t.show}` : `p:${t.point}`;
    function onSlide(){   // every usable term of the slide on screen, one per target (the same structure in two sections counts once)
      const seen = new Map(); terms.forEach(t => { if (t.ok && t.slide === slide && !seen.has(sig(t))) seen.set(sig(t), t); });
      return [...seen.values()];
    }
    const number = t => onSlide().indexOf(t) + 1;
    const size = t => t.ex && t.ex.box ? t.ex.box[2] * t.ex.box[3] : 0;
    function termSVG(t, label){
      const outline = !!t.ex && t.show !== 'arrow', arrow = t.show !== 'outline' || !t.ex;
      let g = outline ? spotSVG(P, t.ex, t.color, t.style) : '', tail = null;
      if (arrow) {
        let tip, a = t.angle; const onEdge = tips.get(t.key);   // a structure larger than the view: the arrow touches its edge
        if (onEdge) tip = P(onEdge[0], onEdge[1]); else if (t.point) tip = P(t.point[0], t.point[1]); else { const [x, y, w, h] = t.ex.box; tip = P(x + w / 2, y + h / 2); }
        if (a == null) { if (!auto.has(t.key)) { const cs = osd.viewport.getContainerSize(); auto.set(t.key, autoAngle(tip, { x: cs.x / 2, y: cs.y / 2 })); } a = auto.get(t.key); }
        const r = a * Math.PI / 180;
        if (!t.point && !onEdge && outline) { const [x, y, w, h] = t.ex.box, p = P(x, y), q2 = P(x + w, y + h);   // both: the head sits on the outline's edge
          tip = { x: tip.x + Math.cos(r) * Math.max((q2.x - p.x) / 2, 6), y: tip.y + Math.sin(r) * Math.max((q2.y - p.y) / 2, 6) }; }
        g += arrowSVG(tip, a, t.color); tail = { x: tip.x + Math.cos(r) * LEN, y: tip.y + Math.sin(r) * LEN, r };
      }
      if (label) {
        if (tail) g += labelSVG(tail.x + (Math.cos(tail.r) < -0.3 ? -(String(label).length * 7.1 + 16) : 4), tail.y + (Math.sin(tail.r) > 0.3 ? 12 : Math.sin(tail.r) < -0.3 ? -12 : 0), label, t.style, t.color);
        else { const [x, y] = t.ex.box, p = P(x, y); g += labelSVG(p.x, p.y - 16, label, t.style, t.color); }
      }
      return `<g class="gs-t${hot === t.key || chosen === t.key ? ' hot' : ''}" data-key="${esc(t.key)}">${g}</g>`;
    }
    function draw(){
      if (!ready() || !slide) { svg.innerHTML = ''; return; }
      let h = '';
      // #132 the in-place editor's "click a structure": every marked structure, faint, the whole box clickable (small on top)
      if (pickCb) regions(slide).map(r => [r, exs(r)[0]]).filter(([, ex]) => ex).sort((a, b) => b[1].box[2] * b[1].box[3] - a[1].box[2] * a[1].box[3])
        .forEach(([r, ex]) => { const a = P(ex.box[0], ex.box[1]), b = P(ex.box[0] + ex.box[2], ex.box[1] + ex.box[3]);
          h += `<g class="gs-t gs-cand" data-cand="${esc(r.id)}"><title>${esc(r.label || r.id)}</title><rect class="hit" x="${a.x}" y="${a.y}" width="${Math.max(b.x - a.x, 8)}" height="${Math.max(b.y - a.y, 8)}" fill="rgba(0,0,0,0)" stroke="none"/>${spotSVG(P, ex, colorOf(slide, r), styleOf(r))}</g>`; });
      regions(slide).filter(r => picked.has(r.id)).forEach(r => { const ex = exs(r)[0], c = colorOf(slide, r), st = styleOf(r);
        const [x, y] = ex.box, p = P(x, y);
        h += `<g class="gs-t gs-pick" data-region="${esc(r.id)}">${spotSVG(P, ex, c, st)}${labelSVG(p.x, p.y - 16, r.label || r.id, st, c)}</g>`; });
      const shown = new Set();
      if (numbers) onSlide().forEach(t => { shown.add(t.key); h += termSVG(t, revealed.has(t.key) ? `${number(t)}. ${t.label}` : String(number(t))); });
      // Caleb, Dec 21, 2026: Highlight all was "way too clunky": outlines always, but an arrow and name only once that
      // structure is big enough on screen (zoomed in) and its name does not land on another name
      else if (all) { const cs = osd.viewport.getContainerSize(), taken = [];
        let hidden = 0;
        onSlide().slice().sort((a, b) => size(b) - size(a)).forEach(t => { shown.add(t.key);
          const bx = t.ex && t.ex.box, a = bx && P(bx[0], bx[1]), b = bx && P(bx[0] + bx[2], bx[1] + bx[3]);
          const w = bx ? b.x - a.x : 0, onScreen = bx && b.x > 0 && b.y > 0 && a.x < cs.x && a.y < cs.y;
          const big = !bx || (w >= 34 && w <= cs.x * 1.5);
          const box = bx && [Math.max(a.x, 0), Math.max(a.y - 22, 0), String(t.label).length * 7.1 + 16, 22];
          const free = box && !taken.some(o => box[0] < o[0] + o[2] && o[0] < box[0] + box[2] && box[1] < o[1] + o[3] && o[1] < box[1] + box[3]);
          if (onScreen && big && free) { taken.push(box); h += spotSVG(P, t.ex, t.color, t.style) + labelSVG(box[0], box[1] + 11, t.label, t.style, t.color); }
          else { if (onScreen) hidden++; if (t.ex && t.show !== 'arrow') h += spotSVG(P, t.ex, t.color, t.style); } });
        el.classList.toggle('gs-more', hidden > 0); }
      [...pinned, hover].forEach(k => { const t = k && T(k); if (!t || !t.ok || t.slide !== slide || shown.has(k)) return; shown.add(k); h += termSVG(t, null); });
      svg.innerHTML = h;
    }
    // ---- the text: terms are focusable buttons; hover or focus shows, click, tap, Enter or Space pins ----
    function paintText(){
      texts.forEach(c => c.querySelectorAll('[data-gkey]').forEach(s => {
        const k = s.dataset.gkey, on = pinned.has(k);
        s.classList.toggle('pinned', on); s.classList.toggle('hot', hot === k || hover === k || chosen === k);
        if (s.hasAttribute('aria-pressed')) s.setAttribute('aria-pressed', String(on)); }));
    }
    function enter(k){ const t = T(k); if (!t || !t.ok) return; hover = k; paintText(); use(t); }
    function leave(k){ if (hover !== k) return; hover = null; if (!pinned.has(k)) auto.delete(k); paintText(); draw(); }
    function pin(k, on){ const t = T(k); if (!t || !t.ok) return;
      const user = on == null; if (user) on = !pinned.has(k); if (on) pinned.add(k); else { pinned.delete(k); auto.delete(k); }
      paintText(); if (on) use(t, true, user); else { draw(); if (user) { clearTimeout(hoverT); if (t.slide === slide) home(); } } if (opts.onPin) opts.onPin(k, on); }
    // container: an element holding span.rt-term[data-term] (keyed by its id, or by keyOf(span)) or [data-gkey] chips
    function bind(container, keyOf){
      texts.forEach(c => { if (!document.contains(c)) texts.delete(c); }); texts.add(container);
      container.querySelectorAll('span.rt-term[data-term], [data-gkey]').forEach(s => {
        const k = s.dataset.gkey || (keyOf ? keyOf(s) : s.dataset.term); s.dataset.gkey = k;
        const t = T(k);
        // a structure that is gone or not marked yet: plain text (staff get a quiet note: GuidedSlide.staffNotes)
        if (!t || !t.ok) { s.classList.add('gs-off'); s.removeAttribute('tabindex'); s.removeAttribute('role'); s.removeAttribute('aria-pressed');
          s.dataset.gsWhy = t ? t.status : 'missing'; return; }
        if (s.classList.contains('gs-staffnote')) { s.classList.remove('gs-staffnote'); s.removeAttribute('title'); }
        delete s.dataset.gsWhy; s.classList.remove('gs-off'); s.tabIndex = 0; s.setAttribute('role', 'button'); s.setAttribute('aria-pressed', String(pinned.has(k)));
        if (!s.title) s.title = 'Click to zoom to it, click again to zoom back out';
        s.onmouseenter = () => enter(k); s.onmouseleave = () => leave(k);
        s.onfocus = () => enter(k); s.onblur = () => leave(k);
        s.onclick = e => { e.preventDefault(); pin(k); };
        s.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pin(k); } };
      });
      paintText();
    }
    // hovering a drawn shape lights up its term; clicking one pins it (or picks it in the self-test)
    let outT = 0;
    svg.addEventListener('pointerover', e => { const g = e.target.closest('.gs-t[data-key]'); if (!g) return; clearTimeout(outT);
      if (hot !== g.dataset.key) { hot = g.dataset.key; paintText(); g.classList.add('hot'); } });
    svg.addEventListener('pointerout', e => { if (!e.target.closest('.gs-t[data-key]')) return; clearTimeout(outT);
      outT = setTimeout(() => { hot = null; paintText(); svg.querySelectorAll('.gs-t.hot').forEach(g => { if (g.dataset.key !== chosen) g.classList.remove('hot'); }); }, 80); });
    svg.addEventListener('click', e => { const g = e.target.closest('.gs-t'); if (!g) return; e.stopPropagation();
      if (g.dataset.cand) { if (pickCb) pickCb(g.dataset.cand); return; }
      if (g.dataset.region) { picked.delete(g.dataset.region); drawerList(); draw(); return; }
      const k = g.dataset.key; if (numbers) { chosen = k; draw(); paintText(); if (opts.onChoose) opts.onChoose(k, number(T(k))); } else { pin(k); retraceChip(T(k), e); } });
    // signed-in staff: clicking an outline offers Retrace this (opens the editor on that exact shape), even on the student view
    function retraceChip(t, e){
      el.querySelectorAll('.gs-rchip').forEach(c => c.remove());
      if (!t || !t.region || !opts.canRetrace || !opts.canRetrace() || !opts.onRetrace) return;
      const rc = el.getBoundingClientRect(), c = document.createElement('div'); c.className = 'gs-rchip';
      c.innerHTML = `<b>${esc(t.region.label || t.region.id)}</b><button type="button" data-a="r">Retrace this</button><button type="button" data-a="x" aria-label="Close">&times;</button>`;
      Object.assign(c.style, { left: Math.min(e.clientX - rc.left + 10, rc.width - 260) + 'px', top: Math.max(e.clientY - rc.top - 10, 8) + 'px' });
      el.append(c); c.addEventListener('pointerdown', ev => ev.stopPropagation());
      c.querySelector('[data-a=r]').onclick = () => { c.remove(); opts.onRetrace(t.slide.id || t.slide, t.region.id, t.exIndex || 0); };
      c.querySelector('[data-a=x]').onclick = () => c.remove();
    }

    // ---- the Structures drawer (closed by default): the slide's structures, nested by parent ----
    function drawerList(){
      const R = regions(slide).filter(r => exs(r).length), ids = new Set(R.map(r => r.id));
      const tree = parent => { const kids = R.filter(r => (ids.has(r.parent) ? r.parent : null) === parent);
        return kids.length ? `<div class="gs-tree" role="list">${kids.map(r => `<div role="listitem"><button type="button" data-region="${esc(r.id)}" aria-pressed="${picked.has(r.id)}">
          <span class="gs-chip" style="--c:${esc(colorOf(slide, r))}"></span>${esc(r.label || r.id)}</button>${tree(r.id)}</div>`).join('')}</div>` : ''; };
      // divs, not a list: the builder's step list styles every li inside it
      drawer.querySelector('.gs-tree').outerHTML = tree(null) || '<div class="gs-tree"><p class="gs-empty">No structures marked on this slide yet.</p></div>';
      drawer.querySelectorAll('[data-region]').forEach(b => b.onclick = () => {
        const r = R.find(x => x.id === b.dataset.region); if (!r) return;
        if (picked.has(r.id)) { picked.delete(r.id); home(); } else { picked.add(r.id); if (el.clientWidth < 640) openDrawer(false);   // on a small slide the list would cover what was picked
          zoomTo({ ok: true, slide, ex: exs(r)[0], show: 'outline', key: 'pick:' + r.id, angle: 0 }); }
        b.setAttribute('aria-pressed', String(picked.has(r.id))); draw(); });
    }
    const openDrawer = on => { drawer.hidden = !on; q('.gs-structs').setAttribute('aria-expanded', String(on)); el.classList.toggle('gs-drawer-on', on);
      if (on) { const b = drawer.querySelector('button[data-region], .gs-x'); if (b) b.focus(); } };
    q('.gs-structs').onclick = () => openDrawer(drawer.hidden);
    q('.gs-x').onclick = () => { openDrawer(false); q('.gs-structs').focus(); };
    drawer.addEventListener('keydown', e => { if (e.key === 'Escape') { openDrawer(false); q('.gs-structs').focus(); } });
    q('.gs-home').onclick = () => { if (opts.onHome) opts.onHome(); else home(); };

    // put the stage into a slot on the page (the viewer and its tiles survive the move)
    function mount(slot){ if (el.parentNode !== slot) slot.append(el); }
    // review tools: o.all = Highlight all, o.numbers = the self-test (names hidden, shapes numbered)
    function mode(o){ if ('all' in o) all = !!o.all; if ('numbers' in o) { numbers = !!o.numbers; revealed.clear(); chosen = null; } draw(); paintText(); }
    function reveal(k){ revealed.add(k); draw(); }
    function choose(k){ chosen = k; draw(); paintText(); }
    // #132: cb(regionId) while faculty pick a structure by clicking it on the slide; pickMode(null) ends it
    function pickMode(cb){ pickCb = cb || null; el.classList.toggle('gs-picking', !!pickCb); draw(); }
    return { el, opts, mount, show, home, current, setTerms, bind, pin, enter, leave, mode, reveal, choose, draw, glide: k => glide(T(k)), openDrawer, pickMode,
      get slide(){ return slide; }, get osd(){ return osd; }, get pinned(){ return [...pinned]; }, get hover(){ return hover; }, get hot(){ return hot; },
      get size(){ return { W, H }; }, term: T, onSlide: () => onSlide().map(t => t.key), number: k => number(T(k)), set view(v){ view = v; }, get view(){ return view; } };
  }

  // the words of each linked term in a section's HTML: { id: 'white pulp' }
  function labels(html){
    const d = new DOMParser().parseFromString(`<body>${String(html || '')}</body>`, 'text/html'), o = {};
    d.querySelectorAll('span.rt-term[data-term]').forEach(s => { const id = s.dataset.term; if (!(id in o)) o[id] = (s.textContent || '').replace(/\s+/g, ' ').trim(); });
    return o;
  }
  // a guided section: the slide at its starting view, its terms live in the text
  function section(v, textEl, s, d){
    const L = labels(d.html);
    v.opts.onChoose = null; v.opts.onHome = null;
    v.show(s, d.view);
    v.setTerms((d.terms || []).map(t => ({ key: t.id, term: t, slide: s, view: d.view, label: L[t.id] })));
    v.bind(textEl);
  }
  // the review: every term of the module grouped by section, Highlight all, the self-test and the quiz link.
  // groups: [{ title, slide, view, terms, html }]; d: the review step's data; quiz: [{ href, label }]
  function review(v, col, groups, d, quiz){
    const on = k => d[k] !== false, tools = [];
    groups = groups.filter(g => g.slide && (g.terms || []).length);
    const list = [];
    groups.forEach((g, i) => { const L = labels(g.html);
      g.items = (g.terms || []).map(t => ({ key: `g${i}:${t.id}`, term: t, slide: g.slide, view: g.view, group: i }))
        .map(x => ({ ...x, label: L[x.term.id] || (regions(g.slide).find(r => r.id === x.term.region) || {}).label || 'Arrow' }))
        .filter(x => resolve(x.slide, x.term, x.key).ok);
      list.push(...g.items); });
    if (on('highlight')) tools.push('<button type="button" class="btn gs-tool" data-tool="all" aria-pressed="false">Highlight all</button>');
    if (on('selftest')) tools.push('<button type="button" class="btn gs-tool" data-tool="test" aria-pressed="false">Hide labels: self-test</button>');
    if (on('quiz')) (quiz || []).forEach(x => tools.push(`<a class="btn gs-quiz" href="${esc(x.href)}">${esc(x.label)}</a>`));
    const box = document.createElement('div'); box.className = 'gs-review';
    box.innerHTML = `${tools.length ? `<div class="gs-tools">${tools.join('')}</div>` : ''}<div class="gs-test" aria-live="polite" hidden></div>
      ${groups.length ? groups.map((g, i) => `<section class="gs-grp" data-g="${i}"><button type="button" class="gs-gh" data-g="${i}" title="Show this section's slide">
        <b>${esc(g.title || 'Section ' + (i + 1))}</b><span>${esc(String(g.slide.title || g.slide.id).split(/[,:(]/)[0].trim())}</span></button>
        <p class="gs-terms">${g.items.map(x => `<span class="rt-term gs-chipterm" data-gkey="${esc(x.key)}" data-label="${esc(x.label)}">${esc(x.label)}</span>`).join(' ') || '<span class="gs-empty">No linked terms.</span>'}</p></section>`).join('')
        : '<p class="gs-empty">Linked terms from this module\'s guided sections show here.</p>'}`;
    col.append(box);
    let cur = -1;
    const pick = i => { if (!groups[i]) return Promise.resolve(); cur = i;
      box.querySelectorAll('.gs-grp').forEach(s => s.classList.toggle('on', +s.dataset.g === i));
      return v.slide === groups[i].slide ? (v.view = groups[i].view, v.home(), Promise.resolve()) : v.show(groups[i].slide, groups[i].view); };
    v.setTerms(list); v.bind(box);
    box.querySelectorAll('.gs-gh').forEach(b => b.onclick = () => pick(+b.dataset.g).then(() => v.draw()));
    const test = box.querySelector('.gs-test'), chips = () => box.querySelectorAll('.gs-chipterm');
    const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    let named = new Set();
    const status = () => { const n = v.onSlide().length;
      test.innerHTML = `<p><b>Self-test.</b> Names are hidden. Click a numbered shape on the slide, name it, then reveal. <span class="gs-count">${named.size} of ${n} on this slide named.</span></p>
        <button type="button" class="btn sm" data-x="again">Start over</button>`;
      test.querySelector('[data-x="again"]').onclick = () => { named = new Set(); v.mode({ numbers: true }); status(); }; };
    function selftest(onOff){
      box.classList.toggle('gs-testing', onOff); test.hidden = !onOff; named = new Set();
      chips().forEach(c => { c.textContent = onOff ? 'Hidden' : c.dataset.label; c.classList.remove('revealed'); });
      v.mode({ numbers: onOff }); if (onOff) status();
    }
    box.querySelectorAll('.gs-tool').forEach(b => b.onclick = () => { const was = b.getAttribute('aria-pressed') === 'true';
      b.setAttribute('aria-pressed', String(!was));
      if (b.dataset.tool === 'all') v.mode({ all: !was }); else selftest(!was); });
    // the self-test: a shape was clicked on the slide
    const choose = (k, n) => {
      const t = v.term(k); if (!t) return; status();
      const f = document.createElement('form'); f.className = 'gs-guess';
      f.innerHTML = `<label>What is number ${n}? <input autocomplete="off" aria-label="Your answer for number ${n}"></label><button class="btn sm" type="submit">Reveal</button><p class="gs-verdict"></p>`;
      test.append(f); f.querySelector('input').focus();
      f.onsubmit = e => { e.preventDefault(); const g = norm(f.querySelector('input').value), a = norm(t.label);
        const right = !!g && (g === a || (g.length > 3 && (a.includes(g) || g.includes(a))));
        v.reveal(k); named.add(k);
        chips().forEach(c => { const x = v.term(c.dataset.gkey); if (x && x.slide === t.slide && (c.dataset.gkey === k || (x.region && x.region === t.region))) { c.textContent = c.dataset.label; c.classList.add('revealed'); } });
        f.querySelector('.gs-verdict').textContent = `Number ${n} is ${t.label}.${g ? right ? ' You got it.' : ' Compare it with your answer.' : ''}`;
        f.querySelector('button').disabled = true; f.querySelector('input').disabled = true;
        const c = test.querySelector('.gs-count'); if (c) c.textContent = `${named.size} of ${v.onSlide().length} on this slide named.`; };
    };
    v.opts.onChoose = choose; v.opts.onHome = () => pick(cur);
    pick(0);
    return { pick, choose, groups };
  }
  // staff only: a quiet tooltip on terms students see as plain text, so faculty know why nothing shows
  function staffNotes(root){
    root.querySelectorAll('.rt-term.gs-off[data-gs-why]').forEach(s => { s.classList.add('gs-staffnote');
      s.title = s.dataset.gsWhy === 'unmarked' ? 'Not marked on this slide yet' : 'This structure is not on this slide'; });
  }
  return { viewer, section, review, resolve, check, labels, exs, spots, regions, autoAngle, staffNotes };
})();
