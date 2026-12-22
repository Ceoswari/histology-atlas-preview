// The start pages (Slides, Quizzes, Basics and Modules, one system) read the same lists and draw them the same way
// (Thirth, Dec 22, 2026). Needs atlas-data.js, quiz-parts.js, marks.js.
//   AtlasCatalog.load()              { systems: [{ id, title, intro, slides: [slide documents], modules }], basics }: published systems that have slides
//   AtlasCatalog.slides(id)          one system's slide documents
//   AtlasCatalog.item.slide(s) .quiz(s) .basic(m) .module(m, system)   one entry for AtlasPicker.cards, .rows and .table
//   AtlasCatalog.browse(el, opts)    the bar on top of a list (system, arrangement, find, gallery or list); see below
window.AtlasCatalog = (() => {
  const SUPA = Atlas.backend === 'supabase', E = Atlas.esc;
  const ed = (kind, ref, vis) => SUPA ? ` data-edit="${kind}:${E(ref)}"${vis === false ? ' data-hidden="1"' : ''}` : '';
  const nameOf = t => String(t || '').split(/[,:(]/)[0].trim(), many = (n, one, more) => `${n} ${n === 1 ? one : more || one + 's'}`;
  const store = k => { try { return JSON.parse(localStorage.getItem(k) || '{}'); } catch { return {}; } };
  const doneSteps = m => store('histo-modules')['b:' + m.slug] || [];
  const finished = m => !!m && doneSteps(m).length >= m.steps.length + 1;   // the start page of a walk-through is a step too
  const isWalk = m => /-basics$/.test(m.slug || '') && m.slug !== 'rbc-shapes-basics', isNew = m => /^new-/.test(m.slug || '');
  const has = (m, s) => (m.steps || []).some(st => st.slide_id === s.id);
  let B = []; const walkFor = s => B.find(m => isWalk(m) && has(m, s));
  const basics = () => Atlas.listBasics().catch(() => []).then(b => (B = b));
  // a slide that fails to load is asked for twice more before it is left out
  const again = (f, n = 2) => f().catch(e => { if (!n) throw e; return new Promise(ok => setTimeout(ok, 900)).then(() => again(f, n - 1)); });
  const slides = id => Atlas.listSlides(id).then(l => Promise.all(l.map(s => again(() => Atlas.getSlide(s.id, id)).catch(() => null)))).then(l => l.filter(s => s && s.status !== 'stub'));
  const modules = id => Atlas.listModules(id).catch(() => []).then(l => l.filter(m => !SUPA || m.steps.length));
  const load = (o = {}) => Promise.all([Atlas.listSystems(), basics()]).then(async ([all]) => {
    const live = all.filter(s => s.live && s.visible !== false);
    return { basics: B, systems: (await Promise.all(live.map(async s => { const [S, M] = await Promise.all([o.slides === false ? [] : slides(s.id), o.modules ? modules(s.id) : []]); return { ...s, slides: S, modules: M }; }))) }; });

  // pictures: a walk-through's cover, else the whole slide small (level 9 of its tiles is one picture at most 512 px across)
  const small = s => s.image && /\.dzi$/.test(s.image.file || '') ? `../images/${encodeURI(s.image.file.replace(/\.dzi$/, ''))}_files/9/0_0.webp` : '';
  const cover = m => `../images/modules/${encodeURIComponent(m.slug)}/cover.jpg`;
  const pic = s => { const m = walkFor(s); return m ? { img: cover(m), alt: small(s) } : { img: small(s) }; };
  const firstPic = m => { for (const st of m.steps) { const d = st.data || {}, u = d.url || (d.image && d.image.url) || (/<img[^>]+src="([^"]+)"/i.exec(d.html || '') || [])[1];
    if (u && /^(https:\/\/|images\/)/.test(u)) return u.startsWith('images/') ? '../' + u : u; } return ''; };
  const written = st => { const d = st.data || {}, h = String(d.html || ''); return st.kind !== 'reading' || String(d.text || '').trim() || h.replace(/<[^>]*>/g, '').trim() || /<img\b/i.test(h); };
  const quizHref = s => `quiz.html?slide=${encodeURIComponent(s.id)}`, walkHref = m => `module.html?basics=${encodeURIComponent(m.slug)}`;
  const item = {
    slide: s => { const w = walkFor(s), n = (s.regions || []).length, p = (s.pathology || []).length;
      return { href: `slide.html?slide=${encodeURIComponent(s.id)}`, title: nameOf(s.title), sub: [many(n, 'structure'), p ? many(p, 'disease') + ' to compare' : ''].filter(Boolean).join(' · '), ...pic(s), edit: ed('slide', s.id),
        cells: [s.stain || '', many(n, 'structure'), p ? many(p, 'disease') : ''], links: [w && [walkHref(w), 'Walk-through'], AtlasMarks.questions(s) && [quizHref(s), 'Quiz']].filter(Boolean),
        find: [s.title, s.stain, ...(s.regions || []).map(r => r.label)].join(' ').toLowerCase() }; },
    quiz: s => { const n = AtlasMarks.questions(s), was = store('histo-quiz')[nameOf(s.title)];
      return { n, href: quizHref(s), title: nameOf(s.title), sub: many(n, 'question') + (was ? ` · last time ${was.right} of ${was.total}` : ''), ...pic(s),
        cells: [many(n, 'question'), was ? `Last time ${was.right} of ${was.total}` : 'Not tried yet'], links: [[`slide.html?slide=${encodeURIComponent(s.id)}`, 'Open slide']], find: [s.title, s.stain].join(' ').toLowerCase() }; },
    basic: m => { const todo = m.steps.filter(st => !written(st)).length;
      return { href: walkHref(m), title: m.title, sub: [many(m.steps.length, 'step'), todo && todo === m.steps.length ? 'to be written' : todo ? `${todo} still to be written` : '', finished(m) ? 'done' : doneSteps(m).length ? 'started' : ''].filter(Boolean).join(' · '),
        text: m.intro || '', img: cover(m), alt: firstPic(m), edit: ` id="${E(m.slug)}"` + ed('basics', m.id, m.visible) }; },
    module: (m, sys) => ({ href: SUPA ? `module.html?system=${encodeURIComponent(sys)}&module=${encodeURIComponent(m.id)}` : `module.html?lecture=${encodeURIComponent(m.lecture)}`, title: m.title, sub: many(m.steps.length, 'step'),
      text: m.intro ? String(m.intro).split(/\n/)[0].slice(0, 160) : '', edit: ed('module', m.id, m.visible) }) };

  // ---- the bar: which system, how it is arranged, find, gallery or list ----
  // opts: { systems, cols, items(system) -> entries, top(system) -> html above that system's entries, find: placeholder, none }
  // the system and the arrangement are in the address, so a link keeps them; gallery or list is remembered in this browser
  const VIEW = 'atlas-view', ICON = { gallery: '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/>',
    list: '<rect x="2" y="3" width="12" height="2" rx="1"/><rect x="2" y="7" width="12" height="2" rx="1"/><rect x="2" y="11" width="12" height="2" rx="1"/>' };
  function browse(el, o){
    const Q = new URLSearchParams(location.search), S = { sys: o.systems.some(s => s.id === Q.get('block')) ? Q.get('block') : '', flat: Q.get('arrange') === 'together', find: '', view: 'gallery' };
    try { S.view = localStorage.getItem(VIEW) === 'list' ? 'list' : 'gallery'; } catch (e) { /* storage blocked: gallery */ }
    const seg = (k, label, opts) => `<span class="br-seg" role="group" aria-label="${E(label)}">${opts.map(([v, t, ic]) => `<button type="button" data-k="${k}" data-v="${E(v)}">${ic ? `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">${ic}</svg>` : ''}${E(t)}</button>`).join('')}</span>`;
    el.innerHTML = `<div class="br">${seg('sys', 'System', [['', 'All systems'], ...o.systems.map(s => [s.id, s.title])])}
      ${seg('flat', 'Arrange', [['', 'By system'], ['1', 'All together']])}
      <input type="search" class="br-find" placeholder="${E(o.find)}" aria-label="${E(o.find)}">${seg('view', 'View', [['gallery', 'Gallery', ICON.gallery], ['list', 'List', ICON.list]])}</div><div class="br-out" aria-live="polite"></div>`;
    const out = el.querySelector('.br-out'), E_ = new Map(o.systems.map(s => [s.id, o.items(s)]));
    const draw = () => {
      el.querySelectorAll('.br-seg button').forEach(b => { const v = b.dataset.v; b.setAttribute('aria-pressed', String(b.dataset.k === 'flat' ? S.flat === !!v : S[b.dataset.k] === v)); });
      el.querySelector('[aria-label="Arrange"]').hidden = !!S.sys;   // one system is already on its own
      const words = S.find.toLowerCase().split(/\s+/).filter(Boolean), pass = x => words.every(w => x.find.includes(w));
      const list = L => S.view === 'list' ? AtlasPicker.table(L, o.cols) : AtlasPicker.cards(L);
      const groups = o.systems.filter(s => !S.sys || s.id === S.sys).map(s => [s, E_.get(s.id).filter(pass)]).filter(([, L]) => L.length);
      const n = groups.reduce((t, [, L]) => t + L.length, 0);
      out.innerHTML = !n ? `<p class="note br-none">${words.length ? `Nothing matches "${E(S.find)}".` : o.none}</p>`
        : S.flat && !S.sys ? `<section class="br-sec">${list(groups.flatMap(([, L]) => L).sort((a, b) => a.title.localeCompare(b.title)))}</section>`
        : groups.map(([s, L]) => `<section class="br-sec" id="${E(s.id)}"><header><h2>${E(s.title)}</h2><a href="system.html?system=${encodeURIComponent(s.id)}">Open ${E(s.title)} &rarr;</a></header>${o.top && !words.length ? o.top(s) : ''}${list(L)}</section>`).join('');
    };
    const keep = () => { const q = new URLSearchParams(location.search); S.sys ? q.set('block', S.sys) : q.delete('block'); S.flat ? q.set('arrange', 'together') : q.delete('arrange');
      history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '')); try { localStorage.setItem(VIEW, S.view); } catch (e) { /* not remembered */ } };
    el.querySelector('.br').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (!b) return; S[b.dataset.k] = b.dataset.k === 'flat' ? !!b.dataset.v : b.dataset.v; keep(); draw(); });
    el.querySelector('.br-find').oninput = e => { S.find = e.target.value.trim(); draw(); };
    draw();
  }
  const score = s => store('histo-quiz')[nameOf(s.title)] || null;
  return { score, load, slides, modules, basics, item, browse, ed, nameOf, many, pic, walkFor, finished, doneSteps, isWalk, isNew, has };
})();
