// Edit pencils and "hidden from students" labels on the student pages, for signed-in staff only (#82).
// Never loaded for students: atlas-data.js adds this file only in database mode, only when the browser holds a saved
// sign-in, and only after Atlas.staff() found an atlas_profiles row (any role; reviewers land on read-only editors).
// Pages mark what can be edited with data-edit="<kind>:<ref>" (several, space separated) and hidden rows with
// data-hidden="1", in database mode only. This file turns those into links to the exact admin editor and keeps doing so
// as pages re-render. The kind-to-editor map is the page mapping in docs/backend.md.
window.AtlasEdit = (() => {
  const A = '../admin/', e = encodeURIComponent;
  // kind: [url from ref, words on the button (null: icon only), what it opens]
  const MAP = {
    slide: [r => `${A}slide.html?id=${e(r)}`, 'Edit slide', 'this slide in the faculty workspace'],
    zoom: [r => `slide.html?slide=${e(r)}&mode=edit&backend=supabase`, 'Zoom editor', 'this slide in the zoom editor'],
    structure: [r => { const [s, g] = r.split('/'); return `${A}slide.html?id=${e(s)}&tab=structures&region=${e(g)}`; }, null, 'this structure on the slide page'],
    module: [r => `${A}modules.html?id=${e(r)}`, 'Edit module', 'this module in the module builder'],
    basics: [r => `${A}modules.html?id=${e(r)}`, null, 'this Basics topic in the module builder'],
    basicslist: [() => `${A}modules.html?collection=basics`, 'Edit Basics', 'the Basics modules'],
    quiz: [r => `${A}quizzes.html?slide=${e(r)}`, 'Edit quiz', 'the quiz for this slide'],
    system: [r => `${A}home-page.html?system=${e(r)}`, 'Edit system', 'this system on the Home page editor'],
    systems: [() => `${A}home-page.html`, 'Edit home', 'the systems on the home page'],
    lectures: [r => `${A}lectures.html?system=${e(r)}`, 'Edit lectures', 'the lecture list'],
    modules: [r => `${A}modules.html?system=${e(r)}`, 'Edit modules', 'the modules of this system'],
    slides: [r => `${A}slides.html?system=${e(r)}`, 'Edit slides', 'the slides of this system'],
    spot: [r => `${A}body-map.html?spot=${e(r)}`, null, 'this spot in the body map editor'],
    bodymap: [() => `${A}body-map.html`, 'Edit body map', 'the body map spots'],
  };
  const PEN = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2 3 21l4.8-.8z"/><path d="m15 5 4 4"/></svg>';
  let profile = null, off = false;
  try { off = sessionStorage.getItem('atlas-pencils') === 'off'; } catch (x) { /* storage blocked */ }
  // !important on the box: page rules such as ".mods a" or ".finds a" must not restyle the pencil
  const css = `.atlas-pencil{display:inline-flex !important;align-items:center;gap:5px;height:26px !important;padding:0 9px !important;margin:0 0 0 8px !important;
      border-radius:13px !important;background:#fff !important;color:#31488C !important;border:1.5px solid #A9B9EE !important;
      font:600 12.5px/1 system-ui,-apple-system,sans-serif !important;text-decoration:none !important;text-transform:none !important;letter-spacing:0 !important;
      vertical-align:middle;white-space:nowrap;box-shadow:0 1px 2px rgba(31,29,26,.12) !important;position:relative;z-index:5;width:auto !important;min-height:0 !important}
    .atlas-pencil:hover,.atlas-pencil:focus-visible{background:#31488C !important;color:#fff !important;border-color:#31488C !important}
    .atlas-pencil.icon{width:26px !important;padding:0 !important;justify-content:center}
    .atlas-editwrap{position:relative;display:grid}.atlas-corner{position:relative}
    .atlas-editwrap>.atlas-pencil,.atlas-corner>.atlas-pencil{position:absolute !important;top:8px;right:8px;margin:0 !important}
    .atlas-hidden-tag{display:inline-flex;align-items:center;height:20px;padding:0 8px;margin:0 6px;border-radius:10px;background:#FBF4EC;
      color:#923A20;border:1px dashed #A8462A;font:600 11.5px/1 system-ui,-apple-system,sans-serif;vertical-align:middle;white-space:nowrap}
    .atlas-staffbar{position:fixed;left:14px;bottom:14px;z-index:9999;display:flex;gap:8px;align-items:center;padding:7px 8px 7px 12px;border-radius:18px;
      background:#1F2B33;color:#E8EEF0;font:500 12.5px/1.2 system-ui,-apple-system,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.25)}
    .atlas-staffbar button{font:inherit;font-weight:600;background:#fff;color:#1F2B33;border:none;border-radius:12px;padding:4px 10px;cursor:pointer}
    html.atlas-pencils-off .atlas-pencil{display:none !important}`;
  const pencil = (kind, ref, corner) => {
    const m = MAP[kind]; if (!m) return null;
    const a = document.createElement('a'), ro = profile.role === 'reviewer';
    a.className = 'atlas-pencil' + (m[1] && !corner ? '' : ' icon'); a.href = m[0](ref); a.dataset.pencil = kind + ':' + ref;
    a.title = (ro ? 'Open ' : 'Edit ') + m[2] + (ro ? ' (read only for reviewers)' : '');
    a.setAttribute('aria-label', a.title);
    a.innerHTML = PEN + (m[1] && !corner ? `<span>${ro ? m[1].replace(/^Edit\b/, 'Open') : m[1]}</span>` : '');
    a.addEventListener('click', ev => ev.stopPropagation());
    return a;
  };
  const tag = () => { const s = document.createElement('span'); s.className = 'atlas-hidden-tag'; s.textContent = 'Hidden from students'; return s; };
  // cards (links, and .sys/.card/.tcard boxes) get an icon-only pencil in their top right corner; anything else gets it inline
  const isCard = el => el.tagName === 'A' || el.matches('.sys, .card, .tcard');
  // where a mark goes: inside the element, or for a link in a wrapper beside it (never a link in a link)
  function place(el, node){
    if (el.tagName !== 'A' && isCard(el)) { el.classList.add('atlas-corner'); el.append(node); return; }
    if (el.tagName === 'A') {
      let w = el.parentElement;
      if (!w.classList.contains('atlas-editwrap')) { const gc = getComputedStyle(el).gridColumn;   // a card that spans columns keeps spanning
        w = document.createElement('div'); w.className = 'atlas-editwrap'; if (gc && gc !== 'auto') w.style.gridColumn = gc; el.replaceWith(w); w.append(el); }
      w.append(node);
    } else el.append(node);
  }
  const slideVis = {};
  async function hiddenSlide(el, id){
    if (!(id in slideVis)) {
      slideVis[id] = null;
      try { const c = await Atlas.client(); const r = await c.from('atlas_slides').select('id, visible').eq('id', id).maybeSingle();
        slideVis[id] = r.data ? r.data.visible : null; } catch (x) { /* label stays off */ }
    }
    if (slideVis[id] === false && !el.querySelector(':scope > .atlas-hidden-tag')) el.append(tag());
  }
  function scan(){
    document.querySelectorAll('[data-edit]:not([data-edit-done])').forEach(el => {
      el.setAttribute('data-edit-done', '1');
      el.dataset.edit.split(/\s+/).filter(Boolean).forEach(x => {
        const i = x.indexOf(':'), kind = i < 0 ? x : x.slice(0, i), ref = i < 0 ? '' : x.slice(i + 1);
        const p = pencil(kind, ref, isCard(el)); if (p) place(el, p);
        if (kind === 'slide') hiddenSlide(el, ref);
      });
    });
    document.querySelectorAll('[data-hidden="1"]:not([data-hidden-done])').forEach(el => {
      el.setAttribute('data-hidden-done', '1');
      const t = tag(); (el.querySelector('b, h2, h3') || el).append(t);
    });
  }
  function bar(){
    const b = document.createElement('div'); b.className = 'atlas-staffbar'; b.setAttribute('role', 'status');
    const who = profile.username || Atlas.shownName(profile.email);
    b.innerHTML = `<span>Faculty view (${Atlas.esc(who)}): hidden items show here, labeled.</span><button type="button" aria-pressed="${!off}">${off ? 'Show' : 'Hide'} edit buttons</button>`;
    b.querySelector('button').onclick = ev => { off = !off; document.documentElement.classList.toggle('atlas-pencils-off', off);
      ev.target.textContent = (off ? 'Show' : 'Hide') + ' edit buttons'; ev.target.setAttribute('aria-pressed', String(!off));
      try { sessionStorage.setItem('atlas-pencils', off ? 'off' : 'on'); } catch (x) { /* fine */ } };
    document.body.append(b);
  }
  async function start(){
    profile = await Atlas.staff(); if (!profile) return;
    const st = document.createElement('style'); st.textContent = css; document.head.append(st);
    document.documentElement.classList.add('atlas-staff'); document.documentElement.classList.toggle('atlas-pencils-off', off);
    let queued = false;
    new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; scan(); }); })
      .observe(document.body, { childList: true, subtree: true });
    scan(); bar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  return { MAP, scan };
})();
