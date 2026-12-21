// Find it on the slide (Caleb, Dec 21, 2026): the slide step of a walk-through is a short quiz. It names a structure, the
// student clicks it on the real slide, and the page says whether that was right; if not, it names what they did click and
// why that is not it. Free exploring stays on the slide's own page. Used by module-render.js on slide steps.
// AtlasFind.mount(el, slide, { targets: [region ids], max, onDone(score, total) })
window.AtlasFind = (() => {
  const E = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const mark = e => { if (!e) return null; if (Array.isArray(e.box) && e.box.length === 4) return e;
    const pts = Array.isArray(e.outline) ? e.outline.flat().filter(q => Array.isArray(q) && q.length === 2) : [];
    if (!pts.length) return null; const xs = pts.map(q => +q[0]), ys = pts.map(q => +q[1]), x = Math.min(...xs), y = Math.min(...ys);
    return { ...e, box: [x, y, Math.max(...xs) - x, Math.max(...ys) - y] }; };
  const spots = r => [{ box: r.box, outline: r.outline, marker: r.marker }, ...(r.examples || [])].map(mark).filter(Boolean);
  const inPoly = (P, x, y) => { let c = false; for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
    const [xa, ya] = P[a], [xb, yb] = P[b]; if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) c = !c; } return c; };
  const area = rings => Math.abs(rings.reduce((t, P) => t + P.reduce((s, p, k) => { const q = P[(k + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2, 0));
  // the smallest marked shape under a point (a cell wins over the tissue around it), hidden cell tags included
  function hit(regions, fx, fy, tol){
    let best = null;
    regions.forEach(r => {
      const test = ex => { if (!ex || !ex.box) return; const [x, y, w, h] = ex.box, pad = Math.max(w, h) * 0.06 + tol;
        const ring = ex.outline && ex.outline.length && ex.marker !== 'line';
        const on = ring ? ex.outline.filter(P => P.length > 2 && inPoly(P, fx, fy)).length % 2 === 1
          || (Math.max(w, h) < tol * 6 && fx >= x - pad && fx <= x + w + pad && fy >= y - pad && fy <= y + h + pad)   // tiny cells forgive a near miss
          : fx >= x - pad && fx <= x + w + pad && fy >= y - pad && fy <= y + h + pad;
        const a = ring ? area(ex.outline) : w * h;
        if (on && (!best || a < best.a)) best = { r, ex, a }; };
      spots(r).forEach(test); (r.instances || []).forEach(b => test(Array.isArray(b) ? { box: b } : b));
    });
    return best;
  }
  const first = (s, n = 1) => String(s || '').split(/(?<=\.)\s/).slice(0, n).join(' ');
  const article = w => /^[aeiou]/i.test(w) ? 'an' : 'a';
  function mount(el, slide, o = {}){
    const regions = (slide.regions || []).filter(r => r.kind !== 'pathology');
    const usable = regions.filter(r => spots(r).length || (r.instances || []).length);
    let pool = (o.targets || []).map(id => usable.find(r => r.id === id)).filter(Boolean);
    if (pool.length < 3) pool = usable.slice();
    pool = [...new Map(pool.map(r => [r.id, r])).values()].sort(() => Math.random() - 0.5).slice(0, o.max || 8);
    el.innerHTML = `<div class="fq"><div class="fq-stage"><div class="fq-osd"></div><svg class="fq-olay"></svg></div>
      <aside class="fq-card" aria-live="polite"></aside></div>`;
    const card = el.querySelector('.fq-card'), svg = el.querySelector('.fq-olay');
    if (OpenSeadragon.setImageFormatsSupported) OpenSeadragon.setImageFormatsSupported({ webp: true });
    const osd = OpenSeadragon({ element: el.querySelector('.fq-osd'), tileSources: `../images/${slide.image.file}`, showNavigationControl: false,
      maxZoomPixelRatio: 2.2, gestureSettingsMouse: { clickToZoom: false } });
    let W = 1, H = 1, i = 0, score = 0, tries = 0, shown = [], done = false;
    osd.addHandler('open', () => { const s = osd.world.getItemAt(0).getContentSize(); W = s.x; H = s.y; draw(); });
    const P = (x, y) => osd.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(x * W, y * H));
    const path = ex => ex.outline && ex.outline.length ? ex.outline.map(R => 'M' + R.map(p => { const q = P(p[0], p[1]); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join('L') + 'Z').join('')
      : (() => { const [x, y, w, h] = ex.box, a = P(x, y), b = P(x + w, y + h); return `M${a.x},${a.y}H${b.x}V${b.y}H${a.x}Z`; })();
    function draw(){ svg.innerHTML = shown.map(s => `<path d="${path(s.ex)}" class="fq-${s.c}"/>`).join(''); }
    ['animation', 'update-viewport', 'resize'].forEach(ev => osd.addHandler(ev, draw));
    const T = () => pool[i];
    function ask(){
      shown = []; draw(); tries = 0;
      if (i >= pool.length) return finish();
      const t = T();
      card.innerHTML = `<p class="fq-n">${i + 1} of ${pool.length}</p><h3>Find ${E(article(t.label))} <span class="fq-name">${E(t.label.toLowerCase().startsWith('the ') ? t.label.slice(4) : t.label)}</span></h3>
        <p class="fq-hint">Zoom and drag as you like, then click it on the slide.</p><div class="fq-say"></div>
        <p class="fq-row"><button type="button" class="btn sm" data-x="show">Show me</button><button type="button" class="btn sm" data-x="skip">Skip</button></p>`;
      card.querySelector('[data-x="show"]').onclick = () => reveal(false);
      card.querySelector('[data-x="skip"]').onclick = () => { i++; ask(); };
    }
    function reveal(right){
      const t = T(), ex = spots(t)[0] || { box: (t.instances || [])[0] }; shown.push({ ex, c: 'right' }); draw();
      const [x, y, w, h] = ex.box, m = Math.max(w * W, h * H) * 3;
      osd.viewport.fitBounds(osd.viewport.imageToViewportRectangle(x * W + w * W / 2 - m / 2, y * H + h * H / 2 - m / 2, m, m));
      const say = card.querySelector('.fq-say');
      if (!right) say.innerHTML += `<p class="fq-look"><b>This is ${E(article(t.label))} ${E(t.label.toLowerCase())}.</b> ${E(first(t.identify, 2))}</p>`;
      card.querySelector('.fq-row').innerHTML = `<button type="button" class="btn primary sm" data-x="next">${i + 1 < pool.length ? 'Next structure' : 'See your score'}</button>`;
      card.querySelector('[data-x="next"]').onclick = () => { i++; ask(); };
    }
    osd.addHandler('canvas-click', e => {
      if (!e.quick || done || i >= pool.length || card.querySelector('[data-x="next"]')) return;
      const p = osd.viewport.viewerElementToImageCoordinates(e.position), fx = p.x / W, fy = p.y / H;
      const tol = 6 / Math.max(1, osd.viewport.viewportToImageZoom(osd.viewport.getZoom(true)) * W);   // about 6 screen px
      const h = hit(regions, fx, fy, tol), t = T(), say = card.querySelector('.fq-say');
      tries++;
      if (h && h.r.id === t.id) { if (tries === 1) score++; shown = [{ ex: h.ex, c: 'right' }]; draw();
        say.innerHTML = `<p class="fq-ok"><b>Right, that is ${E(article(t.label))} ${E(t.label.toLowerCase())}.</b> ${E(first(t.identify))}</p>`;
        return reveal(true); }
      shown = [{ ex: h ? h.ex : { box: [fx - tol, fy - tol, 2 * tol, 2 * tol] }, c: 'wrong' }]; draw();
      say.innerHTML = h ? `<p class="fq-no"><b>That is ${E(article(h.r.label))} ${E(h.r.label.toLowerCase())}, not ${E(article(t.label))} ${E(t.label.toLowerCase())}.</b> ${E(first(h.r.identify))}</p>
          <p class="fq-look">Look for: ${E(first(t.identify, 2))}</p>`
        : `<p class="fq-no"><b>Nothing labeled there.</b> Look for: ${E(first(t.identify, 2))}</p>`;
    });
    function finish(){
      done = true;
      card.innerHTML = `<h3>${score} of ${pool.length} on the first try</h3><p>${score === pool.length ? 'Every one first time.' : 'Try it again for a new set, or explore the slide on its own.'}</p>
        <p class="fq-row"><button type="button" class="btn sm" data-x="again">Try again</button><a class="btn primary sm" href="slide.html?slide=${encodeURIComponent(slide.id)}">Explore the slide</a></p>`;
      card.querySelector('[data-x="again"]').onclick = () => { done = false; i = 0; score = 0; pool.sort(() => Math.random() - 0.5); ask(); };
      if (o.onDone) o.onDone(score, pool.length);
    }
    ask();
    return { osd };
  }
  return { mount, hit };
})();
