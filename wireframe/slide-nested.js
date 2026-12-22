// Nested structures (#51): open the copy of a structure that sits in the parent copy you are on, and back up again.
// Loaded by slide.html; uses its globals at call time (R, sel, selEx, osd, W, H, exs, pick, esc). No data changes.
// "Inside" is geometric: a spot's centre lies inside the other spot's traced outline (closed polygon),
// or its ellipse for a circle marker, or its box for anything else.
window.Nested = (() => {
  const ctr = e => [e.box[0] + e.box[2] / 2, e.box[1] + e.box[3] / 2];
  const dist = (a, b) => Math.hypot((a[0] - b[0]) * W, (a[1] - b[1]) * H);   // in pixels, so tall or wide images measure fairly
  const area = e => e.box[2] * e.box[3];

  function inside(p, e){
    const b = e.box, m = e.marker || (e.outline ? 'outline' : 'circle');
    if (!(p[0] >= b[0] && p[0] <= b[0] + b[2] && p[1] >= b[1] && p[1] <= b[1] + b[3])) return false;
    const rings = m === 'outline' && Array.isArray(e.outline) ? e.outline.filter(P => Array.isArray(P) && P.length > 2) : [];
    if (rings.length) { let c = false;   // even-odd over every ring, so a hole counts as outside
      rings.forEach(P => { for (let k = 0, l = P.length - 1; k < P.length; l = k++) { const [xi, yi] = P[k], [xj, yj] = P[l];
        if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c; } });
      return c; }
    if (m === 'circle') { const dx = (p[0] - b[0] - b[2] / 2) / (b[2] / 2), dy = (p[1] - b[1] - b[3] / 2) / (b[3] / 2); return dx * dx + dy * dy <= 1; }
    return true;
  }

  // indices of i's parent, grandparent ... (stops on a loop)
  function ancestors(i){ const out = []; let r = R[i];
    while (r && r.parent) { const k = R.findIndex(x => x.id === r.parent); if (k < 0 || k === i || out.includes(k)) break; out.push(k); r = R[k]; }
    return out; }
  const related = (a, b) => { const A = [a, ...ancestors(a)], B = [b, ...ancestors(b)]; return A.some(k => B.includes(k)); };

  function viewCenter(){ const c = osd.viewport.viewportToImageCoordinates(osd.viewport.getCenter()); return [c.x / W, c.y / H]; }
  function onScreen(p){ const b = osd.viewport.viewportToImageRectangle(osd.viewport.getBounds(true));
    return p[0] * W >= b.x && p[0] * W <= b.x + b.width && p[1] * H >= b.y && p[1] * H <= b.y + b.height; }
  const nearest = (E, js, p) => js.reduce((a, j) => dist(ctr(E[j]), p) < dist(ctr(E[a]), p) ? j : a, js[0]);
  // the copy of region k whose shape holds point p (the tightest one if several overlap), or -1
  function holding(k, p){ const E = exs(R[k]), js = E.map((e, j) => j).filter(j => inside(p, E[j]));
    return js.length ? js.reduce((a, j) => area(E[j]) < area(E[a]) ? j : a) : -1; }

  // which copy of structure i to open when it is clicked in the sidebar
  function spotFor(i){
    const E = exs(R[i]); if (E.length < 2 || !osd) return 0;
    const all = E.map((e, j) => j), vc = viewCenter();
    const cur = sel != null && sel !== i && R[sel] ? exs(R[sel])[selEx] : null;
    const useCur = cur && related(sel, i) && onScreen(ctr(cur));   // a related spot you have panned away from no longer counts
    const p = useCur ? ctr(cur) : vc;
    // 1. going down: the parent (or grandparent) copy you are on, then the copies of i inside it
    let anchor = useCur && ancestors(i).includes(sel) ? cur : null;
    if (!anchor) for (const a of ancestors(i)) { const k = holding(a, p); if (k >= 0) { anchor = exs(R[a])[k]; break; } }
    let js = anchor ? all.filter(j => inside(ctr(E[j]), anchor)) : [];
    // 2. going up or sideways: the copies of i that hold where you are
    if (!js.length) js = all.filter(j => inside(p, E[j]));
    if (js.length) return nearest(E, js, p);
    // 3. nothing nests: the copy nearest the middle of the screen
    return nearest(E, all, vc);
  }

  // does copy a go around copy b? a is a ring, b's traced line lies within its outer edge, and a does not lie within b
  // (the marginal zone around the white pulp: the middle of the ring is white pulp, so "inside" alone read it backwards)
  function wraps(a, b){
    const G = (Array.isArray(a.outline) ? a.outline : []).filter(P => Array.isArray(P) && P.length > 2), B = (Array.isArray(b.outline) ? b.outline : []).flat();
    if (G.length < 2 || B.length < 3) return false;
    const size = P => Math.abs(P.reduce((t, p, n) => { const q = P[(n + 1) % P.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0)), out = G.reduce((m, P) => size(P) > size(m) ? P : m);
    const xs = out.map(p => p[0]), ys = out.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys), disc = { box: [x, y, Math.max(...xs) - x, Math.max(...ys) - y], outline: [out], marker: 'outline' };
    return B.filter(p => inside(p, disc)).length >= B.length * 0.95 && out.filter(p => inside(p, b)).length < out.length * 0.2;
  }
  // does copy e sit in copy p? its middle does, or half of its traced line (the red pulp cords are a net whose middle is a gap)
  function sits(e, p){
    if (inside(ctr(e), p)) return true;
    const Q = (Array.isArray(e.outline) ? e.outline : []).flat(), step = Math.max(1, Math.floor(Q.length / 200)), S = Q.filter((q, n) => n % step === 0);
    return S.length > 2 && S.filter(q => inside(q, p)).length >= S.length / 2;
  }
  // Some parts line their parent instead of sitting in it: osteoblasts and Howship's lacunae on bone. When no copy of a part lies
  // inside any copy of its parent, one whose middle is within 20 um of the parent's traced edge belongs to it too.
  const liners = i => { const p = R.findIndex(x => x.id === R[i].parent); if (p < 0) return false;
    const P = exs(R[p]); return !exs(R[i]).some(e => P.some(q => sits(e, q))); };
  function edge(p, e){   // um from point p to a traced outline
    let best = Infinity; const x = p[0] * W, y = p[1] * H;
    (Array.isArray(e.outline) ? e.outline : []).forEach(P => P.forEach((b, k) => { const a = P[(k || P.length) - 1], ax = a[0] * W, ay = a[1] * H, dx = b[0] * W - ax, dy = b[1] * H - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy)); }));
    return best * mpp; }

  // the copy of structure k that sits inside the very copy you are on (the one nearest its middle), or -1: never one from elsewhere
  function within(k){
    const cur = sel != null && R[sel] ? exs(R[sel])[selEx] : null; if (!cur) return -1;
    const E = exs(R[k]); let js = E.map((e, j) => j).filter(j => sits(E[j], cur) || wraps(E[j], cur));
    if (!js.length && R[k].parent === R[sel].id && liners(k)) js = E.map((e, j) => j).filter(j => edge(ctr(E[j]), cur) <= 20);
    return js.length ? nearest(E, js, ctr(cur)) : -1;
  }

  // Next and Back through a structure's examples: one fixed round trip in short hops, each example once, then back to the start
  // (Thirth, Dec 22, 2026). Starts at the first example, the one faculty chose. Nearest neighbor, then crossings undone (2-opt).
  const tours = new WeakMap();
  function tour(i){
    const E = exs(R[i]), n = E.length, key = E.map(e => e.box.join()).join(';') + W + 'x' + H, had = tours.get(R[i]);
    if (had && had.key === key) return had.T;
    const C = E.map(ctr), d = (a, b) => dist(C[a], C[b]), left = new Set(C.map((c, j) => j)); let T = n ? [0] : []; left.delete(0);
    while (left.size) { const at = T[T.length - 1]; let b = -1; left.forEach(j => { if (b < 0 || d(at, j) < d(at, b)) b = j; }); T.push(b); left.delete(b); }
    for (let go = n > 3 && n <= 600, pass = 0; go && pass < 40; pass++) { go = false;
      for (let a = 0; a < n - 2; a++) for (let b = a + 2; b < n; b++) { const z = (b + 1) % n; if (z === a) continue;
        if (d(T[a], T[b]) + d(T[a + 1], T[z]) < d(T[a], T[a + 1]) + d(T[b], T[z]) - 1e-6) { T = [...T.slice(0, a + 1), ...T.slice(a + 1, b + 1).reverse(), ...T.slice(b + 1)]; go = true; } } }
    if (n > 2 && d(0, T[n - 1]) < d(0, T[1])) T = [0, ...T.slice(1).reverse()];   // set off toward the closer neighbor
    tours.set(R[i], { key, T }); return T;
  }
  const place = (i, j) => editMode ? j : tour(i).indexOf(j);   // its number on the round trip; editors keep the saved order
  const step = (i, j, by) => { const T = tour(i), n = T.length; return T[(((T.indexOf(j) + by) % n) + n) % n]; };

  // student write-up line: "Located inside White pulp" with that parent copy linked; nothing when no marked
  // copy of the parent holds this one
  function upHTML(r){
    const k = R.findIndex(x => x.id === r.parent), me = exs(r)[selEx]; if (k < 0 || !me) return '';
    const P = exs(R[k]); if (!P.length) return '';
    const c = ctr(me), i = R.indexOf(r); let j = P.findIndex(p => wraps(me, p)), on = 'Surrounds';
    if (j < 0) { j = holding(k, c); on = 'Located inside'; }
    if (j < 0) j = P.findIndex(p => sits(me, p));
    if (j < 0 && liners(i)) { const near = P.map((e, n) => [edge(c, e), n]).sort((a, b) => a[0] - b[0])[0]; if (near[0] <= 20) { j = near[1]; on = 'Located on'; } }
    if (j < 0) return '';
    return `<p class="nl-row">${on} ${link(k, j)}</p>`;
  }
  // "Contains ..." the parts of structure r marked in the copy you are on, as links; the rest are named as plain text
  function downHTML(r){
    const K = R.map((x, k) => k).filter(k => R[k].parent === r.id && exs(R[k]).length).map(k => [k, within(k)]), yes = K.filter(([, j]) => j >= 0), no = K.filter(([, j]) => j < 0);
    const row = (t, L) => L.length ? `<p class="nl-row">${t} ${L.map(([k, j]) => link(k, j)).join(', ')}</p>` : '';
    const cur = exs(r)[selEx], ring = ([k, j]) => wraps(exs(R[k])[j], cur);
    return row('Surrounded by', yes.filter(ring)) + row('Contains', yes.filter(x => !ring(x) && !liners(x[0]))) + row('On its surface:', yes.filter(([k]) => liners(k)))
      + (no.length ? `<p class="nl-row nl-no">Not marked in this one: ${no.map(([k]) => esc(R[k].label)).join(', ')}</p>` : '');
  }

  // A linked structure name, like the linked terms in a module (Thirth, Dec 22, 2026): pointing at it outlines that exact copy on the
  // slide, a click goes there and opens its write-up. The slide moves only when the copy could not be seen, and moves back after.
  const link = (k, j) => `<span class="nl" role="button" tabindex="0" data-nl="${k}" data-nlj="${j}">${esc(R[k].label)}</span>`;
  let peek = null, from = null, wait = 0;
  const peekSVG = () => { const ex = peek && R[peek.k] && exs(R[peek.k])[peek.j]; return ex ? `<g class="nl-peek">${Style.mk(peek.k, ex, false, { fill: false })}</g>` : ''; };
  function reveal(e){
    const vp = osd.viewport, v = vp.getBounds(), px = v.width / vp.getContainerSize().x, r = vp.imageToViewportRectangle(e.box[0] * W, e.box[1] * H, e.box[2] * W, e.box[3] * H);
    const pts = (e.outline && e.outline.length ? e.outline.flat() : [[e.box[0], e.box[1]], [e.box[0] + e.box[2], e.box[1] + e.box[3]]]).map(q => vp.imageToViewportCoordinates(q[0] * W, q[1] * H));
    const m = v.width * 0.04, big = r.width > v.width * 0.6 || r.height > v.height * 0.6, shown = pts.some(q => q.x > v.x + m && q.x < v.x + v.width - m && q.y > v.y + m && q.y < v.y + v.height - m);
    const whole = r.x >= v.x && r.y >= v.y && r.x + r.width <= v.x + v.width && r.y + r.height <= v.y + v.height;
    if (big ? shown : whole && Math.max(r.width, r.height) / px >= 14) return;
    from = v;
    if (r.width > 0.5) { const c = v.getCenter(), q = pts.reduce((a, p) => p.distanceTo(c) < a.distanceTo(c) ? p : a); vp.panTo(q); return; }   // as big as the slide: its nearest edge, same zoom
    fitCapped(...e.box, 0.6);
  }
  function enter(b){ if (!osd) return; const k = +b.dataset.nl, j = +b.dataset.nlj, e = exs(R[k])[j]; if (!e || (peek && peek.k === k && peek.j === j)) return;
    peek = { k, j }; b.classList.add('hot'); drawOutline(); clearTimeout(wait); wait = setTimeout(() => { if (peek) reveal(e); }, 140); }
  function leave(b){ if (!peek) return; clearTimeout(wait); peek = null; b.classList.remove('hot'); if (from) osd.viewport.fitBounds(from); from = null; drawOutline(); }
  function go(b){ clearTimeout(wait); peek = from = null; pick(+b.dataset.nl, +b.dataset.nlj); }
  const at = e => e.target.closest && e.target.closest('[data-nl]');
  document.addEventListener('pointerover', e => { const b = at(e); if (b && e.pointerType !== 'touch') enter(b); });
  document.addEventListener('pointerout', e => { const b = at(e); if (b && !b.contains(e.relatedTarget)) leave(b); });
  document.addEventListener('focusin', e => { const b = at(e); if (b && b.matches(':focus-visible')) enter(b); });
  document.addEventListener('focusout', e => { const b = at(e); if (b) leave(b); });
  document.addEventListener('click', e => { const b = at(e); if (b) { e.stopPropagation(); go(b); } });
  document.addEventListener('keydown', e => { const b = at(e); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); go(b); } }, true);
  // the look of .rt-term in guided.css
  document.head.insertAdjacentHTML('beforeend', `<style>.nl{border-bottom:2px solid #0b8f8f;background:rgba(11,143,143,.09);cursor:pointer;border-radius:2px;padding:0 1px;transition:background .12s}
    .nl.hot,.nl:hover,.nl:focus-visible{background:rgba(11,143,143,.24);outline:none}.nl-row{margin:6px 0;line-height:1.65}.nl-no{color:var(--ink-muted,#5e584f)}
    .nl-peek g>:first-child{stroke-width:9px}.nl-peek g>:last-child{stroke-width:4.5px}</style>`);

  return { spotFor, sits, wraps, within, place, step, upHTML, downHTML, peekSVG, inside, ancestors };
})();
