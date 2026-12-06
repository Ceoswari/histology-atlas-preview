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

  // student write-up line: "Inside White pulp (view 2 of 3)" with a button that opens that parent copy
  function upHTML(r){
    const k = R.findIndex(x => x.id === r.parent), me = exs(r)[selEx]; if (k < 0 || !me) return '';
    const P = exs(R[k]); if (!P.length) return '';
    const c = ctr(me), h = holding(k, c), j = h >= 0 ? h : nearest(P, P.map((e, n) => n), c);
    const n = P.length > 1 ? ` (view ${j + 1} of ${P.length})` : '';
    return `<div class="nestup"><span>Inside <b>${esc(R[k].label)}</b>${n}</span> <button class="btn" data-nestup="${k}" data-nestj="${j}" title="Go to the ${esc(R[k].label)} this one sits in">View parent</button></div>`;
  }

  document.head.insertAdjacentHTML('beforeend', '<style>.nestup{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:6px 0 2px;font-size:13px}.nestup .btn{font-size:12px;padding:2px 8px;margin:0;min-height:26px}</style>');
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-nestup]'); if (!b) return;
    e.stopPropagation(); pick(+b.dataset.nestup, +b.dataset.nestj); });

  return { spotFor, upHTML, inside, ancestors };
})();
