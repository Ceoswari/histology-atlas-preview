// Find it on the slide (Caleb, Dec 21, 2026): the slide step of a walk-through is a short quiz. It names a structure, the
// student clicks it on the real slide, and the page says whether that was right; if not, it names what they did click and
// why that is not it. Free exploring stays on the slide's own page. Used by module-render.js on slide steps.
// AtlasFind.mount(el, slide, { targets: [region ids], max, onDone(score, total) })
window.AtlasFind = (() => {
  const E = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const spots = AtlasMarks.spots;   // the same marks and the same rules as the quiz page (marks.js)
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
      ...AtlasMarks.CLICK, maxZoomPixelRatio: 2.2, gestureSettingsMouse: { clickToZoom: false } });
    let W = 1, H = 1, i = 0, score = 0, tries = 0, shown = null, done = false;
    osd.addHandler('open', () => { const s = osd.world.getItemAt(0).getContentSize(); W = s.x; H = s.y; draw(); });
    const P = (x, y) => osd.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(x * W, y * H));
    const size = () => osd.viewport.getContainerSize(), right = () => AtlasMarks.all(slide, T());
    // shown: null, { wrong } (what was clicked by mistake) or { main, gave } (over: every right answer in view is outlined)
    function draw(){ if (!osd.world.getItemCount()) return;
      svg.innerHTML = !shown || !T() ? '' : shown.wrong ? AtlasMarks.svg([shown.wrong], P, size(), '#a23b2a') : AtlasMarks.svg(right(), P, size(), shown.gave ? '#e8711a' : '#2e9e4f', shown.main); }
    ['animation', 'update-viewport', 'resize'].forEach(ev => osd.addHandler(ev, draw));
    const T = () => pool[i];
    function ask(){
      shown = null; draw(); tries = 0;
      if (i >= pool.length) return finish();
      const t = T();
      card.innerHTML = `<p class="fq-n">${i + 1} of ${pool.length}</p><h3>Find ${E(article(t.label))} <span class="fq-name">${E(t.label.toLowerCase().startsWith('the ') ? t.label.slice(4) : t.label)}</span></h3>
        <p class="fq-hint">Zoom and drag as you like, then click it on the slide.</p><div class="fq-say"></div>
        <p class="fq-row"><button type="button" class="btn sm" data-x="show">Show me</button><button type="button" class="btn sm" data-x="skip">Skip</button></p>`;
      card.querySelector('[data-x="show"]').onclick = () => reveal(null);
      card.querySelector('[data-x="skip"]').onclick = () => { i++; ask(); };
    }
    function reveal(got){
      const t = T(), ex = got || right()[0]; shown = { main: ex, gave: !got }; draw();
      if (!got) { const [x, y, w, h] = ex.box, m = Math.max(w * W, h * H, 100) * 3;   // stays where the student is looking when they found it
        osd.viewport.fitBounds(AtlasMarks.fit(osd, osd.viewport.imageToViewportRectangle(x * W + w * W / 2 - m / 2, y * H + h * H / 2 - m / 2, m, m))); }
      const say = card.querySelector('.fq-say');
      if (!got) say.innerHTML += `<p class="fq-look"><b>This is ${E(article(t.label))} ${E(t.label.toLowerCase())}.</b> ${E(first(t.identify, 2))}</p>`;
      card.querySelector('.fq-row').innerHTML = `<button type="button" class="btn primary sm" data-x="next">${i + 1 < pool.length ? 'Next structure' : 'See your score'}</button>`;
      card.querySelector('[data-x="next"]').onclick = () => { i++; ask(); };
    }
    osd.addHandler('canvas-click', e => {
      if (!e.quick || done || i >= pool.length || card.querySelector('[data-x="next"]')) return;
      const p = osd.viewport.viewerElementToImageCoordinates(e.position), fx = p.x / W, fy = p.y / H;
      const v = { W, H, zoom: osd.viewport.viewportToImageZoom(osd.viewport.getZoom(true)) }, t = T(), say = card.querySelector('.fq-say'), { hit: got, under: u } = AtlasMarks.answer(slide, t, fx, fy, v);
      if (got) { if (!tries) score++; const n = AtlasMarks.seen(right(), P, size());
        say.innerHTML = `<p class="fq-ok"><b>Right, that is ${E(article(t.label))} ${E(t.label.toLowerCase())}.</b> ${E(first(t.identify))}${n > 1 ? ` ${n} are marked in this view.` : ''}</p>`;
        return reveal(got); }
      shown = u ? { wrong: u.ex } : null; draw(); if (u) tries++;   // an unmarked spot costs nothing
      say.innerHTML = (u ? `<p class="fq-no"><b>That is marked as ${E(u.r.label)}.</b> ${E(first(u.r.identify))}</p>` : '<p class="fq-no"><b>Nothing is marked there</b>, so it does not count against you.</p>')
        + `<p class="fq-look">Look for: ${E(first(t.identify, 2))}</p>`;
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
  return { mount };
})();
