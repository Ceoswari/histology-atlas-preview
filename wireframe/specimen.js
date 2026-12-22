// Pictures cut straight from the scans, for the system page (Thirth, Dec 22, 2026). No canvas is stored: each is put together from
// the slide's own tiles when it comes into view.
//   AtlasSpecimen.slide(el, slide, high, marks) the whole slide inside its edge, with a box where each close-up was taken
//   AtlasSpecimen.cell(el, slide, spot, scale) one outlined cell, scale css px per scan px
//   AtlasSpecimen.crop(el, slide, spot, css)   a square of tissue around a spot, with its outline
window.AtlasSpecimen = (() => {
  const info = {}, dpr = Math.min(2, window.devicePixelRatio || 1), num = (x, k) => +new RegExp(k + '="(\\d+)"').exec(x)[1];
  const meta = file => info[file] || (info[file] = fetch(`../images/${file}`).then(r => r.text()).then(x => { const W = num(x, 'Width'), H = num(x, 'Height');
    return { W, H, tile: num(x, 'TileSize'), lap: num(x, 'Overlap'), ext: /Format="(\w+)"/.exec(x)[1], top: Math.ceil(Math.log2(Math.max(W, H))), base: `../images/${file.replace(/\.dzi$/, '')}_files` }; }));
  const load = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  // the part [x, y, w, h] of a slide (scan px) as a canvas about `out` px wide
  async function part(file, [x, y, w, h], out){
    const m = await meta(file), lv = Math.max(0, Math.min(m.top, m.top + Math.ceil(Math.log2(out / w)))), k = Math.pow(2, lv - m.top);
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const T = m.tile, LW = Math.ceil(m.W * k), LH = Math.ceil(m.H * k), jobs = [];
    for (let i = Math.max(0, Math.floor(x * k / T)); i * T < Math.min(LW, (x + w) * k); i++) for (let j = Math.max(0, Math.floor(y * k / T)); j * T < Math.min(LH, (y + h) * k); j++)
      jobs.push(load(`${m.base}/${lv}/${i}_${j}.${m.ext}`).then(im => { if (im) g.drawImage(im, i * T - (i ? m.lap : 0) - x * k, j * T - (j ? m.lap : 0) - y * k); }));
    await Promise.all(jobs); return { c, g, k, m };
  }
  const put = (el, c, w, h) => { c.style.width = w + 'px'; c.style.height = h ? h + 'px' : 'auto'; el.replaceChildren(c); };
  // the whole slide inside its own edge, `high` css px tall; a tall one lies on its side, as on the glass. marks: [{ id, ex }] boxed
  async function slide(el, s, high, marks){
    const file = s.image.file, m = await meta(file), tall = m.H > m.W, fields = await AtlasMarks.fields(file), wide = Math.round(high * (tall ? m.H / m.W : m.W / m.H));
    const { c, g } = await part(file, [0, 0, m.W, m.H], (tall ? high : wide) * dpr);
    if (!fields.length) { const d = g.getImageData(0, 0, c.width, c.height), a = d.data;   // black and pure white blocks were never scanned: show them as glass
      for (let i = 0; i < a.length; i += 4) { const hi = Math.max(a[i], a[i + 1], a[i + 2]), lo = Math.min(a[i], a[i + 1], a[i + 2]); if (hi - lo < 9 && (hi < 215 || lo > 236)) { a[i] = 243; a[i + 1] = 242; a[i + 2] = 243; } } g.putImageData(d, 0, 0); }
    const o = document.createElement('canvas'), q = o.getContext('2d'); o.width = tall ? c.height : c.width; o.height = tall ? c.width : c.height;
    if (tall) { q.translate(c.height, 0); q.rotate(Math.PI / 2); } q.drawImage(c, 0, 0);
    el.style.aspectRatio = `${o.width} / ${o.height}`; el.style.width = wide + 'px'; el.replaceChildren(o);
    marks.forEach(({ id, ex }) => { let [x, y, w, h] = ex.box; if (tall) [x, y, w, h] = [1 - y - h, x, h, w]; const b = document.createElement('i'), W = Math.max(w, 9 / wide), H = Math.max(h, 9 / high);
      b.dataset.at = id; Object.assign(b.style, { left: Math.min(1 - W, Math.max(0, x + w / 2 - W / 2)) * 100 + '%', top: Math.min(1 - H, Math.max(0, y + h / 2 - H / 2)) * 100 + '%', width: W * 100 + '%', height: H * 100 + '%' }); el.append(b); });
  }
  const trace = (g, ex, m, x, y, k) => { g.beginPath(); if (ex.outline && ex.outline.length) ex.outline.forEach(P => { P.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo']((a * m.W - x) * k, (b * m.H - y) * k)); g.closePath(); });
    else { const [bx, by, bw, bh] = ex.box; g.ellipse(((bx + bw / 2) * m.W - x) * k, ((by + bh / 2) * m.H - y) * k, bw * m.W * k / 2, bh * m.H * k / 2, 0, 0, 7); } };
  async function cell(el, s, ex, scale){
    const m = await meta(s.image.file), pad = 3, x = ex.box[0] * m.W - pad, y = ex.box[1] * m.H - pad, w = ex.box[2] * m.W + 2 * pad, h = ex.box[3] * m.H + 2 * pad;
    const { c, k } = await part(s.image.file, [x, y, w, h], w * scale * dpr), o = document.createElement('canvas'), g = o.getContext('2d'); o.width = Math.round(w * scale * dpr); o.height = Math.round(h * scale * dpr);
    const z = o.width / w; g.imageSmoothingQuality = 'high'; trace(g, ex, m, x, y, z); g.lineJoin = 'round'; g.save(); g.clip('evenodd'); g.drawImage(c, 0, 0, w * z, h * z); g.restore(); put(el, o, w * scale);
  }
  async function crop(el, s, ex, css, pad = 2.6){
    const m = await meta(s.image.file); let w = Math.max(ex.box[2] * m.W, ex.box[3] * m.H, 34) * pad, cx = (ex.box[0] + ex.box[2] / 2) * m.W, cy = (ex.box[1] + ex.box[3] / 2) * m.H;
    const f = (await AtlasMarks.fields(s.image.file)).find(f => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h) || { x: 0, y: 0, w: m.W, h: m.H };   // stays inside one field of a smear
    // spread over most of the slide (a capsule, the red pulp): one stretch of its edge
    const room = Math.min(f.w, f.h); if (w > room) { const P = (ex.outline || []).flat(), mid = P.reduce((a, p) => { const d = Math.hypot(p[0] - .3, p[1] - .5); return !a || d < a.d ? { d, p } : a; }, null); if (mid && w / pad > room * .6) { cx = mid.p[0] * m.W; cy = mid.p[1] * m.H; w = room * .5; } else w = room; }
    const x = Math.max(f.x, Math.min(f.x + f.w - w, cx - w / 2)), y = Math.max(f.y, Math.min(f.y + f.h - w, cy - w / 2));
    const { c } = await part(s.image.file, [x, y, w, w], css * dpr), o = document.createElement('canvas'), g = o.getContext('2d'), z = css * dpr / w; o.width = o.height = css * dpr; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height);
    const thin = css < 100 ? .6 : 1; trace(g, ex, m, x, y, z); g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 5 * thin * dpr; g.stroke(); g.strokeStyle = '#0fb2d0'; g.lineWidth = 2.5 * thin * dpr; g.stroke(); put(el, o, css); o.style.maxWidth = '100%';
  }
  // a spot with its box taken from its outline (the stored box is sometimes tighter, which cut cells off flat)
  const fitBox = e => { const p = (e.outline || []).flat(); if (!p.length) return e; const X = p.map(q => q[0]), Y = p.map(q => q[1]), x = Math.min(...X), y = Math.min(...Y); return { ...e, box: [x, y, Math.max(...X) - x, Math.max(...Y) - y] }; };
  // the first example that is a whole cell: one traced up against the edge of a picture has long flat sides
  const flat = ex => { let f = 0, all = 0; const [, , w, h] = ex.box; (ex.outline || []).forEach(P => P.forEach((p, i) => { const q = P[(i + 1) % P.length], dx = Math.abs(p[0] - q[0]) / w, dy = Math.abs(p[1] - q[1]) / h, l = Math.hypot(dx, dy); all += l; if (Math.min(dx, dy) < 0.004) f += l; })); return all ? f / all : 1; };
  const whole = spots => { const L = spots.map(fitBox).map(e => [flat(e), e]); return (L.find(x => x[0] < 0.1) || L.reduce((a, b) => (b[0] < a[0] ? b : a)))[1]; };
  // draw when the row comes near the screen
  const later = (el, f) => { const b = el.getBoundingClientRect(); if (!window.IntersectionObserver || (b.top < innerHeight + 300 && b.bottom > -300)) return f(); const io = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { io.disconnect(); f(); } }, { rootMargin: '500px' }); io.observe(el); };
  return { slide, cell, crop, later, whole, fitBox, meta };
})();
