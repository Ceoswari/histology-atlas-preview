// Student look switch and top bar (#82 redesign). Load in <head>, after shell.css: <script src="site-nav.js"></script>.
// The atlas look (wireframe/atlas-ui.css + atlas-student.css, the same tokens as the admin) is the default.
// ?theme=wire brings back the grayscale wireframe exactly as it was; ?theme=atlas (or ?theme=ui) returns to the atlas look.
// The choice is remembered in this browser under atlas-theme. nav.js (shared) still draws the top bar; in the atlas look
// this file swaps its contents for the student bar once the page has parsed. Exposes window.ATLAS_THEME ('ui' or 'wire').
(function () {
  const KEY = 'atlas-theme';
  let t = null;
  try {
    const q = new URLSearchParams(location.search).get('theme');
    if (q === 'wire') localStorage.setItem(KEY, 'wire');
    else if (q === 'atlas' || q === 'ui') localStorage.setItem(KEY, 'ui');
    t = localStorage.getItem(KEY);
  } catch (e) { /* storage blocked: default look */ }
  const theme = window.ATLAS_THEME = t === 'wire' ? 'wire' : 'ui';
  // ?embed=1: the page sits inside the walk-through's in-page viewer (viewer-overlay.js), so it has no top bar of its own
  if (/[?&]embed=1(&|$)/.test(location.search)) { window.ATLAS_EMBED = true; document.documentElement.classList.add('embed');
    const s = document.createElement('style'); s.textContent = 'html.embed .topbar{display:none!important}'; document.head.append(s); }
  // search (#68) in both looks: atlas-search.js wires the top bar's search box and the / shortcut
  if (!document.querySelector('script[src="atlas-search.js"]')) { const s = document.createElement('script'); s.src = 'atlas-search.js'; document.head.append(s); }
  if (theme === 'wire') return;
  document.documentElement.classList.add('ui');
  if (!document.documentElement.dataset.sec) document.documentElement.dataset.sec = { home: 'home', systems: 'home', system: 'home', slide: 'slides', slides: 'slides', module: 'modules', modules: 'modules',
    quiz: 'quizzes', basics: 'content', body: 'lectures' }[(location.pathname.split('/').pop() || 'home.html').replace(/\.html$/, '')] || 'home';
  ['atlas-ui.css', 'atlas-student.css'].forEach(h => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = h + '?v=240'; document.head.append(l); });

  // a Basics topic opens in module.html?basics=<id>: it belongs to Basics (its color and its top link)
  const basicsMod = /(^|[?&])basics=/.test(location.search) && /module\.html$/.test(location.pathname);
  if (basicsMod) document.documentElement.dataset.sec = 'content';
  const page = basicsMod ? 'basics' : (location.pathname.split('/').pop() || 'home.html').replace(/\.html$/, '');
  // Thirth, Dec 22, 2026: Systems is a menu of the published systems, then Quizzes and Slides. Basics and Modules live only on each
  // system's page. systems.html and basics.html still open by address. No Body map until it is ready (#181).
  const LINKS = [['Quizzes', 'quiz.html', 'quizzes', ['quiz']], ['Slides', 'slides.html', 'slides', ['slides', 'slide']]];
  // the published systems that have slides, read the first time the menu opens
  function systemsMenu(m) {
    const b = m.querySelector('button'), list = m.querySelector('.syslist'); let asked = null;
    const now = page === 'system' ? new URLSearchParams(location.search).get('system') || 'heme-onc' : '';
    const load = () => asked || (asked = Promise.resolve().then(() => Atlas.listSystems()).then(all => {
      const on = all.filter(s => s.live && s.visible !== false);
      list.innerHTML = on.map(s => `<a href="system.html?system=${encodeURIComponent(s.id)}"${s.id === now ? ' aria-current="page"' : ''}>${Atlas.esc(s.title)}</a>`).join('') || '<span class="note">No systems are published yet.</span>';
    }).catch(() => { asked = null; list.innerHTML = '<span class="note">Could not load the systems. Try again in a minute.</span>'; }));
    const set = on => { if (on) { if (!list.innerHTML) list.innerHTML = '<span class="note">Loading...</span>'; load(); } list.hidden = !on; b.setAttribute('aria-expanded', String(on)); };
    b.onclick = () => set(list.hidden); b.onpointerenter = load;
    document.addEventListener('click', e => { if (!m.contains(e.target)) set(false); });
    m.addEventListener('keydown', e => { if (e.key === 'Escape' && !list.hidden) { set(false); b.focus(); } });
    m.addEventListener('focusout', e => { if (e.relatedTarget && !m.contains(e.relatedTarget)) set(false); });
  }
  function bar() {
    const b = document.querySelector('.topbar'); if (!b || b.classList.contains('built')) return;
    const search = b.querySelector('.search');
    b.innerHTML = `<a class="brand" href="home.html"><b>Histology Atlas</b></a>
      <nav class="links" aria-label="Atlas"><span class="sysmenu"><button type="button" data-sec="home" aria-expanded="false" aria-controls="sysList"${['systems', 'system', 'basics', 'modules', 'module'].includes(page) ? ' aria-current="true"' : ''}>Systems<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span class="syslist" id="sysList" hidden></span></span>
        ${LINKS.map(([l, h, sec, on]) => `<a href="${h}" data-sec="${sec}"${on.includes(page) ? ' aria-current="page"' : ''}>${l.replace('&', '&amp;')}</a>`).join('')}</nav>`;
    systemsMenu(b.querySelector('.sysmenu'));
    if (search) { search.placeholder = 'Search structures, slides, diseases'; b.append(search); }
    // Caleb, Dec 20, 2026: signing in from here brings you back to this page; signed-in faculty get the Dashboard instead
    const back = encodeURIComponent('../wireframe/' + (location.pathname.split('/').pop() || 'home.html') + location.search + location.hash);
    b.insertAdjacentHTML('beforeend', `<a class="quiet" id="facultyLink" href="../admin/login.html?next=${back}">Faculty</a>`);
    b.classList.add('built');
    if (window.Atlas && Atlas.backend === 'supabase' && !window.ATLAS_EMBED) { const s = document.createElement('script'); s.src = 'feedback.js?v=250'; document.head.append(s); }   // student feedback link (Dec 24, 2026)
    Promise.resolve(window.Atlas && Atlas.backend === 'supabase' && Atlas.staff && Atlas.staff()).then(p => { const a = document.getElementById('facultyLink');
      if (p && a) { a.href = '../admin/index.html'; a.textContent = 'Dashboard'; } }).catch(() => {});
  }
  document.addEventListener('DOMContentLoaded', bar);
})();
