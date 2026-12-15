// Mockup for #48, direction B "color-coded atlas plate". Loaded only with slide.html?theme=atlas.
// Gives every structure one color (list chip, label bar, leader dot, outline), turns the panel head into a
// plate caption with a specimen record, and adds a filmstrip of the system's slides. Reads the page's globals
// (D, R, sel) without changing slide.html's logic.
(function () {
  // Colors chosen to stand off H&E pink and purple (no reds, pinks or violets)
  const PAL = ['#0b8f8f', '#d99a00', '#2563c9', '#2e9e4f', '#e8711a', '#0fb2d0', '#8fa000', '#5b6b82', '#c27c0e', '#1f7a5a'];
  const col = i => (typeof scol === 'function' ? scol(i) : PAL[i % PAL.length]);   // the page's own per-structure color wins
  // Filmstrip slides from the slide index via Atlas.listSlides (content/<system>/index.json, #67): [id, short title, thumbnail or null]
  let STRIP = null;
  const short = t => (t || '').split(/[,:]/)[0];
  const loadStrip = () => Atlas.listSlides((typeof D !== 'undefined' && D && D.system) || 'heme-onc')
    .then(slides => { STRIP = slides.map(s => [s.id, short(s.title), s.image.thumbnail ? '../' + s.image.thumbnail : null]); })
    .catch(() => { STRIP = []; });
  let loading = null;

  function paint() {
    if (typeof R === 'undefined' || !R.length) return;
    document.querySelectorAll('.tag').forEach(t => t.style.setProperty('--tc', col(+t.dataset.i)));
    document.querySelectorAll('.term[data-i]').forEach(t => t.style.setProperty('--tc', col(+t.dataset.i)));
    document.documentElement.style.setProperty('--c', sel != null ? col(sel) : '#15171b');
  }
  function plate() {
    if (typeof D === 'undefined' || !D || !STRIP || document.querySelector('.plate-no')) return;
    const h = document.querySelector('.panel-head'), img = D.image || {}, n = STRIP.findIndex(s => s[0] === D.id) + 1;
    h.insertAdjacentHTML('afterbegin', `<div class="plate-no">Plate ${n || ''} · ${(D.system || '').replace('-', '/')}</div>`);
    const src = (img.source || '').split(',')[0];
    // editing (AI drafts, full slide edits): the record folds under a one-line "Slide info" so the panel below has room (Caleb, Dec 15, 2026)
    const ed = document.body.classList.contains('editing');
    h.insertAdjacentHTML('beforeend', `${ed ? '<details class="rec-fold"><summary>Slide info</summary>' : ''}<dl class="record"><dt>Stain</dt><dd>${D.stain || ''}</dd>
      <dt>Scan</dt><dd>${img.objective || ''}${img.microns_per_pixel ? ', ' + img.microns_per_pixel + ' µm per pixel' : ''}</dd>
      <dt>Lectures</dt><dd>${(D.lectures || []).join(', ')}</dd><dt>Source</dt><dd>${src}</dd></dl>${ed ? '</details>' : ''}`);
    if (ed) { const t = h.querySelector('h2'); if (t) t.title = t.textContent; }
  }
  function strip() {
    if (document.querySelector('.filmstrip') || typeof D === 'undefined' || !D || !STRIP) return;
    const f = document.createElement('nav'); f.className = 'filmstrip'; f.setAttribute('aria-label', 'Slides in this system');
    f.innerHTML = `<button class="fs-tog" type="button"></button>` + STRIP.map(([id, t, th]) => `<a href="?slide=${id}&theme=atlas" class="${id === D.id ? 'here' : ''} ${th ? '' : 'none'}">
      ${th ? `<img src="${th}" alt="">` : ''}<span>${t}</span></a>`).join('');
    document.querySelector('.viewwrap').after(f);
    // the strip folds to a slim bar for a bigger slide (remembered)
    const tog = f.querySelector('.fs-tog'), apply = () => { const min = localStorage.getItem('histo-strip-min') === '1'; f.classList.toggle('min', min);
      tog.innerHTML = `<i data-lucide="${min ? 'chevrons-up' : 'chevrons-down'}"></i><span>${min ? 'Slides' : ''}</span>`;
      tog.title = min ? 'Show the slide strip' : 'Hide the slide strip'; if (window.lucide) lucide.createIcons(); };
    tog.onclick = () => { try { localStorage.setItem('histo-strip-min', f.classList.contains('min') ? '0' : '1'); } catch {} apply(); };
    apply();
  }
  const start = () => {
    const tick = () => { if (!STRIP && !loading && typeof D !== 'undefined' && D) loading = loadStrip(); plate(); strip(); paint(); };
    new MutationObserver(tick).observe(document.body, { childList: true, subtree: true });
    setInterval(tick, 400);   // outlines redraw on every pan; cheap enough for a mockup
    tick();
  };
  document.readyState === 'complete' ? start() : window.addEventListener('load', start);
})();
