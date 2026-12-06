// Student search (#68). site-nav.js loads this on every student page, in both looks, so the top bar's search box
// (drawn by nav.js) works everywhere with no per-page edits. search.html uses the same index for its full results.
// The index is built on first focus, through Atlas (atlas-data.js), so it follows the backend and never sees more than
// a student would: slides from each live system's slide list, their structures, write-up summary and pathology, the
// visible lecture and Basics modules, and the lecture list. Quiz items and AI drafts are never read. See docs/search.md.
(function () {
  if (window.AtlasSearch) return;
  const VERSION = 2;
  const TYPES = [['structure', 'Structures'], ['slide', 'Slides'], ['disease', 'Diseases'], ['module', 'Modules'], ['lecture', 'Lectures']];
  const ORDER = Object.fromEntries(TYPES.map(([t], i) => [t, i]));

  // case and accent insensitive text: 'Döhle' and 'dohle' are the same word
  const fold = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const words = s => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s\S*$/, '') + '...' : s; };

  // ---- loading the data layer when a page did not (sitemap.html, home-atlas.html) ----
  const addScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.append(s); });
  let atlasP = null;
  const atlas = () => atlasP || (atlasP = window.Atlas ? Promise.resolve(window.Atlas)
    : (window.ATLAS_CONFIG ? Promise.resolve() : addScript('atlas-config.js')).then(() => window.Atlas || addScript('atlas-data.js')).then(() => window.Atlas));

  // ---- building the index: plain entries { t, name, ctx, href, aux, body } ----
  // name is the title hit; aux is weaker (part of, stain, lecture number); body is weakest (identify, summary, key features)
  async function build(A) {
    const out = [], shown = x => x && x.visible !== false;
    let hiddenSlides = new Set();
    // database mode, signed-in staff: row level security lets them read hidden slides; search still leaves them out
    if (A.backend === 'supabase' && A.client) {
      const me = await A.staff().catch(() => null);
      if (me) try { const c = await A.client(); const r = await c.from('atlas_slides').select('id, visible');
        if (!r.error) hiddenSlides = new Set((r.data || []).filter(s => s.visible === false).map(s => s.id)); } catch (e) { /* keep going */ }
    }
    const systems = (await A.listSystems().catch(() => [])).filter(s => shown(s) && s.live !== false);
    for (const sys of systems) {
      const [index, lectures, modules] = await Promise.all([A.listSlides(sys.id).catch(() => []), A.listLectures(sys.id).catch(() => []),
        A.listModules(sys.id).catch(() => [])]);
      const slides = (await Promise.all(index.filter(s => shown(s) && !hiddenSlides.has(s.id))
        .map(s => A.getSlide(s.id, sys.id).catch(() => null)))).filter(d => shown(d) && !hiddenSlides.has(d.id));
      for (const d of slides) {
        const at = 'slide.html?slide=' + encodeURIComponent(d.id);
        out.push({ t: 'slide', name: d.title, ctx: [d.stain, (d.lectures || []).length ? 'Lectures ' + d.lectures.join(', ') : ''].filter(Boolean).join(', '),
          href: at, aux: d.stain || '',
          body: [d.summary, ...(d.stains || []).filter(shown).map(x => [x.title, x.key_features].join(' '))].join(' ') });   // other stains: weak
        for (const r of d.regions || []) {
          if (!shown(r) || !r.label) continue;
          out.push({ t: 'structure', name: r.label, ctx: d.title, href: at + '#s=' + encodeURIComponent(r.id),
            aux: [r.part_of, (r.lookalikes || []).join(' ')].join(' '), body: [r.identify, r.function].join(' ') });
        }
        for (const p of d.pathology || []) {
          if (!shown(p) || !p.title) continue;
          out.push({ t: 'disease', name: p.title, ctx: 'On ' + d.title, href: at + '#pathology', aux: '', body: p.key_features || '' });
        }
      }
      const SUPA = A.backend === 'supabase';
      for (const m of modules.filter(shown)) {
        const href = SUPA ? `module.html?system=${encodeURIComponent(sys.id)}&module=${encodeURIComponent(m.id)}`
          : `module.html?system=${encodeURIComponent(sys.id)}&lecture=${encodeURIComponent(m.lecture)}`;
        out.push({ t: 'module', name: m.title, ctx: [m.lecture ? 'After lecture ' + m.lecture : 'Module', sys.title].join(', '), href,
          aux: m.lecture || '', body: m.intro || '' });
      }
      for (const l of lectures) {
        out.push({ t: 'lecture', name: l.title, ctx: [sys.title, l.week ? 'week ' + l.week : '', 'lecture ' + l.number].filter(Boolean).join(', '),
          href: `system.html?system=${encodeURIComponent(sys.id)}#lec-${encodeURIComponent(l.number)}`, aux: 'lecture ' + l.number, body: '' });
      }
    }
    const basics = await A.listBasics().catch(() => []);
    for (const m of basics.filter(shown)) {
      out.push({ t: 'module', name: m.title, ctx: 'Basics', href: 'module.html?basics=' + encodeURIComponent(m.slug), aux: 'basics', body: m.intro || '' });
    }
    return out;
  }

  // cached per browser tab, keyed by backend, signed-in or not, and VERSION (bump it when the entry shape changes)
  const signedIn = () => { try { return Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k)); } catch (e) { return false; } };
  let indexP = null;
  function load() {
    if (indexP) return indexP;
    indexP = atlas().then(async A => {
      const key = `atlas-search:v${VERSION}:${A.backend}:${signedIn() ? 'staff' : 'anon'}`;
      let raw = null;
      try { raw = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (e) { raw = null; }
      if (!Array.isArray(raw)) { raw = await build(A); try { sessionStorage.setItem(key, JSON.stringify(raw)); } catch (e) { /* full or blocked */ } }
      return raw.map(prep);
    });
    indexP.catch(() => { indexP = null; });
    return indexP;
  }
  // folded words per field, worked out once per page
  const prep = e => ({ ...e, f: [[fold(e.name), words(e.name), 1], [fold(e.aux), words(e.aux), 0.5], [fold(e.body), words(e.body), 0.25]], full: fold(e.name).trim() });

  // ---- matching: every query word must hit the entry; exact word > word start > inside a word > one typo ----
  // (typos only for words of 5+ letters). Title hits count fully, aux half, body a quarter. A whole-title match wins.
  function near(a, b) {   // at most one insert, delete or change
    if (a === b) return true;
    const la = a.length, lb = b.length; if (Math.abs(la - lb) > 1) return false;
    let i = 0; while (i < la && i < lb && a[i] === b[i]) i++;
    if (la === lb) return a.slice(i + 1) === b.slice(i + 1);
    return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  }
  function score(e, qw, qfull) {
    let total = 0;
    for (const w of qw) {
      let best = 0;
      for (const [txt, ws, k] of e.f) {
        if (!txt) continue;
        let s = 0;
        if (ws.includes(w)) s = 100;
        else if (ws.some(x => x.startsWith(w))) s = 70;
        else if (txt.includes(w)) s = 40;
        else if (w.length >= 5 && ws.some(x => near(w, x) || (x.length > w.length && near(w, x.slice(0, w.length))))) s = 20;
        if (s * k > best) best = s * k;
      }
      if (!best) return 0;
      total += best;
    }
    if (e.full === qfull) total += 300;
    else if (e.full.startsWith(qfull)) total += 120;
    else if (e.full.includes(qfull)) total += 40;
    return total;
  }
  // every match, best first (ties: type order, then shorter name, then A to Z)
  function search(index, q) {
    const qw = [...new Set(words(q))], qfull = qw.join(' ');
    if (!qw.length) return [];
    return index.map(e => ({ e, s: score(e, qw, qfull) })).filter(x => x.s > 0)
      .sort((a, b) => b.s - a.s || ORDER[a.e.t] - ORDER[b.e.t] || a.e.name.length - b.e.name.length || a.e.name.localeCompare(b.e.name))
      .map(x => x.e);
  }
  // the dropdown's few: best first, at most 4 of one type while others are waiting, then grouped in type order
  function top(results, n) {
    n = n || 8;
    const pick = [], per = {};
    for (const e of results) { if (pick.length >= n) break; if ((per[e.t] || 0) < 4) { pick.push(e); per[e.t] = (per[e.t] || 0) + 1; } }
    for (const e of results) { if (pick.length >= n) break; if (!pick.includes(e)) pick.push(e); }
    return pick.sort((a, b) => ORDER[a.t] - ORDER[b.t] || results.indexOf(a) - results.indexOf(b));
  }
  // text with the query words in bold (accent-blind: 'dohle' bolds 'Döhle'), escaped
  function hl(text, q) {
    text = String(text || ''); const qw = words(q); if (!qw.length) return esc(text);
    let f = ''; const map = [];
    for (let i = 0; i < text.length; i++) { const c = fold(text[i]); for (let k = 0; k < c.length; k++) map.push(i); f += c; }
    const on = new Array(text.length).fill(false);
    for (const w of qw) { let at = f.indexOf(w); while (at >= 0) { for (let k = at; k < at + w.length; k++) on[map[k]] = true; at = f.indexOf(w, at + w.length); } }
    let out = '', open = false;
    for (let i = 0; i < text.length; i++) {
      if (on[i] && !open) { out += '<strong>'; open = true; } else if (!on[i] && open) { out += '</strong>'; open = false; }
      out += esc(text[i]);
    }
    return out + (open ? '</strong>' : '');
  }

  // ---- the dropdown under the top bar's search box ----
  const LIST = 'atlas-search-list';
  const seeAll = q => 'search.html?q=' + encodeURIComponent(q);
  let inp = null, pop = null, opts = [], active = -1, seq = 0;
  // the top bar's box, plus any page box marked data-atlas-search (search.html); the open dropdown follows the focused one
  const BOXES = '.topbar .search, [data-atlas-search]';
  const visible = el => !!el && el.offsetParent !== null;
  function attach(el) {
    if (!el || el.dataset.atlasWired) return;
    if (!inp) inp = el; el.dataset.atlasWired = '1';
    el.setAttribute('role', 'combobox'); el.setAttribute('aria-autocomplete', 'list'); el.setAttribute('aria-expanded', 'false');
    el.setAttribute('aria-controls', LIST); el.setAttribute('autocomplete', 'off'); el.setAttribute('aria-keyshortcuts', '/');
    if (window.ATLAS_THEME === 'wire' && el.placeholder === 'Search') el.placeholder = 'Search (press /)';
    el.addEventListener('input', () => { inp = el; render(); });
    el.addEventListener('keydown', e => { inp = el; onKey(e); });
    el.addEventListener('focus', () => { if (inp !== el) close(); inp = el; load(); if (el.value.trim()) render(); });
    el.addEventListener('blur', () => setTimeout(() => { if (inp === el && document.activeElement !== el) close(); }, 120));
  }
  function ensurePop() {
    if (pop) return pop;
    pop = document.createElement('div'); pop.id = LIST; pop.className = 'atlas-search-pop'; pop.setAttribute('role', 'listbox');
    pop.setAttribute('aria-label', 'Search results'); pop.hidden = true;
    pop.addEventListener('mousedown', e => e.preventDefault());   // keep focus in the box while clicking a result
    pop.addEventListener('mousemove', e => { const o = e.target.closest('[role=option]'); if (o) setActive(opts.indexOf(o), true); });
    document.body.append(pop); return pop;
  }
  function place() {
    if (!pop || pop.hidden || !inp) return;
    const r = inp.getBoundingClientRect(), w = Math.min(Math.max(r.width, 400), innerWidth - 16);
    pop.style.width = w + 'px'; pop.style.top = (r.bottom + 6) + 'px';
    pop.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
  }
  function close() {
    if (!pop || pop.hidden) return;
    pop.hidden = true; opts = []; active = -1;
    if (inp) { inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); }
  }
  function show(html) {
    ensurePop().innerHTML = html; pop.hidden = false; inp.setAttribute('aria-expanded', 'true');
    opts = [...pop.querySelectorAll('[role=option]')]; setActive(-1); place();
  }
  function setActive(i, fromMouse) {
    active = i; opts.forEach((o, k) => { o.classList.toggle('on', k === i); o.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
    if (i >= 0) { inp.setAttribute('aria-activedescendant', opts[i].id); if (!fromMouse) opts[i].scrollIntoView({ block: 'nearest' }); }
    else inp.removeAttribute('aria-activedescendant');
  }
  function row(e, q, i) {
    return `<a role="option" id="${LIST}-${i}" class="as-opt" href="${esc(e.href)}" tabindex="-1" aria-selected="false" data-type="${e.t}">`
      + `<span class="as-name">${hl(e.name, q)}</span>${e.ctx ? `<span class="as-ctx">${esc(clip(e.ctx, 60))}</span>` : ''}</a>`;
  }
  function render() {
    if (!inp) return;
    const q = inp.value.trim(), me = ++seq;
    if (!q) return close();
    if (!pop || pop.hidden) show('<div class="as-empty" role="presentation">Searching...</div>');
    load().then(idx => {
      if (me !== seq) return;
      const all = search(idx, q), few = top(all, 8);
      if (!few.length) return show(`<div class="as-empty" role="presentation"><b>Nothing matches "${esc(q)}"</b>`
        + '<span>Try fewer words, or the name of a structure, a slide, a disease or a lecture.</span></div>');
      let html = '', n = 0;
      for (const [t, label] of TYPES) {
        const g = few.filter(e => e.t === t); if (!g.length) continue;
        html += `<div role="group" aria-labelledby="${LIST}-h-${t}"><div class="as-head" id="${LIST}-h-${t}" role="presentation">${label}</div>${g.map(e => row(e, q, n++)).join('')}</div>`;
      }
      html += `<a role="option" id="${LIST}-all" class="as-opt as-all" href="${esc(seeAll(q))}" tabindex="-1" aria-selected="false"><span>See all ${all.length} ${all.length === 1 ? 'result' : 'results'} for "<b>${esc(q)}</b>"</span></a>`;
      show(html);
    }).catch(() => { if (me === seq) show('<div class="as-empty" role="presentation"><b>Search could not load.</b><span>Check the connection and try again.</span></div>'); });
  }
  function onKey(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!pop || pop.hidden) return render();
      if (!opts.length) return;
      setActive(e.key === 'ArrowDown' ? Math.min(active + 1, opts.length - 1) : Math.max(active - 1, -1));
    } else if (e.key === 'Enter') {
      const q = inp.value.trim(); if (!q) return;
      e.preventDefault();
      location.href = active >= 0 && opts[active] ? opts[active].getAttribute('href') : seeAll(q);
    } else if (e.key === 'Escape') {
      if (pop && !pop.hidden) { e.preventDefault(); e.stopPropagation(); close(); } else if (inp.value) inp.value = '';
    }
  }
  const editable = t => t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName));
  document.addEventListener('keydown', e => {   // '/' anywhere (not while typing) jumps to search
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || editable(e.target)) return;
    const all = [...document.querySelectorAll(BOXES)], el = all.find(x => x.matches('[data-atlas-search]') && visible(x)) || all.find(visible);
    e.preventDefault();
    if (!el) { location.href = 'search.html'; return; }   // no box showing: the results page has its own
    attach(el); el.focus(); el.select();
  });
  document.addEventListener('focusin', e => { if (e.target.matches && e.target.matches(BOXES)) attach(e.target); });
  addEventListener('resize', place); addEventListener('scroll', place, true);
  const css = () => { if (document.querySelector('link[href="atlas-search.css"]')) return;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'atlas-search.css'; document.head.append(l); };
  css();
  const ready = () => document.querySelectorAll(BOXES).forEach(attach);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(ready)); else ready();

  window.AtlasSearch = { load, search, top, hl, esc, clip, fold, TYPES };
})();
