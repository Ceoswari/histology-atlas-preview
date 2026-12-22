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
  if (!document.documentElement.dataset.sec) document.documentElement.dataset.sec = { home: 'home', systems: 'slides', system: 'slides', slide: 'slides', module: 'modules', modules: 'modules',
    quiz: 'quizzes', basics: 'content', body: 'lectures' }[(location.pathname.split('/').pop() || 'home.html').replace(/\.html$/, '')] || 'home';
  ['atlas-ui.css', 'atlas-student.css'].forEach(h => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = h; document.head.append(l); });

  // a Basics topic opens in module.html?basics=<id>: it belongs to Basics (its color and its top link)
  const basicsMod = /(^|[?&])basics=/.test(location.search) && /module\.html$/.test(location.pathname);
  if (basicsMod) document.documentElement.dataset.sec = 'content';
  const page = basicsMod ? 'basics' : (location.pathname.split('/').pop() || 'home.html').replace(/\.html$/, '');
  const LINKS = [['systems', 'Systems', 'systems.html'], ['basics', 'Basics', 'basics.html'], ['modules', 'Modules', 'modules.html'], ['quiz', 'Quizzes', 'quiz.html']];   // no Body map until it is ready for students (#181); body.html still opens by address
  // the admin's section colors (atlas-ui.css [data-sec]) on the student links and their pages
  const SEC = { systems: 'slides', system: 'slides', slide: 'slides', modules: 'modules', module: 'modules', quiz: 'quizzes', basics: 'content', body: 'lectures' };
  function bar() {
    const b = document.querySelector('.topbar'); if (!b || b.classList.contains('built')) return;
    const search = b.querySelector('.search');
    b.innerHTML = `<a class="brand" href="home.html"><b>Histology Atlas</b></a>
      <nav class="links" aria-label="Atlas">${LINKS.map(([p, l, h]) => `<a href="${h}" data-sec="${SEC[p]}"${p === page || (p === 'systems' && (page === 'system' || page === 'slide')) || (p === 'modules' && page === 'module') ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
    if (search) { search.placeholder = 'Search structures, slides, diseases'; b.append(search); }
    // Caleb, Dec 20, 2026: signing in from here brings you back to this page; signed-in faculty get the Dashboard instead
    const back = encodeURIComponent('../wireframe/' + (location.pathname.split('/').pop() || 'home.html') + location.search + location.hash);
    b.insertAdjacentHTML('beforeend', `<a class="quiet" id="facultyLink" href="../admin/login.html?next=${back}">Faculty</a>`);
    b.classList.add('built');
    Promise.resolve(window.Atlas && Atlas.backend === 'supabase' && Atlas.staff && Atlas.staff()).then(p => { const a = document.getElementById('facultyLink');
      if (p && a) { a.href = '../admin/index.html'; a.textContent = 'Dashboard'; } }).catch(() => {});
  }
  document.addEventListener('DOMContentLoaded', bar);
})();
