// Faculty edit mode drawn with Annotorious for OpenSeadragon (#58, local trial; the engine choice is decision D4).
// Loaded by slide.html only in ?mode=edit, and not with &engine=classic. Uses slide.html's globals (R, sel, selEx, osd, W, H ...).
// Each place a structure appears (region i, example j) is one annotation with id "i:j". Student view never loads this.
window.AE = { anno: null, tools: false, replace: false, drawTool: null, filterKey: '', saveT: null, clampT: null };
const AID = (i, j) => `${i}:${j}`;
const parseAID = id => { const m = /^(\d+):(\d+)$/.exec(id || ''); return m ? [+m[1], +m[2]] : null; };
const bnd = (x0, y0, x1, y1) => ({ minX: x0, minY: y0, maxX: x1, maxY: y1 });

// An outline is a list of polygons drawn even-odd (a ring is outer + inner, a polygon inside another is a hole).
// Annotorious 3.10 has a MULTIPOLYGON shape (polygons, each an outer ring plus holes), so a multi-polygon outline maps
// onto it: a polygon inside an odd number of others becomes a hole of the smallest one around it. aeNest gives, for
// each stored polygon k, its [element, ring] place, so saving puts every ring back in its stored order (none dropped).
const aeArea = P => Math.abs(P.reduce((s, p, k) => { const q = P[(k + 1) % P.length]; return s + p[0]*q[1] - q[0]*p[1]; }, 0)) / 2;
const aeInside = (P, [x, y]) => { let c = false;
  for (let a = 0, b = P.length - 1; a < P.length; b = a++) { const [xa, ya] = P[a], [xb, yb] = P[b];
    if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) c = !c; }
  return c; };
function aeNest(outline){
  const around = outline.map((P, k) => outline.map((Q, m) => m !== k && Q.length >= 3 && P.length && aeInside(Q, P[0]) ? m : -1).filter(m => m >= 0));
  const els = [], place = [], elOf = {};
  outline.forEach((P, k) => { if (around[k].length % 2 === 0) { elOf[k] = els.length; place[k] = [els.length, 0]; els.push([k]); } });
  outline.forEach((P, k) => { if (around[k].length % 2 === 0) return;
    const par = around[k].filter(m => elOf[m] != null).sort((a, b) => aeArea(outline[a]) - aeArea(outline[b]))[0];
    if (par == null) { elOf[k] = els.length; place[k] = [els.length, 0]; els.push([k]); return; }
    const e = elOf[par]; place[k] = [e, els[e].length]; els[e].push(k); });
  return { els, place };
}
const aeBounds = pts => { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return bnd(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)); };
// stored spot (fractions of image width / height) -> Annotorious native selector (image pixels)
function aeShape(ex){
  const [x, y, w, h] = ex.box, m = ex.marker || (ex.outline ? 'outline' : 'circle');
  const X = x*W, Y = y*H, Wd = w*W, Hd = h*H, O = ex.outline;
  if (m === 'outline' && O && O.length > 1 && O.every(P => P && P.length >= 3)) {
    const px = P => P.map(([a, b]) => [a*W, b*H]), { els } = aeNest(O);
    const polygons = els.map(ks => ({ rings: ks.map(k => ({ points: px(O[k]) })), bounds: aeBounds(px(O[ks[0]])) }));
    return { type: 'MULTIPOLYGON', geometry: { polygons, bounds: aeBounds(polygons.flatMap(e => e.rings[0].points)) } };
  }
  if (m === 'outline' && O && O[0] && O[0].length >= 3) {
    const pts = O[0].map(([a, b]) => [a*W, b*H]);
    return { type: 'POLYGON', geometry: { points: pts, bounds: aeBounds(pts) } };
  }
  if (m === 'circle' && AE.tools) return { type: 'ELLIPSE', geometry: { cx: X + Wd/2, cy: Y + Hd/2, rx: Wd/2, ry: Hd/2, bounds: bnd(X, Y, X + Wd, Y + Hd) } };
  return { type: 'RECTANGLE', geometry: { x: X, y: Y, w: Wd, h: Hd, bounds: bnd(X, Y, X + Wd, Y + Hd) } };
}
// Annotorious selector -> { box, outline }. A coordinate whose pixel value did not move keeps its stored number (no drift).
function aeFromShape(s, old){
  const g = s.geometry, ob = old && old.box, oo = (old && old.outline) || [];
  const K = (px, f, D) => (f != null && Math.abs(px - f*D) < 1e-6) ? f : r4(px / D);
  const ring = (pts, op) => pts.map(([a, b], k) => [K(a, op && op[k] && op[k][0], W), K(b, op && op[k] && op[k][1], H)]);
  let x0, y0, w, h, outline = null;
  if (s.type === 'RECTANGLE' && !g.rot) { x0 = g.x; y0 = g.y; w = g.w; h = g.h; }
  else if (s.type === 'ELLIPSE') { x0 = g.cx - g.rx; y0 = g.cy - g.ry; w = 2*g.rx; h = 2*g.ry; }
  else { const b = g.bounds; x0 = b.minX; y0 = b.minY; w = b.maxX - b.minX; h = b.maxY - b.minY; }
  if (s.type === 'POLYGON') outline = [ring(g.points, oo[0])];
  if (s.type === 'MULTIPOLYGON') {
    const R0 = g.polygons.map(e => e.rings.map(r => r.points)), nest = oo.length > 1 ? aeNest(oo) : null;
    const same = nest && nest.els.length === R0.length && nest.els.every((ks, e) => ks.length === R0[e].length);
    outline = same ? oo.map((P, k) => { const [e, r] = nest.place[k]; return ring(R0[e][r], P); })   // stored order
      : R0.flat().map(pts => ring(pts, null));                                                      // shape changed: every ring, element order
  }
  return { box: [K(x0, ob && ob[0], W), K(y0, ob && ob[1], H), K(w, ob && ob[2], W), K(h, ob && ob[3], H)], outline };
}
const aeAnno = (i, j, ex) => ({ id: AID(i, j), bodies: [], target: { annotation: AID(i, j), selector: aeShape(ex) } });

// colors: each structure's own color; the open one is a little bolder
function aeStyle(a, st){
  const p = parseAID(a.id), c = p && R[p[0]] ? scol(p[0]) : '#111', on = st && st.selected;
  return Object.assign({ stroke: c, strokeWidth: on ? 3 : 2, fill: c, fillOpacity: on ? 0.16 : 0.06 }, p && window.Style ? Style.anno(p[0], on) : {});   // #37 faculty style
}
function aeRestyle(){ if (AE.anno) AE.anno.setStyle(aeStyle); }
// show the shapes of structures whose marker is on, plus the open one (same rule as the student overlay)
function aeFilter(){
  if (!AE.anno) return; const key = [...markersOn].join('|') + '#' + sel + '#' + R.length;
  if (key === AE.filterKey) return; AE.filterKey = key;
  if (sel == null && AE.anno.getSelected().length) { aeFlush(); AE.anno.cancelSelected(); }   // e.g. Home (0) closed the structure
  AE.anno.setFilter(a => { const p = parseAID(a.id); if (!p) return true; const r = R[p[0]]; return !!r && (p[0] === sel || markersOn.has(r.id)); });
}
// rebuild every annotation from the slide data (after add, delete, reorder, marker change, discard ...)
function aeSync(){
  const a = AE.anno; if (!a) return; aeFlush();
  const L = []; R.forEach((r, i) => exs(r).forEach((ex, j) => { if (ex.marker !== 'line') L.push(aeAnno(i, j, ex)); }));   // open lines are drawn by the page itself
  a.setAnnotations(L, true); AE.filterKey = ''; aeFilter(); aeSelect();
}
function aeSelect(){
  const a = AE.anno; if (!a) return;
  if (sel == null || !R[sel] || !exs(R[sel])[selEx]) { a.cancelSelected(); return; }
  const id = AID(sel, selEx), cur = a.getSelected();
  if (!(cur.length === 1 && cur[0].id === id)) a.setSelected(id, true);
}
// keep the draft in step without writing localStorage on every pointer move
function aeFlush(){ if (AE.saveT) { clearTimeout(AE.saveT); AE.saveT = null; markDirty(); } }

// moving, resizing or reshaping a shape writes straight back to the slide data, so labels follow while you drag
function aeApply(i, j, s){
  const r = R[i]; if (!r) return; const o = j === 0 ? r : (r.examples || [])[j - 1]; if (!o || !o.box) return;
  const b0 = o.box, g = aeFromShape(s, o);
  if (g.outline) o.outline = g.outline;
  else if (o.outline && g.box[2] === b0[2] && g.box[3] === b0[3]) {      // a plain move carries a hidden outline along (as the classic box did)
    const mx = g.box[0] - b0[0], my = g.box[1] - b0[1]; o.outline = o.outline.map(poly => poly.map(([a, b]) => [r4(a + mx), r4(b + my)])); }
  o.box = g.box; edited.add(r.id); update();
  clearTimeout(AE.saveT); AE.saveT = setTimeout(() => { AE.saveT = null; aeClamp(i, j); markDirty(); }, 300);
}
// the classic editor kept boxes on the image; do the same once a drag settles
function aeClamp(i, j){
  const r = R[i]; if (!r) return; const o = j === 0 ? r : (r.examples || [])[j - 1]; if (!o || !o.box) return;
  let [x, y, w, h] = o.box; w = Math.min(w, 1); h = Math.min(h, 1); const nx = clamp(x, 0, 1 - w), ny = clamp(y, 0, 1 - h);
  if (nx === x && ny === y && w === o.box[2] && h === o.box[3]) return;
  if (o.outline) o.outline = o.outline.map(poly => poly.map(([a, b]) => [r4(clamp(a + nx - x, 0, 1)), r4(clamp(b + ny - y, 0, 1))]));
  o.box = [nx, ny, w, h].map(r4); AE.anno.updateAnnotation(aeAnno(i, j, o)); update();
}
// a new shape: turn it into a new example (or the redrawn outline) of the open structure, then give it its "i:j" id
function aeCreated(c){
  const a = AE.anno, t = tool; a.removeAnnotation(c.id);
  if (sel == null) { aeSetTool('select'); return setSt('Pick a structure in the list first, then draw it on the slide'); }
  const r = R[sel], g = aeFromShape(c.target.selector, null);
  if (g.box[2] * W < 4 || g.box[3] * H < 4) { aeSync(); return setSt('Drag a bigger shape'); }
  const mk = t === 'poly' ? 'outline' : t === 'rect' ? 'rect' : t === 'arrow' ? 'arrow' : 'circle';
  if (AE.replace && exs(r).length) { const o = spot(r, selEx); o.box = g.box; o.outline = g.outline; o.marker = 'outline'; delete o.angle; }
  else if (!r.box) { r.box = g.box; r.outline = g.outline;
    if (mk === 'outline') delete r.marker; else r.marker = mk; if (mk === 'arrow') r.angle = 225; else delete r.angle; }
  else { r.examples = r.examples || []; r.examples.push(Object.assign({ box: g.box, outline: g.outline }, mk === 'outline' ? {} : { marker: mk }, mk === 'arrow' ? { angle: 225 } : {})); }
  const replaced = AE.replace; markersOn.add(r.id); saveVis(); markDirty();
  if (!replaced) selEx = exs(r).length - 1;
  refreshAll(); update(); aeSetTool('select'); aeSelect();
  setSt(replaced ? `Saved outline for ${r.label} (example ${selEx + 1})` : `Added example ${selEx + 1} of "${r.label}". Pick a tool again to add another.`);
}
// tool palette -> Annotorious tools. Circle and Arrow are our display styles, so they still make a box.
const AE_TOOL = { rect: 'rectangle', arrow: 'rectangle', ellipse: 'ellipse', poly: 'polygon' };
function aeSetTool(t, opt = {}){
  const a = AE.anno; if (!a) return;
  if (t === 'ellipse' && !AE.tools) t = 'rect';
  if (t !== 'select' && sel == null) return askStructure(t);
  if (tracing && t !== 'pen') { tracing = null; $('osd').classList.remove('tracing'); traceUI(); }
  tool = t; AE.replace = (t === 'poly' || t === 'pen') && !!opt.replace;
  document.querySelectorAll('#tools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  if (t === 'select') { AE.drawTool = null; a.setDrawingEnabled(false); try { a.cancelDrawing(); } catch {} return; }
  if (t === 'pen') {   // freehand: Annotorious has no freehand tool, so the pen uses the editor's own marker tracing (finishTrace)
    AE.drawTool = null; a.setDrawingEnabled(false); try { a.cancelDrawing(); } catch {} a.cancelSelected();
    traceNew = !AE.replace || !exs(R[sel]).length; tracing = []; traceHist = []; stroke = null; $('osd').classList.add('tracing'); drawOutline();
    return setSt(`Pen: drag around "${R[sel].label}" like a marker; ${penClose ? 'it closes itself when you let go' : 'lift, zoom or move, and keep going; Enter finishes'}${AE.replace ? ' (replaces this example)' : ''}. Shift+drag pans, Esc stops.`); }
  AE.drawTool = AE_TOOL[t]; a.cancelSelected(); a.setDrawingMode(t === 'poly' ? 'click' : 'drag'); a.setDrawingTool(AE.drawTool); a.setDrawingEnabled(true);
  const tip = { rect: 'Rectangle: drag a box over it', ellipse: 'Ellipse: drag over it (Shift for a circle)',
    arrow: 'Arrow: drag a small box on the spot the arrow points at, then set its direction in the form',
    poly: 'Outline: click points around it, click the first point (or double-click) to close' }[t];
  setSt(`${tip} for "${R[sel].label}"${AE.replace ? ' (replaces this example)' : ''}. Esc to stop.`);
}

function aeInit(){
  const A = window.AnnotoriousOSD; if (!A || !osd || AE.anno) return;
  const a = A.createOSDAnnotator(osd, { drawingEnabled: false, drawingMode: 'drag', userSelectAction: 'EDIT', autoSave: false, style: aeStyle });
  try { if (window.AnnotoriousTools) AnnotoriousTools.mountPlugin(a); } catch (e) { setSt('Ellipse tool did not load: circles are edited as boxes'); }
  AE.tools = a.listDrawingTools().includes('ellipse'); AE.anno = a;
  a.on('createAnnotation', c => { if (!parseAID(c.id)) setTimeout(() => aeCreated(c), 0); });
  a.on('selectionChanged', L => {
    if (!L || L.length !== 1) return; const p = parseAID(L[0].id); if (!p || !R[p[0]]) return; const [i, j] = p;
    if (i === sel && j === selEx) return; if (i !== sel) detailOpen = true; aeFlush();
    labelsOn.add(R[i].id); markersOn.add(R[i].id); saveVis(); sel = i; selEx = j; page = 0; renderPage(); $('viewSel').value = i; update(); });
  a.on('deleteAnnotation', d => { const p = parseAID(d.id); if (!p) return; const before = JSON.stringify(R);
    sel = p[0]; selEx = p[1]; removeSpot(); if (JSON.stringify(R) === before) aeSync(); });
  a.state.store.observe(ev => (ev.changes.updated || []).forEach(u => { const p = parseAID(u.newValue.id);
    if (p && u.newValue.target && u.newValue.target !== u.oldValue.target) aeApply(p[0], p[1], u.newValue.target.selector); }), { origin: 'LOCAL' });
  // palette: pen is freehand (the editor's own tracing), outline is Annotorious click-points; ellipse only if the plugin loaded
  const T = k => document.querySelector(`#tools [data-tool="${k}"]`);
  T('pen').hidden = false; T('poly').hidden = false;
  if (!AE.tools) { T('ellipse').hidden = true; T('poly').title += '. Ellipse tool unavailable, so circles are drawn as boxes.'; }
  T('arrow').title = 'Arrow: drag a small box on the spot it points at, then set its direction in the form (F7)';
  T('select').title = 'Select: click a shape, then drag it, its handles or its points (Esc)';
  $('tools').classList.add('anno');
  const n = document.querySelector('#editbar .note'); if (n) n.textContent = 'Click a shape to select it, then drag it, its handles or its points. Edits stay in this browser until you download.';
  aeSync();
}
