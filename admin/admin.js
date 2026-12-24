// Admin core (#82): the shared frame (top bar, left nav, signed-in person), helpers, the sign-in and password pages,
// the gate every page passes, the unsaved-change kit and the revision list. Page code lives in home.js, slides.js,
// slide.js, drafts.js, people.js, modules.js, quizzes.js, lectures.js and content.js. Always reads the database
// (admin/*.html set window.ATLAS_FORCE_BACKEND = 'supabase' before wireframe/atlas-config.js).
// Needs wireframe/atlas-data.js (window.Atlas) and Lucide. Plain JS, no build step.
window.Admin = (() => {
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const icons = () => { if (window.lucide) lucide.createIcons(); };
  const when = t => t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const ok = ({ data, error }) => { if (error) throw new Error(error.message || String(error)); return data; };
  const say = (text, kind = '') => { const m = $('msg'); if (!m) return; m.className = 'msg ' + kind; m.textContent = text || ''; };
  const ROLES = ['admin', 'editor', 'reviewer'];
  const STATUSES = ['stub', 'draft', 'reviewed', 'released'];
  const STATUS_WORD = { stub: 'Stub', draft: 'Draft', reviewed: 'Reviewed', released: 'Released' };
  const ROLE_WORD = { admin: 'Admin', editor: 'Editor', reviewer: 'Reviewer' };
  // Supabase sends people back with #error_description=... when a link is old or used
  const hashError = () => { const h = new URLSearchParams(location.hash.replace(/^#/, '')); return h.get('error_description'); };

  // ---- small shared pieces of markup ----
  const chip = s => `<span class="st-chip ${esc(s)}">${esc(STATUS_WORD[s] || s)}</span>`;
  // the chip and its dropdown in one control: the status word on its tint, a caret to change it
  const statusSelect = (s, { disabled = false, name = '', id = '' } = {}) => `<select class="st-select ${esc(s)}" data-act="status"${id ? ` id="${id}"` : ''}
    aria-label="Status${name ? ' of ' + esc(name) : ''}"${disabled ? ' disabled' : ''}>${STATUSES.map(v => `<option value="${v}"${v === s ? ' selected' : ''}>${STATUS_WORD[v]}</option>`).join('')}</select>`;
  // the "Shown to students" switch; short = the word "Shown" for tight rows and cards, bare = only the track and On / Off,
  // for table rows under a "Shown to students" column. The full name is always the accessible label.
  const visSwitch = (on, { act = 'visible', disabled = false, short = false, bare = false, id = '' } = {}) =>
    `<label class="vis" title="Students see this only when it is on"><input type="checkbox" role="switch" data-act="${act}"${id ? ` id="${id}"` : ''}
      aria-label="Shown to students"${on ? ' checked' : ''}${disabled ? ' disabled' : ''}>${bare ? '' : `<span>${short ? 'Shown' : 'Shown to students'}</span>`}<span class="onoff" aria-hidden="true"></span></label>`;
  // A slide's small picture: its stored thumbnail, else (for a ready tiled image or figure) a picture drawn from the image
  // itself once the box scrolls into view (hydrateThumbs below), else the microscope icon. The icon stays on any error.
  const thumb = (s, cls = 'thumb') => {
    const t = s && (s.thumbnail || (s.image && s.image.thumbnail));
    if (t) return `<span class="${cls}"><img src="../${esc(t)}" alt="" loading="lazy"></span>`;
    const m = s && s.image, f = m && m.file && (!m.status || m.status === 'ready') ? String(m.file).replace(/^images\//, '') : '';
    const kind = f && (/\.dzi$/i.test(f) ? 'dzi' : m.kind === 'figure' && /\.(png|jpe?g|webp|gif|avif)$/i.test(f) ? 'fig' : '');
    if (!kind) return `<span class="${cls}" title="No image yet"><i data-lucide="microscope"></i></span>`;
    setTimeout(hydrateThumbs, 0);
    return `<span class="${cls}" data-thumb="${kind}" data-file="${esc(f)}"><i data-lucide="microscope"></i></span>`;
  };
  // per-structure colors: the region's own color, else the viewer's palette (wireframe/slide.html PAL), so swatches match the viewer
  const PAL = ['#0b8f8f', '#d99a00', '#2563c9', '#2e9e4f', '#e8711a', '#0fb2d0', '#8fa000', '#5b6b82', '#c27c0e', '#1f7a5a'];
  const color = (r, i) => (r && r.color) || PAL[i % PAL.length];
  // a system's band color in the slide library: by its place in the systems list (no H&E pink or purple)
  const SYS_PAL = ['#1F6FB2', '#0D6B66', '#946000', '#5C6A1A', '#3A54A0', '#A8462A', '#4D5F7A', '#2E7D32'];
  const systemColor = (id, systems) => { const i = (systems || []).findIndex(y => y.id === id); return SYS_PAL[(i < 0 ? 0 : i) % SYS_PAL.length]; };
  // a numbered color dot; the number is white or ink, whichever reads on that color (never color alone: it carries a number)
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(String(h).slice(i, i + 2), 16) / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const swatch = (col, n) => `<span class="swatch" style="--sw:${col};color:${/^#[0-9a-f]{6}$/i.test(col) && lum(col) > .18 ? '#1F1D1A' : '#fff'}">${n}</span>`;
  // a small "where on the slide" picture: the slide's frame with a box or outline in fractions of the image
  function mini(box, outline, col){
    const W = 160, H = 120, sh = [];
    if (outline && outline.length) sh.push(`<path d="${outline.map(P => 'M' + P.map(([x, y]) => `${(x * W).toFixed(1)},${(y * H).toFixed(1)}`).join('L') + 'Z').join('')}"
      fill="${col}" fill-opacity=".18" stroke="${col}" stroke-width="2" fill-rule="evenodd"/>`);
    else if (box) sh.push(`<rect x="${box[0] * W}" y="${box[1] * H}" width="${Math.max(2, box[2] * W)}" height="${Math.max(2, box[3] * H)}" fill="${col}" fill-opacity=".18" stroke="${col}" stroke-width="2"/>`);
    return `<svg class="mini" viewBox="0 0 ${W} ${H}" role="img" aria-label="Where it sits on the slide">
      ${sh.join('') || `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="11" fill="#5E584F">Not placed yet</text>`}</svg>`;
  }

  // A draft preview with the real tissue under it: crops the slide's deep-zoom image around the shape and draws the outline
  // on top. tissue(img, box, outline, col) returns a placeholder (the plain mini() shape) that paints itself once the tiles
  // load; anything that fails leaves the plain shape. Fractions are of the full image, like every box and outline here.
  const dziCache = {};
  function dziInfo(file){
    return dziCache[file] = dziCache[file] || fetch('../images/' + file).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(t => {
      const x = new DOMParser().parseFromString(t, 'application/xml'), I = x.querySelector('Image'), S = x.querySelector('Size');
      return { W: +S.getAttribute('Width'), H: +S.getAttribute('Height'), ts: +I.getAttribute('TileSize'), ov: +I.getAttribute('Overlap'),
        fmt: I.getAttribute('Format'), base: '../images/' + file.replace(/\.dzi$/, '_files/') }; });
  }
  // the thumbnail level of a deep-zoom pyramid: the largest level whose whole image fits in one tile and is at most 512 px
  // across, so it is a single small file (<name>_files/<level>/0_0.<format>)
  function dziThumbUrl(d){
    const top = Math.ceil(Math.log2(Math.max(d.W, d.H, 1))), cap = Math.min(d.ts || 256, 512);
    let lv = top; while (lv > 0 && Math.max(Math.ceil(d.W / 2 ** (top - lv)), Math.ceil(d.H / 2 ** (top - lv))) > cap) lv--;
    return `${d.base}${lv}/0_0.${d.fmt}`;
  }
  let thumbIO = null;
  function paintThumb(el){
    const file = el.dataset.file, kind = el.dataset.thumb;
    const url = kind === 'dzi' ? dziInfo(file).then(dziThumbUrl) : Promise.resolve('../images/' + file);
    url.then(src => new Promise((res, rej) => { const im = new Image(); im.alt = ''; im.decoding = 'async';
      im.onload = () => res(im); im.onerror = rej; im.src = src; }))
      .then(im => { el.classList.add('has-img'); el.replaceChildren(im); })
      .catch(() => { el.title = 'Could not load the image'; });   // keep the microscope icon
  }
  function hydrateThumbs(){
    const els = document.querySelectorAll('[data-thumb]:not([data-seen])');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)) { els.forEach(el => { el.dataset.seen = '1'; paintThumb(el); }); return; }
    thumbIO = thumbIO || new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { thumbIO.unobserve(e.target); paintThumb(e.target); } }),
      { rootMargin: '300px' });
    els.forEach(el => { el.dataset.seen = '1'; thumbIO.observe(el); });
  }
  const loadImg = src => new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = rej; im.src = src; });
  let tissueN = 0;
  function tissue(img, box, outline, col, label){
    const file = img && img.file, id = 'tz' + (++tissueN);
    if (!file || (!box && !(outline && outline.length))) return mini(box, outline, col);
    setTimeout(() => paintTissue(id, file, box, outline, col, label).catch(() => {}), 0);
    return `<span class="tissue" id="${id}">${mini(box, outline, col)}</span>`;
  }
  async function paintTissue(id, file, box, outline, col, label){
    const d = await dziInfo(file), CW = 480, CH = 360;
    const pts = outline && outline.length ? outline.flat() : [[box[0], box[1]], [box[0] + box[2], box[1] + box[3]]];
    let x0 = Math.min(...pts.map(p => p[0])) * d.W, x1 = Math.max(...pts.map(p => p[0])) * d.W;
    let y0 = Math.min(...pts.map(p => p[1])) * d.H, y1 = Math.max(...pts.map(p => p[1])) * d.H;
    // room around the shape so the tissue around it shows (at least 160 full-size px, so a single cell still has neighbors)
    let w = Math.max((x1 - x0) * 2.2, 160), h = Math.max((y1 - y0) * 2.2, 120);
    if (w / h > CW / CH) h = w * CH / CW; else w = h * CW / CH;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - w / 2; y0 = cy - h / 2;
    // slide the crop back inside the image (no blank strip past the edge); if the image is smaller, center it
    x0 = w >= d.W ? (d.W - w) / 2 : Math.min(Math.max(0, x0), d.W - w); y0 = h >= d.H ? (d.H - h) / 2 : Math.min(Math.max(0, y0), d.H - h);
    const L = Math.ceil(Math.log2(Math.max(d.W, d.H)));
    let lv = L; while (lv > 0 && w * Math.pow(2, lv - 1 - L) >= CW) lv--;         // the smallest level still as sharp as the canvas
    const sc = Math.pow(2, lv - L), lw = Math.ceil(d.W * sc), lh = Math.ceil(d.H * sc);
    const c0 = Math.max(0, Math.floor(x0 * sc / d.ts)), c1 = Math.min(Math.ceil(lw / d.ts) - 1, Math.floor((x0 + w) * sc / d.ts));
    const r0 = Math.max(0, Math.floor(y0 * sc / d.ts)), r1 = Math.min(Math.ceil(lh / d.ts) - 1, Math.floor((y0 + h) * sc / d.ts));
    if ((c1 - c0 + 1) * (r1 - r0 + 1) > 64) return;
    const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const g = cv.getContext('2d');
    g.fillStyle = '#f3efe8'; g.fillRect(0, 0, CW, CH);
    const k = CW / (w * sc);                                                       // canvas px per level px
    const jobs = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) jobs.push(loadImg(`${d.base}${lv}/${c}_${r}.${d.fmt}`).then(im => {
      const ox = c * d.ts - (c ? d.ov : 0), oy = r * d.ts - (r ? d.ov : 0);
      g.drawImage(im, (ox - x0 * sc) * k, (oy - y0 * sc) * k, im.width * k, im.height * k); }, () => {}));
    await Promise.all(jobs);
    const P = ([a, b]) => [(a * d.W - x0) * CW / w, (b * d.H - y0) * CH / h];
    g.lineJoin = 'round';
    const path = () => { g.beginPath();
      if (outline && outline.length) outline.forEach(poly => poly.forEach((p, n) => { const [u, v] = P(p); n ? g.lineTo(u, v) : g.moveTo(u, v); }) || g.closePath());
      else { const [u, v] = P([box[0], box[1]]), [u2, v2] = P([box[0] + box[2], box[1] + box[3]]); g.rect(u, v, u2 - u, v2 - v); } };
    path(); g.strokeStyle = '#fff'; g.lineWidth = 5; g.stroke(); g.strokeStyle = col; g.lineWidth = 2.5; g.stroke();
    const el = document.getElementById(id); if (!el) return;
    cv.className = 'mini tissue-cv'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `The draft outline${label ? ' for ' + label : ''} drawn on the slide tissue`);
    el.replaceChildren(cv);
  }

  // ---- the frame: top bar and left nav, built into <header id="top"> and <aside id="side"> ----
  // The nav mirrors the student site (docs/backend.md, "Page mapping"): Home page, each system (its page, lectures and
  // modules, slides, quizzes), Basics, Body map; then the workspace tools. Each item: [href, label, icon, section color, role]
  const Q = new URLSearchParams(location.search), FILE = location.pathname.split('/').pop() || 'index.html';
  // Caleb, Dec 20, 2026: Basics and Body map sat under the 15 systems, off screen; they come first now
  const SITE = [['home-page.html', 'Home page', 'house', 'content'], ['modules.html?collection=basics', 'Basics', 'book-open', 'content'],
    ['body-map.html', 'Body map', 'person-standing', 'content'], 'systems'];
  const TOOLS = [['index.html', 'Dashboard', 'layout-dashboard', 'home'], ['tasks.html', 'Tasks', 'list-todo', 'tasks'], ['feedback.html', 'Student feedback', 'message-square', 'tasks'], ['drafts.html', 'AI drafts', 'sparkles', 'drafts'],
    ['slides.html', 'Slide library', 'layers', 'slides'], ['people.html', 'People', 'users', 'people', 'admin'], ['settings.html', 'Site settings', 'settings', 'people']];
  // A system's own page (title, intro, shown) is edited in Home page (home-page.html?system=<id>), so the group has no item for it (#105)
  const SYS_ITEMS = [['modules.html?system=', 'Lectures and modules', 'list-ordered', 'modules'],
    ['slides.html?system=', 'Slides', 'layers', 'slides'], ['quizzes.html?system=', 'Quizzes', 'list-checks', 'quizzes']];
  // each page's section color and icon (atlas-ui.css [data-sec]): the nav chip, the tile beside the page title, stat cards
  const SEC = { 'index.html': ['home', 'layout-dashboard'], 'slides.html': ['slides', 'layers'], 'slide.html': ['slides', 'microscope'],
    'modules.html': ['modules', 'list-ordered'], 'module-edit.html': ['modules', 'pencil-line'], 'quizzes.html': ['quizzes', 'list-checks'], 'lectures.html': ['lectures', 'calendar-days'],
    'home-page.html': ['content', 'house'], 'body-map.html': ['content', 'person-standing'], 'settings.html': ['people', 'settings'],
    'drafts.html': ['drafts', 'sparkles'], 'people.html': ['people', 'users'], 'tasks.html': ['tasks', 'list-todo'],
    'feedback.html': ['tasks', 'message-square'] };
  let pageBasics = null;   // modules.js says so once it knows (a module opened by ?id= may be a Basics topic)
  const basicsPage = () => (FILE === 'modules.html' || FILE === 'module-edit.html') && (pageBasics !== null ? pageBasics : Q.get('collection') === 'basics');
  function section(){
    const sec = basicsPage() ? ['content', 'book-open'] : SEC[FILE];
    if (!sec || document.documentElement.dataset.sec) return;
    document.documentElement.dataset.sec = sec[0];
    const row = document.querySelector('main .titlerow');
    if (row && !row.querySelector('.ptile')) row.insertAdjacentHTML('afterbegin', `<span class="ptile" aria-hidden="true"><i data-lucide="${sec[1]}"></i></span>`);
  }
  // which nav item is this page: same file and the same system or collection (lectures sit with modules, a slide with its library)
  let pageSystem = Q.get('system') || '';
  function isHere(href){
    const u = new URL(href, location.href), f = u.pathname.split('/').pop(), us = u.searchParams;
    const file = FILE === 'lectures.html' || FILE === 'module-edit.html' ? 'modules.html' : FILE === 'slide.html' ? 'slides.html' : FILE === 'content.html' ? 'home-page.html' : FILE;
    if (f !== file) return false;
    if (f === 'modules.html') return basicsPage() ? us.get('collection') === 'basics' : us.get('system') === pageSystem && !!pageSystem;
    if (us.has('system')) return us.get('system') === pageSystem && !!pageSystem;
    if (f === 'home-page.html') return true;   // with ?system=<id> too: that system's group opens and is marked (systemsHtml)
    if (f === 'slides.html') return !pageSystem;
    return true;
  }
  const navLink = (x, extra = '') => `<a href="${x[0]}" data-sec="${x[3]}"${isHere(x[0]) ? ' class="on" aria-current="page"' : ''}><span class="nchip" aria-hidden="true"><i data-lucide="${x[2]}"></i></span><span>${x[1]}</span>${extra}</a>`;
  let SYSTEMS = [];
  function systemsHtml(){
    if (!SYSTEMS.length) return '<div class="grp">Systems</div><p class="navnote" id="navSys">Loading systems...</p>';
    let open = {}; try { open = JSON.parse(sessionStorage.getItem('atlas-nav-open') || '{}'); } catch (e) { /* fine */ }
    return '<div class="grp">Systems</div>' + SYSTEMS.map((y, i) => {
      const items = SYS_ITEMS.map(x => [x[0] + encodeURIComponent(y.id), x[1], x[2], x[3]]), here = items.some(x => isHere(x[0]));
      const edited = FILE === 'home-page.html' && pageSystem === y.id;   // this system is open in the Home page editor
      return `<details class="sys${edited ? ' cur' : ''}" data-sys="${esc(y.id)}"${here || edited || open[y.id] ? ' open' : ''} style="--band:${systemColor(y.id, SYSTEMS)}">
        <summary><span class="band" aria-hidden="true"></span><span>${esc(y.title)}</span>${y.visible ? '' : '<span class="hid" title="Hidden from students">hidden</span>'}</summary>
        ${items.map(x => navLink(x)).join('')}</details>`; }).join('');
  }
  let lastProfile = null;
  function renderNav(profile){
    const side = $('side'); if (!side) return;
    const tools = TOOLS.filter(x => !x[4] || (profile && profile.role === x[4]));
    side.innerHTML = '<nav class="pages" aria-label="Admin pages"><div class="grp">Student site</div>'
      + SITE.map(x => x === 'systems' ? systemsHtml() : navLink(x)).join('')
      + '<hr><div class="grp">Workspace</div>' + tools.map(x => navLink(x, x[0] === 'drafts.html' ? '<span class="count hidden" id="draftCount"></span>'
        : x[0] === 'tasks.html' ? '<span class="count hidden" id="taskCount"></span>' : '')).join('')
      + '</nav><div class="foot">Private: CMSRU faculty and the students building the atlas.</div>';
    side.querySelectorAll('details.sys').forEach(d => d.addEventListener('toggle', () => {
      try { const o = JSON.parse(sessionStorage.getItem('atlas-nav-open') || '{}'); o[d.dataset.sys] = d.open; sessionStorage.setItem('atlas-nav-open', JSON.stringify(o)); } catch (e) { /* fine */ }
    }));
    icons();
  }
  function nav(profile){
    section(); lastProfile = profile;
    const side = $('side'); if (!side || side.querySelector('nav.pages')) return;
    renderNav(profile);
  }
  // the systems under "Systems" in the nav (staff see hidden ones, marked); pages that know their system say so first
  async function navSystems(c){
    try { SYSTEMS = ok(await c.from('atlas_systems').select('id, title, sort, visible').order('sort')) || []; } catch (e) { SYSTEMS = []; }
    navSystems.redraw();
  }
  function setSystem(id){ if (!id || id === pageSystem) return; pageSystem = id; if (SYSTEMS.length) navSystems.redraw(); }
  function setBasics(on){ if (pageBasics === !!on) return; pageBasics = !!on; navSystems.redraw(); }
  // redraw the nav, keeping the AI drafts and Tasks badges as they were (shown only when something waits)
  navSystems.redraw = () => { const keep = ['draftCount', 'taskCount'].map(id => [id, $(id) && $(id).cloneNode(true)]);
    renderNav(lastProfile); keep.forEach(([id, old]) => { if (old && $(id)) $(id).replaceWith(old); }); };

  // ---- "Shows on": the student page(s) this admin page feeds, and a Preview button that opens one ----
  // links: [[label, student url (relative to wireframe/)]]; preview: one of those urls (database mode: staff see hidden rows, labeled)
  const stu = u => { const [path, hash] = u.split('#'); return '../wireframe/' + path + (path.includes('?') ? '&' : '?') + 'backend=supabase' + (hash ? '#' + hash : ''); };
  function showsOn(links, preview, note){
    const row = document.querySelector('main .titlerow') || document.querySelector('main .dhead'); if (!row) return;   // .dhead: the slide page
    const h1 = row.querySelector('h1'), box = (h1 && h1.parentElement) || row; let p = row.querySelector('.shows-on');
    if (!p) { p = document.createElement('p'); p.className = 'shows-on'; box.append(p); }
    p.innerHTML = '<span class="so-lbl">Shows on:</span> ' + (links.length ? links.map(([l, u]) => `<a href="${esc(stu(u))}" target="_blank" rel="noopener">${esc(l)}</a>`).join('<span class="sep">, </span>')
      : `<span>${esc(note || 'Not on the student site.')}</span>`) + (links.length && note ? ` <span class="note">${esc(note)}</span>` : '');
    let acts = row.querySelector('.acts'); if (!acts) { acts = document.createElement('div'); acts.className = 'acts'; row.append(acts); }
    let b = acts.querySelector('#previewStu');
    if (!preview) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('a'); b.id = 'previewStu'; b.className = 'btn'; b.target = '_blank'; b.rel = 'noopener';
      b.title = 'Opens the student page. Signed in, you also see what is hidden from students, labeled.'; acts.prepend(b); }
    b.href = stu(preview); b.innerHTML = '<i data-lucide="eye"></i>Preview'; icons();
    const old = row.querySelector('#dPreview'); if (old) old.classList.add('hidden');   // one Preview button, not two
  }
  const SHOWS = {
    'index.html': [[], 'home.html', 'Your workspace; it is not on the student site.'],
    'home-page.html': [[['Home', 'home.html#systems']], 'home.html'],
    'body-map.html': [[['Body map', 'body.html']], 'body.html'],
    'settings.html': [[['Every page', 'home.html']], 'home.html'],
    'drafts.html': [[], null, 'AI drafts never reach students. An accepted one shows on its slide page.'],
    'people.html': [[], null, 'Not on the student site. Students do not sign in.'],
    'feedback.html': [[], null, 'Not on the student site. Students send comments from Give feedback in the top bar and cannot read them.'],
    'tasks.html': [[], null, 'Not on the student site. Tasks are for the people building the atlas.'],
    'slides.html': [[['System page, All slides tab', 'system.html'], ['each slide page', 'slide.html']], 'system.html'],
    'lectures.html': [[['System page, By lecture tab', 'system.html']], 'system.html'],
    'quizzes.html': [[['Quiz page', 'quiz.html?system=heme-onc']], 'quiz.html?system=heme-onc'],
    'modules.html': basicsPage() ? [[['Basics', 'basics.html']], 'basics.html'] : [[['System page, Modules tab', 'system.html'], ['Module page', 'module.html']], 'system.html'],
  };
  function defaultShows(){ const x = SHOWS[FILE]; if (x) showsOn(x[0], x[1], x[2]); }

  // the sidebar folds away to the left; the choice is remembered in this browser and set before the page draws
  const SIDEKEY = 'atlas-side', root = document.documentElement;
  try { if (localStorage.getItem(SIDEKEY) === 'closed') root.classList.add('side-closed'); } catch (e) { /* storage blocked: open */ }
  function sideButton(b){
    const closed = root.classList.contains('side-closed'), label = closed ? 'Show the sidebar' : 'Hide the sidebar';
    b.setAttribute('aria-expanded', String(!closed)); b.setAttribute('aria-label', label); b.title = label;
    b.innerHTML = `<i data-lucide="${closed ? 'panel-left-open' : 'panel-left-close'}"></i>`; icons();
  }
  function frame(){
    const top = $('top'); if (!top || top.dataset.built) return;
    top.dataset.built = '1';
    top.innerHTML = `<a class="wordmark" href="index.html"><b>Histology Atlas</b><span>Faculty workspace</span></a>
      <button type="button" class="sidebtn" id="sideBtn" aria-controls="side"></button>
      <form class="find" action="slides.html" role="search"><i data-lucide="search"></i>
        <input type="search" name="q" placeholder="Find a slide, structure or lecture" aria-label="Find a slide, structure or lecture"></form>
      <div class="right"><a class="btn quiet sm" href="../wireframe/home.html" target="_blank" rel="noopener"><i data-lucide="external-link"></i>View student site</a>
        <span class="who" id="who"></span></div>`;
    const sb = $('sideBtn'); sideButton(sb);
    sb.onclick = () => { const closed = root.classList.toggle('side-closed');
      try { localStorage.setItem(SIDEKEY, closed ? 'closed' : 'open'); } catch (e) { /* fine */ } sideButton(sb); };
    const q = new URLSearchParams(location.search).get('q'); if (q && top.querySelector('input')) top.querySelector('input').value = q;
    icons();
  }
  function header(profile, session){
    frame();
    const w = $('who'); if (!w) return;
    const email = (profile && profile.email) || (session && session.user && session.user.email) || '';
    const name = (profile && profile.username) || Atlas.shownName(email);
    w.innerHTML = session ? `<span class="name">${esc(name)}</span>${profile ? `<span class="role" id="roleChip">${esc(ROLE_WORD[profile.role] || profile.role)}</span>` : ''}
      <a class="btn quiet sm" href="password.html" id="pwLink"><i data-lucide="key-round"></i>Password</a>
      <button class="btn quiet sm" id="signOut"><i data-lucide="log-out"></i>Sign out</button>` : '';
    if (session) $('signOut').onclick = async () => { try { await Atlas.signOut(); } catch (e) { /* signed out locally anyway */ } location.href = 'login.html'; };
    icons();
  }
  // AI drafts waiting, for the badge in the nav (quietly skipped when the query fails)
  async function draftBadge(c){
    try {
      const rows = ok(await c.from('atlas_slides').select('id, regions:atlas_regions(shapes:atlas_shapes(status))'));
      const n = (rows || []).reduce((a, s) => a + (s.regions || []).reduce((b, r) => b + (r.shapes || []).filter(x => x.status === 'ai_draft').length, 0), 0);
      const b = $('draftCount'); if (b) { b.textContent = n; b.classList.toggle('hidden', !n); }
      return n;
    } catch (e) { return 0; }
  }
  // your open tasks, for the Tasks badge: the count, red when any is overdue (quietly skipped before the #86 migration)
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  async function taskBadge(c){
    try {
      const n = ok(await c.rpc('atlas_task_counts', { p_today: today() })) || {}, b = $('taskCount'); if (!b) return n;
      const open = +n.open || 0, late = +n.overdue || 0;
      b.textContent = open; b.classList.toggle('hidden', !open); b.classList.toggle('late', late > 0);
      b.title = open ? `${open} open ${open === 1 ? 'task' : 'tasks'} for you${late ? `, ${late} overdue` : ''}` : '';
      b.setAttribute('aria-label', b.title);
      return n;
    } catch (e) { return {}; }
  }
  // where to go after signing in or choosing a password: an admin page in this folder, never another site
  const nextPage = () => { const n = new URLSearchParams(location.search).get('next') || '';
    if (/^\.\.\/wireframe\/[a-z-]+\.html(\?[^#]*)?(#[\w=&.%-]*)?$/.test(n)) return n;   // back to the student page you were on (Dec 20, 2026)
    return /^[a-z]+\.html(\?[^#]*)?$/.test(n) && !/^(login|password)\.html/.test(n) ? n : 'index.html'; };
  // right after signing in: the page asked for, else Tasks when you have open tasks, else the Dashboard
  async function landing(){
    if (nextPage() !== 'index.html') return nextPage();   // a specific page was asked for (the Dashboard counts as no preference)
    try { const n = ok(await (await Atlas.client()).rpc('atlas_task_counts', { p_today: today() })) || {};
      return +n.open > 0 ? 'tasks.html' : 'index.html'; } catch (e) { return 'index.html'; }
  }
  const here = () => (location.pathname.split('/').pop() || 'index.html') + location.search;
  const MIN_PW = 10, MAX_PW = 72;
  // show or hide a password field (the button sits inside .pw next to the input)
  const revealers = () => document.querySelectorAll('.pw .reveal').forEach(b => b.onclick = () => {
    const i = b.parentElement.querySelector('input'), show = i.type === 'password';
    i.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', String(show)); });

  // ---- sign-in page: username (or email) and password ----
  async function login(){
    revealers();
    const err = new URLSearchParams(location.search).get('error') || hashError();
    if (err) say(`That sign-in did not work (${err}). Sign in with your username and password below.`, 'err');
    let session = null;
    try { session = await Atlas.session(); } catch (e) { say('Could not reach the database: ' + e.message, 'err'); }
    if (session && /^\.\.\/wireframe\//.test(nextPage())) { location.replace(nextPage()); return; }   // already signed in: straight back
    if (session) {
      $('form').classList.add('hidden');
      $('already').classList.remove('hidden');
      $('already').querySelector('b').textContent = Atlas.shownName(session.user.email);
      $('already').querySelector('a').href = nextPage();
    }
    $('form').onsubmit = async e => {
      e.preventDefault();
      const login = $('username').value.trim(), pw = $('password').value;
      if (!login || !pw) { say('Type your username and password.', 'err'); return; }
      const btn = $('send'); btn.disabled = true; say('Signing in...');
      try {
        await Atlas.signIn(login, pw);
        location.href = await landing();
      } catch (x) {
        const m = String(x.message || x);
        say(/invalid login credentials|invalid.*(password|credentials)/i.test(m)
          ? 'That username or password is not right. Check both and try again, or ask Thirth or Caleb to reset your password.'
          : /rate limit|too many/i.test(m) ? 'Too many tries. Wait a minute, then try again.'
          : 'Could not sign in: ' + m, 'err');
        $('password').value = ''; $('password').focus();
      } finally { btn.disabled = false; }
    };
    icons();
  }

  // ---- choose (or change) your own password; every admin page sends people here while must_change_password ----
  async function password(){
    revealers();
    let session = null, profile = null;
    try { session = await Atlas.session(); } catch (e) { say('Could not reach the database: ' + e.message, 'err'); return; }
    if (!session) { location.replace('login.html?next=password.html'); return; }
    try { profile = await Atlas.profile(); } catch (e) { say('Could not read your profile: ' + e.message, 'err'); }
    const w = $('who'); if (w) w.textContent = 'Signed in as ' + ((profile && profile.username) || Atlas.shownName(session.user.email));
    const forced = !!(profile && profile.must_change_password);
    $('title').textContent = forced ? 'Choose your password' : 'Change your password';
    $('why').textContent = forced
      ? 'You signed in with a temporary password. Pick your own before you go on. Nobody else will see it.'
      : `Pick a new password, at least ${MIN_PW} characters.`;
    $('cancel').classList.toggle('hidden', forced);
    $('cancel').href = nextPage();
    $('form').classList.remove('hidden');
    $('form').onsubmit = async e => {
      e.preventDefault();
      const a = $('pw1').value, b = $('pw2').value;
      if (a.length < MIN_PW) { say(`Use at least ${MIN_PW} characters.`, 'err'); return; }
      if (a.length > MAX_PW) { say(`Use at most ${MAX_PW} characters.`, 'err'); return; }
      if (a !== b) { say('The two passwords are not the same. Type them again.', 'err'); return; }
      const btn = $('save'); btn.disabled = true; say('Saving...');
      try {
        await Atlas.changePassword(a);
        say('Your password is saved. Taking you on...', 'ok');
        const to = await landing(); setTimeout(() => { location.href = to; }, 700);
      } catch (x) {
        const m = String(x.message || x);
        say(/different from the old/i.test(m) ? 'Pick a password that is different from the temporary one.'
          : /weak|pwned|leaked/i.test(m) ? 'That password is too easy to guess. Pick a longer one.'
          : 'Could not save your password: ' + m, 'err');
        btn.disabled = false;
      }
    };
    icons();
  }

  // ---- gate for every admin page: signed in, with an atlas_profiles row, own password chosen ----
  async function gate(){
    frame();
    const err = hashError();
    if (err) { location.replace('login.html?error=' + encodeURIComponent(err)); return null; }
    let session;
    try { session = await Atlas.session(); } catch (e) { say('Could not reach the database: ' + e.message, 'err'); return null; }
    if (!session) { location.replace('login.html?next=' + encodeURIComponent(here())); return null; }
    if (location.hash.includes('access_token')) history.replaceState(null, '', location.pathname + location.search);
    let profile = null;
    try { profile = await Atlas.profile(); } catch (e) { say('Could not read your profile: ' + e.message, 'err'); }
    header(profile, session);
    nav(profile);
    if (!profile) { say('Your account is not set up yet. Ask Thirth or Caleb to add you.', 'warn'); return null; }
    if (profile.must_change_password) { location.replace('password.html?next=' + encodeURIComponent(here())); return null; }
    const c = await Atlas.client();
    defaultShows();
    await navSystems(c);
    draftBadge(c); taskBadge(c);
    if (!window.ClaudeNotes) { const sc = document.createElement('script'); sc.src = '../wireframe/claude-notes.js?v=206'; document.head.appendChild(sc); }   // Notes for Claude tab
    return { session, profile, c };
  }

  const canEdit = profile => !!profile && ['admin', 'editor'].includes(profile.role);
  // One per editor page. save() is called by the button and by Cmd+S (Ctrl+S) while there are changes.
  // set(true) marks unsaved changes; leaving the page or switching what is open asks first (confirmLeave).
  function editKit({ save, button, editable }){
    let dirty = false, busy = false;
    const base = document.title;
    const set = on => { dirty = !!on; document.title = (dirty ? '* ' : '') + base; if (button) button.disabled = !dirty || !editable; };
    const run = async () => { if (!dirty || busy || !editable) return; busy = true; try { await save(); } finally { busy = false; } };
    window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
    document.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); run(); } });
    document.addEventListener('click', e => {   // links inside the page (nav, preview links in the same tab) ask first
      const a = e.target.closest && e.target.closest('a[href]');
      if (a && dirty && !a.target && !confirm('You have unsaved changes. Leave without saving?')) e.preventDefault();
    });
    if (button) { button.onclick = run; if (!editable) button.classList.add('hidden'); }
    set(false);
    return { set, run, get dirty(){ return dirty; }, confirmLeave: () => !dirty || confirm('You have unsaved changes. Drop them?') };
  }
  // reviewers: every control under root is disabled, buttons marked data-edit disappear
  function readOnly(root){
    root.querySelectorAll('input, textarea, select').forEach(el => { if (!el.closest('[data-keep]')) el.disabled = true; });
    root.querySelectorAll('[data-edit]').forEach(el => el.classList.add('hidden'));
  }
  // the database's own message, shown next to the thing that failed
  const inline = (el, text, kind = 'err') => { if (!el) return; el.className = 'msg ' + kind; el.textContent = text || ''; };
  const ROLE_NOTE = { reviewer: 'You are a reviewer: you can read everything here but not change it.' };

  // ---- slides: the two changes the library and the detail page both make ----
  const stripDrafts = doc => { (doc.regions || []).forEach(r => { if (r && typeof r === 'object') delete r.ai_drafts; }); return doc; };
  async function slideVisible(c, id, on){
    const rows = ok(await c.from('atlas_slides').update({ visible: on }).eq('id', id).select('id, visible'));
    if (!rows || !rows.length) throw new Error('The database did not change the slide (are you an editor?)');
  }
  // status goes through atlas_save_slide so the validator rules apply; reviewed and released ask who reviewed it.
  // Returns false when the person cancels the question.
  async function slideStatus(c, s, status){
    let reviewers = null;
    if (status === 'reviewed' || status === 'released') {
      const v = prompt(`Who reviewed ${s.id}? Names, separated by commas.`, (s.reviewed_by || []).join(', '));
      if (v == null) return false;
      reviewers = v.split(',').map(x => x.trim()).filter(Boolean);
    }
    const doc = stripDrafts(ok(await c.rpc('atlas_get_slide', { p_id: s.id })));
    const before = s.status;
    doc.status = status; if (reviewers) doc.reviewed_by = reviewers;
    await Atlas.saveSlide(doc, `status ${before} to ${status}`);
    return true;
  }

  // ---- who: names for "updated by" (atlas_staff_directory, any staff) ----
  let NAMES = {};
  async function loadNames(c){
    const staff = await c.rpc('atlas_staff_directory').then(r => r.error ? [] : r.data || []);   // missing before the phase 2 migration
    NAMES = Object.fromEntries(staff.map(p => [p.user_id, p.display_name || p.username || Atlas.shownName(p.email)]));
    return NAMES;
  }
  const who = id => id ? esc(NAMES[id] || 'someone (' + String(id).slice(0, 8) + ')') : '<span class="empty">importer</span>';

  // ---- recent changes (atlas_revisions; editors read them). Slides, modules, systems, lectures and site content all
  //      keep revisions (kind + ref since the phase 3 migration). View opens the JSON, Restore puts a version back. ----
  const KINDS = { slide: 'Slide', module: 'Module', system: 'System', lecture: 'Lecture', content: 'Content' };
  function revName(r){
    const k = r.kind || 'slide', d = r.doc || { title: r.t, number: r.num, data: { title: r.dt, label: r.dl } };
    if (k === 'slide') return r.slide_id || r.ref;
    const what = k === 'module' ? d.title : k === 'lecture' ? [d.number, d.title].filter(Boolean).join(' ') : k === 'system' ? d.title
      : (d.data && (d.data.title || d.data.label)) || r.ref;
    return `${KINDS[k] || k}: ${what || r.ref || ''}`;
  }
  const REV_COLS = 'id, kind, ref, slide_id, by, at, note, t:doc->>title, num:doc->>number, dt:doc->data->>title, dl:doc->data->>label';
  // ---- what a faculty member still has to check, per slide (Caleb, Dec 18, 2026: one list, one screen) ----
  // Two kinds, shown the same way in admin/review.html: AI outlines not yet decided (shape status ai_draft) and placed
  // structures nobody has answered (region check). A slide joins the structure check once any structure on it is placed,
  // unless it is set aside (extra.faculty_check === false); then every structure on it is asked, placed or not.
  function checkCount(s){
    const R = s.regions || [], shapes = r => r.shapes || [];
    const drafts = R.reduce((n, r) => n + shapes(r).filter(x => x.status === 'ai_draft').length, 0);
    const joins = !(s.extra && s.extra.faculty_check === false) && R.some(r => shapes(r).some(x => x.status === 'accepted'));
    const structs = joins ? R.filter(r => !(r.extra && r.extra.check && r.extra.check.verdict)).length : 0;
    return { drafts, structs, n: drafts + structs };
  }
  async function checkList(c){
    const slides = ok(await c.from('atlas_slides').select('id, title, extra, regions:atlas_regions(key, extra, shapes:atlas_shapes(status))').order('id')) || [];
    return slides.map(s => Object.assign({ id: s.id, title: s.title }, checkCount(s))).filter(x => x.n)
      .sort((a, b) => (b.id.includes('aperio') - a.id.includes('aperio')) || a.id.localeCompare(b.id));
  }
  async function loadRevs(c, { slide = null, limit = 25 } = {}){
    const q = cols => { let x = c.from('atlas_revisions').select(cols); if (slide) x = x.eq('slide_id', slide); return x.order('at', { ascending: false }).limit(limit); };
    return q(REV_COLS).then(r => r.error ? q('id, slide_id, by, at, note') : r).then(ok);   // ref needs the phase 3 migration
  }
  // el: a <ul class="revs">; after a restore, done() reloads the page's data
  function renderRevs(c, el, revs, { editor, done, empty }){
    el.innerHTML = revs.length ? revs.map(r => `<li data-id="${r.id}"><b>${esc(revName(r))}</b>
      <div class="meta">${who(r.by)}, ${when(r.at)}${r.note ? ': ' + esc(r.note) : ''} <span class="note">(rev ${r.id})</span></div>
      <div class="acts"><button class="btn sm" data-act="view"><i data-lucide="file-json"></i>View</button>
        ${editor ? '<button class="btn sm" data-act="restore"><i data-lucide="history"></i>Restore this version</button>' : ''}</div></li>`).join('')
      : `<li class="empty">${editor ? (empty || 'No saves yet.') : 'Only editors see the change history.'}</li>`;
    el.querySelectorAll('[data-act]').forEach(b => b.onclick = () => (b.dataset.act === 'view' ? viewRev : restoreRev)(c, +b.closest('li').dataset.id, done));
    icons();
  }
  const revDoc = async (c, id) => ok(await c.from('atlas_revisions').select('id, kind, ref, slide_id, doc, note, at').eq('id', id).single());
  async function viewRev(c, id){
    try {
      const r = await revDoc(c, id);
      $('dlgTitle').textContent = `${revName(r)}, rev ${r.id} (${when(r.at)})`;
      $('dlgBody').textContent = JSON.stringify(r.doc, null, 2);
      $('dlg').showModal();
    } catch (e) { say(`Could not open rev ${id}: ${e.message}`, 'err'); }
  }
  async function restoreRev(c, id, done){
    try {
      const r = await revDoc(c, id);
      const name = revName(r);
      if (!confirm(`Restore ${name} to rev ${id} (${when(r.at)})? The current version stays in the history.`)) return;
      say(`Restoring ${name}...`);
      if ((r.kind || 'slide') === 'slide') await Atlas.saveSlide(stripDrafts(r.doc), `restore rev ${id}`);
      else {
        const x = ok(await c.rpc('atlas_restore_revision', { p_id: id }));
        if (x && x.draft) {   // #132: a module that still exists gets the old version as its draft, to check and publish
          say(`Loaded rev ${id} into the draft of ${name}. Open the module to check it and publish.`, 'ok'); if (done) await done(); return; }
      }
      say(`Restored ${name} to rev ${id}.`, 'ok'); if (done) await done();
    } catch (e) { say(`Could not restore rev ${id}: ${e.message}`, 'err'); }
  }
  const dialog = () => { const b = $('dlgClose'); if (b) b.onclick = () => $('dlg').close(); };

  return { $, esc, icons, when, ok, say, ROLES, STATUSES, STATUS_WORD, ROLE_WORD, chip, statusSelect, visSwitch, thumb, color, swatch, mini, tissue, PAL,
    systemColor, header, nav, frame, showsOn, setSystem, setBasics, stu, login, password, gate, canEdit, editKit, readOnly, inline, ROLE_NOTE, draftBadge, taskBadge, today,
    stripDrafts, slideVisible, slideStatus, loadNames, who, revName, loadRevs, renderRevs, dialog, checkCount, checkList };
})();
