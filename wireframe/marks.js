// What is marked on a slide, shared by the quiz (quiz.html), Find it steps (find-quiz.js), guided slides (guided-slide.js),
// the slide page and the system page (Thirth, Dec 22, 2026):
//   AtlasMarks.all(slide, region)    every marked spot that is a right answer for region: its own, its examples, its tagged
//                                    cells, and those of its subtypes (a central artery in cross section is a central artery)
//   AtlasMarks.answer(slide, region, x, y, v)   what a click means: { hit: spot } right, { under: { r, ex } } the smallest other
//                                    structure there, {} nothing marked. v = { W, H, zoom }: image size and screen px per image px
//   AtlasMarks.CLICK                 viewer options: what counts as a click
//   AtlasMarks.svg(list, P, size, color, main)   outlines of every spot of a list that is in view
//   AtlasMarks.fit(osd, rect)        a view rectangle kept on the slide: never wider than the whole slide, never past its edge
//   AtlasMarks.questions(slide)      how many quiz questions a slide gives
window.AtlasMarks = (() => {
  // a spot has a box, or a traced outline whose bounds are its box; tagged cells may be bare boxes
  const mark = e => { if (!e) return null; if (Array.isArray(e)) return e.length === 4 ? { box: e, cell: true } : null;
    if (Array.isArray(e.box) && e.box.length === 4) return e;
    const pts = Array.isArray(e.outline) ? e.outline.flat().filter(q => Array.isArray(q) && q.length === 2) : []; if (!pts.length) return null;
    const xs = pts.map(q => +q[0]), ys = pts.map(q => +q[1]), x = Math.min(...xs), y = Math.min(...ys);
    return { ...e, box: [x, y, Math.max(...xs) - x, Math.max(...ys) - y] }; };
  const spots = r => [{ box: r.box, outline: r.outline, marker: r.marker, angle: r.angle }, ...(r.examples || [])].map(mark).filter(Boolean);
  const mid = e => [e.box[0] + e.box[2] / 2, e.box[1] + e.box[3] / 2];
  // a subtype says its parent's name ("Central artery, cross section"); a part (an osteoblast on bone) does not
  const words = l => ` ${String(l || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()} `;
  function family(slide, r, seen = new Set()){
    if (seen.has(r.id)) return []; seen.add(r.id);
    return [r, ...(slide.regions || []).filter(c => c.parent === r.id && words(r.label).trim() && words(c.label).includes(words(r.label))).flatMap(c => family(slide, c, seen))];
  }
  // one structure is part of the other (a nodule in the white pulp): both names are true, so they never face each other in a question
  const kin = (slide, a, b) => { const up = r => { const L = []; for (let x = r; x && !L.includes(x); x = (slide.regions || []).find(y => y.id === x.parent)) L.push(x); return L; }; return up(a).includes(b) || up(b).includes(a); };
  const cache = new WeakMap();
  function all(slide, r){
    if (cache.has(r)) return cache.get(r);
    const F = family(slide, r), S = F.flatMap(spots);
    const cells = F.flatMap(x => x.instances || []).map(mark).filter(Boolean).map(e => ({ ...e, cell: true }))
      .map(c => { const [x, y] = mid(c); return { ...c, twin: S.some(s => x >= s.box[0] && x <= s.box[0] + s.box[2] && y >= s.box[1] && y <= s.box[1] + s.box[3] && s.box[2] < c.box[2] * 3) }; });   // twin: already outlined by hand, so it counts but is not drawn again
    const L = [...S, ...cells]; cache.set(r, L); return L;
  }
  const inRings = (rings, fx, fy) => { let c = false;
    rings.forEach(P => { for (let a = 0, b = P.length - 1; a < P.length; b = a++) { const [xa, ya] = P[a], [xb, yb] = P[b];
      if ((ya > fy) !== (yb > fy) && fx < (xb - xa) * (fy - ya) / (yb - ya) + xa) c = !c; } }); return c; };
  // is image point (fx, fy) (fractions) inside a spot? outlines even-odd (a ring's hole is outside), circles as ellipses,
  // lines and arrows within a few screen pixels. A line drawn all the way around a cell counts inside as well (Thirth, Dec 22, 2026:
  // a lymphocyte traced with the line tool only took clicks on the line itself)
  function inside(ex, fx, fy, { W, H, zoom: k }){
    const [x, y, w, h] = ex.box, m = ex.marker || (ex.outline ? 'outline' : 'circle'), tol = 8 / k;   // 8 screen px, in image px
    if (m === 'arrow') return Math.hypot((fx - (x + w / 2)) * W, (fy - (y + h / 2)) * H) <= Math.max(w * W, h * H, 24 / k);
    const round = P => P.length > 5 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 0.2 * Math.hypot(w, h);
    if (m === 'line' && ex.outline) return inRings(ex.outline.filter(round), fx, fy) || ex.outline.some(P => P.some((p, i) => { if (!i) return false; const a = P[i - 1];
      const ax = a[0] * W, ay = a[1] * H, bx = p[0] * W, by = p[1] * H, px = fx * W, py = fy * H, L = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L)); return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)) <= tol; }));
    if (fx < x || fx > x + w || fy < y || fy > y + h) return false;
    if (m === 'outline' && ex.outline && ex.outline.length) return inRings(ex.outline, fx, fy);
    if (m === 'rect') return true;
    const dx = (fx - x - w / 2) / (w / 2), dy = (fy - y - h / 2) / (h / 2); return dx * dx + dy * dy <= 1;
  }
  // something drawn smaller than about 28 px on screen forgives a near miss
  const near = (ex, fx, fy, { W, H, zoom }) => { const [cx, cy] = mid(ex);
    return Math.max(ex.box[2] * W, ex.box[3] * H) * zoom < 28 && Math.hypot((fx - cx) * W, (fy - cy) * H) * zoom <= 14; };
  const area = e => e.box[2] * e.box[3], least = L => L.reduce((a, b) => (!a || area(b) < area(a) ? b : a), null);
  const hit = (list, fx, fy, v) => least(list.filter(e => inside(e, fx, fy, v))) || least(list.filter(e => near(e, fx, fy, v)));
  // a click just off a shape's edge (8 screen px), for when nothing else is marked there
  const beside = (list, fx, fy, v) => least(list.filter(e => [0, 1, 2, 3, 4, 5, 6, 7].some(n => inside(e, fx + Math.cos(n * Math.PI / 4) * 8 / v.zoom / v.W, fy + Math.sin(n * Math.PI / 4) * 8 / v.zoom / v.H, v))));
  function under(slide, asked, fx, fy, v){
    const mine = new Set(family(slide, asked)), L = (slide.regions || []).filter(r => !mine.has(r)).flatMap(r => [...spots(r), ...(r.instances || []).map(mark).filter(Boolean)].map(ex => ({ r, ex, box: ex.box })));
    return least(L.filter(o => inside(o.ex, fx, fy, v))) || least(L.filter(o => near(o.ex, fx, fy, v)));
  }
  // one spot in screen pixels (P maps image fractions to the viewer): a white halo under the color
  function shape(ex, P, color){
    const [x, y, w, h] = ex.box, m = ex.marker || (ex.outline ? 'outline' : 'circle'), K = 'rgba(255,255,255,.9)';
    const two = (el, sw) => `<${el} stroke="${K}" stroke-width="${sw + 3}" fill="none"/><${el} stroke="${color}" stroke-width="${sw}" fill="none"/>`;
    if (m === 'arrow') { const t = P(x + w / 2, y + h / 2), a = (ex.angle == null ? 225 : ex.angle) * Math.PI / 180, L = 70, tx = t.x + Math.cos(a) * L, ty = t.y + Math.sin(a) * L,
        hx = t.x + Math.cos(a) * 16, hy = t.y + Math.sin(a) * 16, px = -Math.sin(a) * 8, py = Math.cos(a) * 8;
      return two(`line x1="${tx}" y1="${ty}" x2="${hx}" y2="${hy}" stroke-linecap="round"`, 3.5) + `<polygon points="${t.x},${t.y} ${hx + px},${hy + py} ${hx - px},${hy - py}" fill="${color}" stroke="${K}" stroke-width="1.5"/>`; }
    if ((m === 'outline' || m === 'line') && ex.outline && ex.outline.length) {
      const d = ex.outline.map(Q => 'M' + Q.map(([a, b]) => { const p = P(a, b); return p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join('L') + (m === 'line' ? '' : 'Z')).join(' ');
      return two(`path d="${d}" fill-rule="evenodd" stroke-linejoin="round"`, ex.cell ? 2 : 3); }
    const a = P(x, y), b = P(x + w, y + h);
    if (m === 'rect') return two(`rect x="${a.x}" y="${a.y}" width="${b.x - a.x}" height="${b.y - a.y}"`, 3);
    return two(`ellipse cx="${(a.x + b.x) / 2}" cy="${(a.y + b.y) / 2}" rx="${Math.max((b.x - a.x) / 2, 6)}" ry="${Math.max((b.y - a.y) / 2, 6)}"`, ex.cell ? 2 : 3);
  }
  // size: the viewer in px. main: the spot the question was about or the one clicked; too small to outline, it gets a ring.
  // Zoomed far out, cells become dots: the ones under 5 px are left out, and at most 400 are drawn
  function svg(list, P, size, color, main){
    let n = 0;
    return list.filter(e => !e.twin).map(ex => { const [x, y, w, h] = ex.box, a = P(x, y), b = P(x + w, y + h), big = Math.max(b.x - a.x, b.y - a.y);
      if (b.x < 0 || b.y < 0 || a.x > size.x || a.y > size.y) return '';
      if (ex === main && big < 30) return ['#fff" stroke-width="6', color + '" stroke-width="3'].map(c => `<circle cx="${(a.x + b.x) / 2}" cy="${(a.y + b.y) / 2}" r="22" fill="none" stroke="${c}"/>`).join('');
      if (ex !== main && (big < 5 || ++n > 400)) return ''; return shape(ex, P, color); }).join('');
  }
  const seen = (list, P, size) => list.filter(ex => { if (ex.twin) return false; const [cx, cy] = mid(ex), p = P(cx, cy); return p.x > 0 && p.y > 0 && p.x < size.x && p.y < size.y; }).length;
  function fit(osd, r){
    const I = osd.world.getItemAt(0).getBounds(), cs = osd.viewport.getContainerSize(), ar = cs.x / cs.y, c = r.getCenter();
    const w = Math.min(Math.max(r.width, r.height * ar), Math.max(I.width, I.height * ar)), h = w / ar;
    const hold = (m, s, i, S) => s >= S ? i + S / 2 - s / 2 : Math.min(i + S - s, Math.max(i, m - s / 2));
    return new OpenSeadragon.Rect(hold(c.x, w, I.x, I.width), hold(c.y, h, I.y, I.height), w, h);
  }
  // written questions that are not hidden, plus one automatic question per marked structure without its own written Identify
  // question (faculty can turn those off: auto_quiz, auto_quiz_skip); the same rules as build() in quiz.html
  function questions(s){
    const q = (s.quiz || []).filter(x => x.visible !== false), skip = Array.isArray(s.auto_quiz_skip) ? s.auto_quiz_skip : [];
    return q.length + (s.image && s.image.file && s.auto_quiz !== false ? (s.regions || []).filter(r => spots(r).length && !skip.includes(r.id) && !q.some(x => x.region === r.id && x.type === 'identify')).length : 0);
  }
  // what counts as a click: held up to a second, moved up to 10 px (OpenSeadragon's own limits, 0.3 s and 5 px, dropped real clicks)
  const CLICK = { clickTimeThreshold: 1000, clickDistThreshold: 10 };
  // one click on a question: { hit } a right answer, { under } what else is marked there, or {} (nothing is)
  function answer(slide, r, fx, fy, v){ const L = all(slide, r), h = hit(L, fx, fy, v); if (h) return { hit: h };
    const u = under(slide, r, fx, fy, v); if (u) return { under: u }; const b = beside(L, fx, fy, v); return b ? { hit: b } : {}; }
  // a slide put together from several fields (a smear): where each field sits, in image pixels; none for an ordinary slide
  const layouts = {};
  const fields = file => layouts[file] || (layouts[file] = fetch(`../images/${file.replace(/\.dzi$/, '')}.layout.json`).then(r => r.ok ? r.json() : null).then(d => (d && d.fields) || []).catch(() => []));
  return { fields, spots, kin, all, answer, CLICK, svg, seen, fit, questions };
})();
