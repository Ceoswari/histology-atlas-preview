// The module walk-through as students see it (#24, #82, #105): the step list, progress, and one step at a time (intro,
// slide, reading, picture, quick check, quiz). Used by module.html for students and by the faculty in-place editor
// (admin/module-edit.html, #132), which renders the same steps and makes them editable, so the two can never drift.
// ModuleRender.create(root, o) -> { steps, go(i), step }. o: { M (module or null), byId (slide docs), L (lecture row),
//   LEC, SUPA, pkey (progress key), persist (keep progress in localStorage), preview (keep steps whose slide is missing),
//   onStep(i, count), editing (#132: the in-place editor; like preview, plus onRendered(step, i, root) after every render) }. Needs atlas-data.js (Atlas), rich-html.js (AtlasRich) and DOMPurify for rich text.
// #116: guided slide sections and the review (kinds 'guided' and 'review') use their own layout: the slide big on the left,
// the text on the right, Back and Next at the bottom, drawn by guided-slide.js (GuidedSlide). One viewer per root, kept
// across guided steps and across re-renders (the in-place editor), so the slide glides instead of reloading.
window.ModuleRender = (() => {
  const KEY = 'histo-modules', E = v => Atlas.esc(v), kindOf = st => st.kind || 'slide';
  const onSlide = k => k === 'slide' || k === 'guided', isGuided = st => st.kind === 'guided' || st.kind === 'review';
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // one short check per slide: a written quiz item if there is one, else "which structure matches this description"
  function makeCheck(s){
    const labels = s.regions.map(r => r.label);
    const q = (s.quiz || []).filter(x => x.visible !== false)[0];
    if (q) { const r = s.regions.find(x => x.id === q.region) || {}; const ans = r.label || q.answer;
      return { prompt: q.prompt, answer: ans, choices: shuffle([ans, ...shuffle(labels.filter(l => l !== ans)).slice(0, 3)]), why: q.why, region: q.region }; }
    const r = s.regions.find(x => x.identify);
    if (r) return { prompt: `Which structure looks like this: ${r.identify.charAt(0).toLowerCase() + r.identify.slice(1)}`, answer: r.label,
      choices: shuffle([r.label, ...shuffle(labels.filter(l => l !== r.label)).slice(0, 3)]), why: r.function ? `What it does: ${r.function}` : '', region: r.id };
    return null;
  }
  const rich = (html, text) => window.AtlasRich ? AtlasRich.render(html, text) : Atlas.richText(text);
  const inner = (html, text) => window.AtlasRich ? AtlasRich.body(html, text) : Atlas.richText(text);
  const unwritten = st => st.kind === 'reading' && !String(st.d.text || '').trim() && !(st.d.html && window.AtlasRich && !AtlasRich.isEmpty(st.d.html));
  const imgSrc = u => /^https:\/\//.test(u) ? u : '../' + u;
  // a picture (picture steps and a reading's picture). With a placement or width it uses the rich text figure (rich-content.css)
  const placed = im => !!(im && (im.place || im.width));
  const figure = (im, cls) => {
    if (!im || !im.url) return '';
    if (placed(im)) { const w = String(im.width || 'm'), pct = /^\d+$/.test(w), place = im.place || 'center';
      return `<figure class="rt-fig rt-place-${E(place)} rt-w-${pct ? 'pct' : E(w)}"${pct && place !== 'full' ? ` style="width:${+w}%"` : ''}><img src="${E(imgSrc(im.url))}" alt="${E(im.alt || im.caption || '')}">
        ${im.caption || im.credit ? `<figcaption>${im.caption ? `<span class="rt-caption">${E(im.caption)}</span>` : ''}${im.credit ? `<span class="rt-credit">${E(im.credit)}</span>` : ''}</figcaption>` : ''}</figure>`; }
    return `<figure class="fig${cls ? ' ' + cls : ''}"><img src="${E(imgSrc(im.url))}" alt="${E(im.alt || im.caption || '')}">
    ${im.caption || im.credit ? `<figcaption>${im.caption ? E(im.caption) : ''}${im.credit ? ` <span class="credit">${E(im.credit)}</span>` : ''}</figcaption>` : ''}</figure>`;
  };
  const TBW = '<div class="tbw" role="note"><span class="tbw-mark" aria-hidden="true"></span><div><b>To be written by faculty</b><p>A faculty member will write this reading. It is here so you can see where the topic goes; skip ahead any time.</p></div></div>';
  // a reading: the rich text, or the older plain text; a picture placed left or right goes first so the text wraps beside it
  function reading(d, st){
    if (unwritten(st)) return TBW + figure(d.image);
    if (placed(d.image) && d.image.place !== 'full' && d.image.place !== 'center')
      return `<div class="prose"><div class="rt">${figure(d.image)}${inner(d.html, d.text)}</div></div>`;
    return `<div class="prose">${rich(d.html, d.text)}</div>${placed(d.image) ? `<div class="rt">${figure(d.image)}</div>` : figure(d.image)}`;
  }
  // Caleb, Dec 21, 2026: a picture whose parts name themselves. A picture step whose picture lives in the repo (images/...) may have a
  // file beside it, <name>.hotspots.json: { "parts": [{ "box": [x, y, w, h] as fractions of the picture, "label", "text" }] }.
  // Pointing at (or tabbing to) a part shows its name and a line about it; Show all names labels every part.
  async function wireHotspots(root, d){
    const u = String(d.url || ''); if (!/^images\/.+\.(png|jpe?g|webp)$/i.test(u)) return;
    let hs; try { const r = await fetch('../' + u.replace(/\.[a-z]+$/i, '.hotspots.json'), { cache: 'no-cache' }); if (!r.ok) return; hs = ((await r.json()).parts || []).filter(h => Array.isArray(h.box) && h.box.length === 4); } catch (e) { return; }
    const fig = root.querySelector('.box figure'); if (!hs.length || !fig || !fig.isConnected) return;
    const im = fig.querySelector('img'), cap = fig.querySelector('figcaption');
    const el = document.createElement('div'); el.className = 'hsfig';
    el.innerHTML = `<div class="hs-tools"><span class="note">Point at a cell to see what it is.</span><button type="button" class="btn hs-all" aria-pressed="false">Show all names</button></div>
      <div class="hs-wrap"><img src="${E(im.getAttribute('src'))}" alt="${E(im.alt)}">${hs.map((h, i) => { const [x, y, w, hh] = h.box.map(Number);
        return `<button type="button" class="hs${hs.findIndex(g => g.label === h.label) < i ? ' hs-dup' : ''}" data-i="${i}" style="left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${hh * 100}%" aria-label="${E(h.label)}"><span class="hs-name">${E(h.label)}</span></button>`; }).join('')}
      <div class="hs-card" hidden></div></div>${cap ? `<p class="hs-cap">${cap.innerHTML}</p>` : ''}`;
    fig.replaceWith(el);
    const wrap = el.querySelector('.hs-wrap'), card = wrap.querySelector('.hs-card');
    const show = b => { const h = hs[+b.dataset.i]; wrap.querySelectorAll('.hs.on').forEach(x => x.classList.remove('on')); b.classList.add('on');
      card.innerHTML = `<b>${E(h.label)}</b>${h.text ? `<p>${E(h.text)}</p>` : ''}`; card.hidden = false;
      const r = b.getBoundingClientRect(), wr = wrap.getBoundingClientRect(), right = r.right - wr.left + 268 < wr.width;
      Object.assign(card.style, { left: (right ? r.right - wr.left + 8 : Math.max(r.left - wr.left - 268, 4)) + 'px', top: Math.max(Math.min(r.top - wr.top, wr.height - 120), 4) + 'px' }); };
    const hide = () => { card.hidden = true; wrap.querySelectorAll('.hs.on').forEach(x => x.classList.remove('on')); };
    wrap.querySelectorAll('.hs').forEach(b => { b.onmouseenter = () => show(b); b.onfocus = () => show(b); b.onclick = () => show(b); b.onmouseleave = hide; b.onblur = hide; });
    const all = el.querySelector('.hs-all'); all.onclick = () => { const on = all.getAttribute('aria-pressed') !== 'true'; all.setAttribute('aria-pressed', String(on));
      all.textContent = on ? 'Hide names' : 'Show all names'; wrap.classList.toggle('hs-named', on); };
  }
  // Caleb, Dec 21, 2026: look-alikes as real cells, one pair at a time, so the step is not a wall of pictures. Written in the reading's
  // rich text as Look-alike callouts (<aside data-kind="lookalike">: a heading, two pictures, what tells them apart); with two or more
  // such callouts the page lists their headings and shows one pair beside the list as you point at (or click) a heading.
  function wirePairs(root){
    const art = root.querySelector('.box.reading'); if (!art) return;
    const asides = [...art.querySelectorAll('aside[data-kind="lookalike"]')].filter(x => x.querySelectorAll('img').length >= 2);
    if (asides.length < 2) return;
    const box = document.createElement('div'); box.className = 'pairs';
    const title = x => (x.querySelector('h2,h3,strong') || {}).textContent || 'Pair';
    box.innerHTML = `<div class="pr-list" role="tablist" aria-label="Look-alike pairs">${asides.map((x, i) => `<button type="button" role="tab" class="pr-b" data-i="${i}">${E(title(x))}</button>`).join('')}</div><div class="pr-view" role="tabpanel" aria-live="polite"></div>`;
    asides[0].before(box); asides.forEach(x => { x.hidden = true; });
    const view = box.querySelector('.pr-view');
    const pick = i => { box.querySelectorAll('.pr-b').forEach(b => { const on = +b.dataset.i === i; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      const x = asides[i], figs = [...x.querySelectorAll('figure')].slice(0, 2), tell = [...x.querySelectorAll('p')].map(q => q.outerHTML).join('');
      view.innerHTML = `<div class="pr-cells">${figs.map(f => { const im = f.querySelector('img'), cap = (f.querySelector('figcaption') || {}).textContent || im.alt || '';
        return `<figure><img src="${E(im.getAttribute('src'))}" alt="${E(im.alt || cap)}"><figcaption>${E(cap)}</figcaption></figure>`; }).join('')}</div><div class="pr-tell">${tell}</div>`; };
    box.querySelectorAll('.pr-b').forEach(b => { b.onmouseenter = () => pick(+b.dataset.i); b.onfocus = () => pick(+b.dataset.i); b.onclick = () => pick(+b.dataset.i); });
    pick(0);
  }
  const intro = M => M.intro_html && window.AtlasRich && !AtlasRich.isEmpty(M.intro_html) ? AtlasRich.render(M.intro_html) : M.intro ? Atlas.paragraphs(M.intro) : '';
  const whyHtml = c => c.why_html && window.AtlasRich && !AtlasRich.isEmpty(c.why_html) ? AtlasRich.render(c.why_html) : Atlas.paragraphs(c.why);

  function create(root, o){
    if (o.editing) o.preview = true;   // #132: the editor keeps every step, quiet links, staff notes
    const M = o.M, byId = o.byId || {}, L = o.L || [0, o.LEC, o.LEC], SUPA = !!o.SUPA, LEC = o.LEC, PKEY = o.pkey;
    const isBasics = () => !!(M && M.collection === 'basics');
    const store = () => { if (!o.persist) return store.mem || (store.mem = {}); try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
    store.slim = () => { try { return !!o.persist && localStorage.getItem('atlas-steps') === 'slim'; } catch { return false; } };
    const save = s => { if (!o.persist) { store.mem = s; return; } try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
    // a slide students may see: in files mode a slide marked "visible": false is skipped (the database already leaves it out)
    const shown = id => { const s = byId[id]; return s && (o.preview || SUPA || s.visible !== false) ? s : null; };
    const ms = M ? M.steps.filter(st => !onSlide(kindOf(st)) || shown(st.slide_id) || o.preview) : [];
    const slides = [...new Set(ms.filter(st => onSlide(kindOf(st)) && shown(st.slide_id)).map(st => shown(st.slide_id)))];
    const steps = [{ kind: 'intro' }, ...ms.map(st => kindOf(st) === 'guided' ? (shown(st.slide_id) ? { kind: 'guided', s: shown(st.slide_id), st, d: st.data || {} } : { kind: 'missing', st, was: 'guided' })
      : kindOf(st) !== 'slide' ? { kind: kindOf(st), st, d: st.data || {} }
      : shown(st.slide_id) ? { kind: 'slide', s: shown(st.slide_id), st, check: makeCheck(shown(st.slide_id)) } : { kind: 'missing', st }), ...(isBasics() ? [] : [{ kind: 'quiz' }])];
    // Caleb, Dec 21, 2026: the step is in the address (#step=N), so a reload, a link or a note lands on the same step
    let step = o.persist ? Math.max(0, (+(/(?:^#|&)step=(\d+)/.exec(location.hash) || [])[1] || 1) - 1) : 0, osd = null; const answers = {};
    if (step >= steps.length) step = 0;
    // a page link with class inview opens the full slide viewer over the walk-through instead of in a new tab
    if (!root._inview) { root._inview = true; root.addEventListener('click', e => { const a = e.target.closest('a.inview'); if (!a || !window.AtlasOverlay || o.preview) return;
      e.preventDefault(); AtlasOverlay.open(a.getAttribute('href'), { title: a.dataset.title || 'Full slide viewer' }); }); }
    // signed-in staff may retrace an outline from inside the walk-through, even on the student view (Caleb, Dec 21, 2026)
    let staff = false; if (SUPA && !o.preview && Atlas.staff) Atlas.staff().then(p => { staff = !!p; }).catch(() => {});
    function stamp(){ if (!o.persist) return;
      const h = `#step=${step + 1}`; if (location.hash !== h) history.replaceState(null, '', location.pathname + location.search + h);
      window.ClaudeNotesContext = () => ({ key: 'step=' + (step + 1), label: `Step ${step + 1}: ${String(stepName(steps[step])).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&')}` });
      dispatchEvent(new Event('atlas:context')); }
    const q = s => root.querySelector(s);
    // the name of a step in the list on the left
    const stepName = st => st.kind === 'intro' ? (isBasics() ? 'Start' : 'What this covers') : st.kind === 'quiz' ? 'Quiz' : st.kind === 'slide' ? 'Find it: ' + E(shortTitle(st.s.title))
      : st.kind === 'missing' ? (st.was === 'guided' ? 'Guided slide (no slide yet)' : 'Slide (not picked yet)') : st.kind === 'reading' ? E(st.d.title || 'Reading') : st.kind === 'image' ? E(st.d.caption || 'Picture')
      : st.kind === 'guided' ? E(st.d.title || st.s.title) : st.kind === 'review' ? E(st.d.title || 'Review') : 'Quick check';
    const shortTitle = t => String(t || '').split(/[,:(]/)[0].trim();
    // the Edit pencil for one step (database mode, staff only: staff-edit.js), opening the builder on that step
    const pencil = st => SUPA && M && M.id && !o.preview && st.st && st.st.sort ? ` data-edit="step:${E(M.id)}/${+st.st.sort}"` : '';

    if (!create.fitting) { create.fitting = true; addEventListener('resize', () => fit()); }
    function render(){
      if (osd) { osd.destroy(); osd = null; }
      stamp();
      const done = store()[PKEY] || [];
      const pct = Math.round((step + 1) / steps.length * 100);
      // Thirth, Dec 22, 2026: the same step list and the same frame for every kind of step, text or slide
      const slim = store.slim(), nav = `<nav class="steps" aria-label="Steps"><button type="button" class="st-h" id="stToggle" aria-expanded="${!slim}" title="Show or hide the step names"><span class="st-n">Step ${step + 1} of ${steps.length}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 4L6 8l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    <div class="prog" role="progressbar" aria-label="Progress" aria-valuemin="1" aria-valuemax="${steps.length}" aria-valuenow="${step + 1}" aria-valuetext="Step ${step + 1} of ${steps.length}"><i style="width:${pct}%"></i></div>
    <div class="st-list">${steps.map((st, i) => `<button type="button" class="st${i === step ? ' on' : ''}${done.includes(i) ? ' did' : ''}" data-i="${i}"${i === step ? ' aria-current="step"' : ''} title="${stepName(st).replace(/<[^>]*>/g, '').replace(/"/g, '&quot;')}"><span class="ck">${done.includes(i) ? '✓' : i + 1}</span>
    <span class="st-t">${stepName(st)}</span>${unwritten(st) ? '<span class="todo" title="To be written by faculty"></span>' : ''}</button>`).join('')}</div></nav>`;
      const st = steps[step]; let body = '';
      const title = M ? M.title : 'Module';
      if (st.kind === 'intro' && isBasics()) {
        const todo = steps.filter(unwritten).length, rest = steps.slice(1);
        body = `<div class="box"><span class="kindtag">Basics</span><h2 style="margin-top:0">${E(M.title)}</h2><div class="mr-intro">${intro(M)}</div>
      ${rest.length ? `<p><b>${rest.length} ${rest.length === 1 ? 'step' : 'steps'}:</b></p><ol class="outline">${rest.map(x => `<li>${stepName(x)}${unwritten(x) ? ' <span class="note">(to be written)</span>' : ''}</li>`).join('')}</ol>`
        : '<p class="empty">The steps of this topic are on the way.</p>'}
      ${todo && todo === rest.length ? '<p class="note">Faculty are still writing this topic. The outline above shows what it will cover.</p>' : ''}</div>`;
      } else if (st.kind === 'intro') body = `<div class="box"><h2 style="margin-top:0">${SUPA ? Atlas.esc(title) : title}</h2>
    <div class="mr-intro">${M && (M.intro || M.intro_html) ? intro(M) : `<p>Walk these slides in order. Each slide has a few structures to find and one short check. A quiz closes it out.</p>`}</div>
    ${slides.length ? `<p><b>${slides.length} ${slides.length === 1 ? 'slide' : 'slides'}:</b> ${slides.map(s => s.title).join(', ')}</p>` : '<p class="empty">No slides are in this module yet.</p>'}</div>`;
      if (st.kind === 'quiz') body = `<div class="box"><h2 style="margin-top:0">Quiz</h2><p>Every quiz item from this module's slides, with the why after each answer and a score at the end.</p>
    <a class="btn" href="${SUPA && M ? 'quiz.html?module=' + encodeURIComponent(M.id || '') : 'quiz.html?lecture=' + encodeURIComponent((M && M.lecture) || LEC)}">Start the quiz</a></div>`;
      if (st.kind === 'reading') body = `<article class="box reading"><span class="kindtag">Reading</span><h2 style="margin-top:0"${pencil(st)}>${E(st.d.title || 'Reading')}</h2>
    ${reading(st.d, st)}</article>`;
      if (st.kind === 'image') body = `<div class="box"><span class="kindtag">Picture</span>${(placed(st.d) ? `<div class="rt">${figure(st.d)}</div>` : figure(st.d, 'big')) || '<p class="empty">The picture for this step is on the way.</p>'}</div>`;
      if (st.kind === 'missing') body = '<div class="box"><span class="kindtag">Slide</span><p class="empty">Pick a slide for this step. Students never see a step whose slide is missing or hidden.</p></div>';
      if (st.kind === 'check') body = `<div class="box"><span class="kindtag">Quick check</span><div class="check"><p class="qprompt">${E(st.d.prompt)}</p><div id="checkHost"></div></div></div>`;
      if (st.kind === 'slide') {
        // Caleb, Dec 21, 2026: the slide step is the walk-through's quiz: find each structure on the real slide; free exploring is on the slide's page
        const s = st.s, c = st.check;
        body = `<div class="box"><span class="kindtag">Find it</span><h2 style="margin-top:0"${pencil(st)}>Find it on the slide: ${E(shortTitle(s.title))}</h2>
        ${s.image && s.image.file ? '<p>Each question names one structure. Find it on the slide and click it. If you miss, you will see what you clicked and what to look for, and you can try again.</p>' : ''}${focus(/^Now (explore the whole slide|look for these shapes)/.test((st.st || {}).note || '') ? { ...st, st: { ...st.st, note: null } } : st)}
        ${s.image && s.image.file ? '<div id="findq"></div>' : `<div class="ph">${s.stain || ''} image of ${s.title} (placeholder)</div>`}
        ${c && !(s.image && s.image.file) ? `<div class="check"><p class="qprompt">${E(c.prompt)}</p><div id="checkHost"></div></div>` : ''}
        <p class="note">Want to look around on your own? <a href="slide.html?slide=${s.id}">Explore the whole slide</a>.</p></div>`;
      }
      const last = step === steps.length - 1;
      const back = step ? '<button class="btn" id="prev">&larr; Back</button>' : '<span></span>';
      const next = !last ? '<button class="btn" id="nxt">Next &rarr;</button>' : isBasics() ? `<a class="btn" id="finish" href="${E(o.back || 'basics.html')}">Done</a>` : '<span></span>';
      root.innerHTML = `<div class="layout${slim ? ' slim' : ''}">${nav}<div class="mb${isGuided(st) ? ' mb-slide' : ''}"><div class="mb-body">${isGuided(st) ? guidedLayout(st) : body}</div>
    <div class="navrow">${back}<span class="gs-where">${st.kind === 'guided' ? E(shortTitle(st.s.title)) : ''}</span>${next}</div></div></div>`;
      root.querySelectorAll('.steps .st').forEach(b => b.onclick = () => go(+b.dataset.i));
      const list = q('.st-list'), on = q('.st.on'); if (list && on) list.scrollTop = on.offsetTop - list.offsetTop - list.clientHeight / 2 + on.offsetHeight / 2;
      q('#stToggle').onclick = () => { const l = q('.layout');
        if (matchMedia('(max-width: 900px)').matches) { const x = l.classList.toggle('list-open'); q('#stToggle').setAttribute('aria-expanded', String(x)); return; }
        const x = l.classList.toggle('slim'); q('#stToggle').setAttribute('aria-expanded', String(!x)); try { localStorage.setItem('atlas-steps', x ? 'slim' : 'full'); } catch {} dispatchEvent(new Event('resize')); };
      if (q('#prev')) q('#prev').onclick = () => go(step - 1);
      if (q('#nxt')) q('#nxt').onclick = () => { markDone(step); go(step + 1); };
      if (q('#finish')) q('#finish').onclick = e => { markDone(step); if (o.preview) e.preventDefault(); };
      if (st.kind === 'check') wireCheck(st.d);
      if (st.kind === 'image') wireHotspots(root, st.d);
      if (st.kind === 'reading') wirePairs(root);
      fit(); if (isGuided(st)) wireGuided(st);
      if (o.onRendered) o.onRendered(st, step, root);   // #132: the in-place editor makes this step editable
      if (st.kind === 'slide') {
        if (st.check && q('#checkHost')) wireCheck(st.check);
        if (st.s.image && st.s.image.file && window.OpenSeadragon && window.AtlasFind && q('#findq')) {
          const targets = steps.filter(x => isGuided(x) && x.s && x.s.id === st.s.id).flatMap(x => (x.d.terms || []).map(t => t.region)).filter(Boolean);
          osd = AtlasFind.mount(q('#findq'), st.s, { targets, max: 8, onDone: () => markDone(step) }).osd; }
      }
    }
    // ---- guided slide sections and the review (#116) ----
    function guidedLayout(st){
      const g = st.kind === 'guided', d = st.d, title = g ? (d.title || st.s.title) : (d.title || 'Review');
      const text = d.html && window.AtlasRich && !AtlasRich.isEmpty(d.html) ? rich(d.html) : '';
      return `<div class="box gs-box"><header class="gs-title"><span class="kindtag">${g ? 'Guided slide' : 'Review'}</span><h2${pencil(st)}>${E(title)}</h2></header>
        <div class="gs-main"><div class="gs-slot"></div><aside class="gs-col" aria-label="${g ? 'Section text' : 'Review'}">
          ${g ? `<div class="gs-text">${text || '<p class="empty">The text for this section is on the way.</p>'}</div>
          <p class="gs-hint">Point at a highlighted term to see it on the slide. Click it to zoom in, and click it again to zoom back out. The Structures button lists more to pick from.</p>` : `<div class="mr-rintro">${text}</div>`}</aside></div></div>`;
    }
    // every step fills the window below the page header, so the step list and Back / Next stay in the same place;
    // a slide step is exactly that tall, a text step grows with its text
    function fit(){
      const m = document.querySelector('.layout > .mb'); if (!m) return;
      const h = Math.max(440, innerHeight - (m.getBoundingClientRect().top + scrollY)); m.parentElement.style.setProperty('--fit', h + 'px');
    }
    function wireGuided(st){
      if (!window.GuidedSlide) return;
      const v = root._gsv || (root._gsv = GuidedSlide.viewer({ canRetrace: () => staff,
        onRetrace: (sid, rid, ex) => AtlasOverlay.open(`slide.html?slide=${encodeURIComponent(sid)}&mode=edit&backend=supabase#s=${encodeURIComponent(rid)}&e=${ex + 1}&retrace=1`,
          { title: 'Retrace the outline, then close to come back', onClose: () => location.reload() }) }));
      v.mount(q('.gs-slot'));
      // staff (and the builder preview) get a quiet note on terms students see as plain text, such as an unmarked structure
      const notes = () => { if (o.preview) GuidedSlide.staffNotes(root); else if (SUPA && Atlas.staff) Atlas.staff().then(p => { if (p) GuidedSlide.staffNotes(root); }).catch(() => {}); };
      if (st.kind === 'guided') { GuidedSlide.section(v, q('.gs-text'), st.s, st.d); notes(); return; }
      const groups = steps.filter(x => x.kind === 'guided').map(x => ({ title: x.d.title || x.s.title, slide: x.s, view: x.d.view, terms: x.d.terms, html: x.d.html }));
      const quiz = isBasics() ? [...new Set(groups.map(x => x.slide))].map(x => ({ href: 'quiz.html?slide=' + encodeURIComponent(x.id), label: 'Quiz: ' + shortTitle(x.title) }))
        : [{ href: SUPA && M && M.id ? 'quiz.html?module=' + encodeURIComponent(M.id) : 'quiz.html?lecture=' + encodeURIComponent((M && M.lecture) || LEC), label: 'Take the quiz' }];
      GuidedSlide.review(v, q('.gs-col'), groups, st.d, quiz);
      if (o.preview) root.querySelectorAll('.gs-quiz').forEach(a => a.onclick = e => e.preventDefault());
      markDone(step);
    }
    // a quick-check step: pick (or type) until right; the why opens under the right answer (quiz-parts.js, as on the quiz page)
    function wireCheck(c){
      const host = q('#checkHost'); if (!host || !window.AtlasAnswers) return;   // the in-place editor puts its own form here
      const S = answers[step] || (answers[step] = AtlasAnswers.fresh()), why = c.why || c.why_html ? whyHtml(c) : '';
      if ((c.choices || []).length) return AtlasAnswers.choices(host, { choices: c.choices, answer: c.answer, why, state: S, onChange: () => { if (S.done) markDone(step); } });
      const norm = v => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const paint = () => {
        const end = () => { S.done = true; markDone(step); paint(); };
        if (S.done) { host.innerHTML = `<div class="an-say">${S.gave ? '' : '<span class="an-good"><b>Correct.</b></span>'}</div>`; host.append(AtlasAnswers.explain(c.answer, why)); return; }
        host.innerHTML = `<form class="typed"><input autocomplete="off" aria-label="Your answer" placeholder="Type your answer"><button class="btn" type="submit">Check</button></form>
          <div class="an-say" aria-live="polite">${S.tries.length ? '<span><b>Not quite.</b> Try again.</span><button type="button" class="btn quiet sm">Show answer</button>' : ''}</div>`;
        const f = host.querySelector('form'), i = f.querySelector('input'), g = host.querySelector('.an-say button');
        f.onsubmit = e => { e.preventDefault(); if (!i.value.trim()) return; if (norm(i.value) === norm(c.answer)) return end(); S.tries.push(i.value.trim()); paint(); host.querySelector('input').focus(); };
        if (g) g.onclick = () => { S.gave = true; end(); }; };
      paint();
    }
    // what an editor added to this step (database modules only): a structure to start on and a note
    function focus(st){
      const x = st.st || {}, r = x.region_key ? (st.s.regions || []).find(g => g.id === x.region_key) : null;
      return (r ? `<p><b>Start with:</b> <a class="inview" href="slide.html?slide=${st.s.id}#s=${r.id}">${Atlas.esc(r.label || r.id)}</a></p>` : '')
        + (x.note ? `<div class="why">${Atlas.paragraphs(x.note)}</div>` : '');
    }
    function markDone(i){ const s = store(); s[PKEY] = [...new Set([...(s[PKEY] || []), i])]; save(s);
      const b = root.querySelector(`.steps .st[data-i="${i}"]`); if (b) { b.classList.add('did'); b.querySelector('.ck').textContent = '✓'; } }
    function go(i){ step = Math.max(0, Math.min(steps.length - 1, i | 0)); render(); if (o.persist && scrollY > 0) scrollTo(0, 0); if (o.onStep) o.onStep(step, steps.length); }
    render();
    return { steps, slides, go, get step(){ return step; }, isBasics };
  }
  return { create, makeCheck };
})();
