// One data layer for every page (#82). Pages call Atlas.* and never fetch content themselves.
// Backend 'files' reads content/ (slide files, content/<system>/index.json and lectures.json, content/site/*.json).
// Backend 'supabase' reads the atlas_ tables and RPCs (supabase/migrations/*_atlas_core.sql, docs/backend.md).
// Load after atlas-config.js. Every method returns a Promise.
(function () {
  const CFG = window.ATLAS_CONFIG || { backend: 'files' };
  const BASE = '../';   // pages live in wireframe/, content is one level up
  const SB_SRC = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
  const SB_SRI = 'sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV';
  const PREFIX = { heme: 'heme-onc' };   // slide id prefix to system, for getSlide(id) without a system
  const systemOf = id => PREFIX[String(id).split('-')[0]] || 'heme-onc';

  const json = path => fetch(BASE + path).then(r => {
    if (!r.ok) throw new Error(`Could not load ${path} (${r.status})`);
    return r.json();
  });
  const cache = {};
  const once = path => cache[path] || (cache[path] = json(path).catch(e => { delete cache[path]; throw e; }));
  const CONTENT = { basics_topic: ['content/site/basics-topics.json', 'topics'], body_spot: ['content/site/body-spots.json', 'spots'] };
  // a basics topic ({ id, title, lede, types }) as a module: the lede is the intro, each type an empty reading step.
  // A topic may also carry written steps ({ steps: [{ kind, data, ... }] }, the database shape, #105); those win over types.
  const basicsFromTopic = (t, i) => ({ id: 'basics:' + t.id, slug: t.id, collection: 'basics', system_id: null, lecture: null, title: t.title,
    intro: t.lede || null, intro_html: t.intro_html || null, sort: i + 1, visible: t.visible !== false,
    steps: Array.isArray(t.steps) ? t.steps.map((x, k) => step({ sort: k + 1, ...x }))
      : (t.types || []).map((x, k) => ({ sort: k + 1, kind: 'reading', slide_id: null, region_key: null, note: null, data: { title: x, text: '' } })) });
  // one step from either backend, the same shape everywhere: { sort, kind, slide_id, region_key, note, data }
  const step = st => ({ sort: st.sort, kind: st.kind || 'slide', slide_id: st.slide_id !== undefined ? st.slide_id : st.slide || null,
    region_key: st.region_key !== undefined ? st.region_key : st.region || null, note: st.note || null, data: st.data || null });
  const bySort = (a, b) => a.sort - b.sort;

  const files = {
    getSlide: (id, system) => json(`content/${system || systemOf(id)}/slides/${id}.json`),
    listSlides: system => once(`content/${system}/index.json`).then(d => d.slides),
    listLectures: system => once(`content/${system}/lectures.json`).then(d => d.lectures),
    listSystems: () => once('content/site/systems.json').then(d => d.systems),
    // one module per lecture that has slides, steps in slide-index order (what module.html builds today)
    listModules: async system => {
      const [lectures, index] = await Promise.all([files.listLectures(system), files.listSlides(system)]);
      return lectures.map((l, i) => ({ id: `${system}:${l.number}`, system_id: system, lecture: l.number, title: l.title, intro: null, sort: i + 1, visible: true,
        steps: index.filter(s => (s.lectures || []).includes(l.number)).map((s, k) => ({ sort: k + 1, slide_id: s.id, region_key: null, note: null })) }))
        .filter(m => m.steps.length);
    },
    // Basics modules: one per topic in content/site/basics-topics.json, each type an empty reading (as atlas_seed_basics makes)
    listBasics: () => files.getContent('basics_topic').then(ts => ts.map(basicsFromTopic)),
    getModule: async (id, system) => {
      if (String(id).startsWith('basics:')) return (await files.listBasics()).find(m => m.id === id) || null;
      const sys = system || String(id).split(':')[0];
      return (await files.listModules(sys)).find(m => m.id === id) || null;
    },
    getSystem: id => files.listSystems().then(l => l.find(s => s.id === id) || null),
    getContent: kind => {
      const c = CONTENT[kind];
      if (!c) return Promise.reject(new Error(`Unknown content kind '${kind}'`));
      return once(c[0]).then(d => d[c[1]]);
    },
    saveSlide: () => Promise.reject(new Error('Saving needs the database. Open the page with ?backend=supabase and sign in.')),
    session: () => Promise.resolve(null),
    profile: () => Promise.resolve(null),
    setDraftStatus: () => Promise.reject(new Error('AI drafts live in the database. Open the page with ?backend=supabase.')),
    importDrafts: () => Promise.reject(new Error('Importing AI drafts needs the database. Open the page with ?backend=supabase and sign in as an editor.')),
    signIn: () => Promise.reject(new Error('Signing in needs the database. Open the page with ?backend=supabase.')),
    changePassword: () => Promise.reject(new Error('Passwords live in the database. Open the page with ?backend=supabase.')),
    manageUsers: () => Promise.reject(new Error('People live in the database. Open the page with ?backend=supabase.')),
    signOut: () => Promise.resolve(),
    uploadMedia: () => Promise.reject(new Error('Uploading pictures needs the database. Open the page with ?backend=supabase and sign in, or paste a picture address.')),
    listMedia: () => Promise.resolve([]),
  };

  // supabase-js v2 (UMD build, global `supabase`), loaded only when this backend is used
  let clientP = null;
  const client = () => clientP || (clientP = new Promise((resolve, reject) => {
    if (window.supabase && window.supabase.createClient) return resolve(window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey));
    const s = document.createElement('script');
    s.src = SB_SRC; s.integrity = SB_SRI; s.crossOrigin = 'anonymous';
    s.onload = () => resolve(window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey));
    s.onerror = () => { clientP = null; reject(new Error('Could not load supabase-js from jsDelivr')); };
    document.head.appendChild(s);
  }));
  const ok = ({ data, error }) => { if (error) throw new Error(error.message || String(error)); return data; };
  const draftOk = ({ data, error }) => {   // #128: a draft conflict carries who saved and the version they left
    if (!error) return data;
    const e = new Error(error.message || String(error)); e.code = error.code;
    if (error.code === '40001') { try { e.conflict = JSON.parse(error.details || '{}'); } catch (x) { e.conflict = {}; } }
    throw e;
  };
  const db = async (fn) => fn(await client());
  // "View as student" (#126, staff on student pages): page data comes from a second client that never reads the saved
  // sign-in, so row level security answers exactly as it does for a student. Sign-in, profile and saving keep the real one.
  // Caleb, Dec 20, 2026: opening a slide in edit mode always leaves "View as student" (it used to stick and hide the slide)
  try { if (new URLSearchParams(location.search).get('mode') === 'edit') sessionStorage.removeItem('atlas-as-student'); } catch (e) { /* storage blocked */ }
  const AS_STUDENT = (() => { try { return !window.ATLAS_FORCE_BACKEND && sessionStorage.getItem('atlas-as-student') === '1'; } catch (e) { return false; } })();
  let anonP = null;
  const anon = () => anonP || (anonP = client().then(() => window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'atlas-as-student' } })));
  const dbr = async (fn) => fn(await (AS_STUDENT ? anon() : client()));   // reads for the student pages
  const USER_DOMAIN = 'users.atlas.invalid', MEDIA = 'atlas-media';
  const loginEmail = login => { const v = String(login || '').trim().toLowerCase(); return v.includes('@') ? v : `${v}@${USER_DOMAIN}`; };

  const supa = {
    getSlide: id => dbr(c => c.rpc('atlas_get_slide', { p_id: id })).then(ok).then(d => {
      if (!d) throw new Error(`Slide '${id}' not found (or not visible yet)`);
      return d;
    }),
    listSlides: system => dbr(c => c.rpc('atlas_list_slides', { p_system: system })).then(ok).then(d => (d && d.slides) || []),
    // released: what students get (#121: the lecture's own release, else its week's switch; no week row = released).
    // Students only ever receive released lectures (row level security); staff get all, so pages can mark the rest.
    listLectures: system => dbr(async c => {
      const rows = ok(await c.from('atlas_lectures').select('academic_year, week, number, title, extra').eq('system_id', system).order('sort'));
      const w = await c.from('atlas_weeks').select('academic_year, week, released').eq('system_id', system);   // missing before the #121 migration
      const wk = {}; ((!w.error && w.data) || []).forEach(x => { wk[x.academic_year + '|' + x.week] = x.released; });
      return rows.map(l => { const x = l.extra || {}, own = x.release, k = wk[l.academic_year + '|' + l.week];
        return { week: l.week, number: l.number, title: l.title, type: x.type || 'lecture',
          released: own === 'released' ? true : own === 'held' ? false : k === undefined ? true : !!k }; });
    }),
    listSystems: async () => {
      const [systems, slides] = await Promise.all([
        dbr(c => c.from('atlas_systems').select('id, title, year, sort, intro, visible').order('sort')).then(ok),
        dbr(c => c.from('atlas_slides').select('system_id')).then(ok)]);   // row level security: students count visible slides only
      const live = new Set(slides.map(s => s.system_id));
      return systems.map(s => ({ ...s, live: live.has(s.id) }));
    },
    // step kinds and Basics need migration 20261209120000_atlas_module_kinds.sql; before it, the older columns are read
    listModules: system => dbr(async c => {
      let ih = 'intro_html, ';   // #105's migration; dropped again if the database does not have it yet
      const sel = steps => c.from('atlas_modules').select(`id, system_id, title, intro, ${ih}sort, visible, lecture:atlas_lectures(number, title), steps:atlas_module_steps(${steps})`)
        .eq('system_id', system).order('sort');
      let r = await sel('sort, kind, slide_id, region_key, note, data');
      if (r.error && /intro_html/.test(r.error.message || '')) { ih = ''; r = await sel('sort, kind, slide_id, region_key, note, data'); }
      if (r.error && /kind|data/.test(r.error.message || '')) r = await sel('sort, slide_id, region_key, note');
      return ok(r).map(m => ({ ...m, collection: 'lecture', lecture: m.lecture ? m.lecture.number : null, lecture_title: m.lecture ? m.lecture.title : null,
        steps: (m.steps || []).map(step).sort(bySort) }));
    }),
    // Basics modules (collection 'basics'); before the migration, built from the basics topics as in files mode
    listBasics: () => dbr(async c => {
      const cols = 'id, slug, collection, title, intro, sort, visible, steps:atlas_module_steps(sort, kind, slide_id, region_key, note, data)';
      let r = await c.from('atlas_modules').select(cols.replace('intro,', 'intro, intro_html,')).eq('collection', 'basics').order('sort');
      if (r.error && /intro_html/.test(r.error.message || '')) r = await c.from('atlas_modules').select(cols).eq('collection', 'basics').order('sort');   // before #105's migration
      if (r.error && /collection|slug|kind|data/.test(r.error.message || '')) return (await supa.getContent('basics_topic')).map(basicsFromTopic);
      return ok(r).map(m => ({ ...m, system_id: null, lecture: null, steps: (m.steps || []).map(step).sort(bySort) }));
    }),
    // one module (atlas_get_module), same shape as listModules; null if it does not exist or is hidden from you
    getModule: id => dbr(c => c.rpc('atlas_get_module', { p_id: id })).then(ok).then(m => m && ({ id: m.id, system_id: m.system,
      collection: m.collection || 'lecture', slug: m.slug || null,
      lecture: m.lecture, lecture_title: m.lecture_title, title: m.title, intro: m.intro, intro_html: m.intro_html || null, sort: m.sort, visible: m.visible,
      steps: (m.steps || []).map(step) })),
    // #128 module drafts (staff only; the in-place module editor). Each write passes the draft version it started from; a
    // newer one throws an Error with conflict: { version, by, at } (SQLSTATE 40001) so the page can offer a choice.
    getModuleDraft: id => db(c => c.rpc('atlas_get_module_draft', { p_id: id })).then(draftOk),
    saveModuleDraft: (id, doc, version) => db(c => c.rpc('atlas_save_module_draft', { p_id: id || null, p_doc: doc, p_version: version | 0 })).then(draftOk),
    publishModule: (id, version, note, show) => db(c => c.rpc('atlas_publish_module',
      { p_id: id, p_version: version | 0, p_note: note || null, p_show: show == null ? null : !!show })).then(draftOk),
    discardModuleDraft: (id, version) => db(c => c.rpc('atlas_discard_draft', { p_id: id, p_version: version | 0 })).then(draftOk),
    touchModuleDraft: id => db(c => c.rpc('atlas_touch_draft', { p_id: id })).then(draftOk),
    getSystem: id => dbr(c => c.from('atlas_systems').select('id, title, year, sort, intro, visible').eq('id', id).maybeSingle()).then(ok),
    getContent: kind => dbr(c => c.from('atlas_content').select('data, visible').eq('kind', kind).order('sort')).then(ok)
      .then(rows => rows.map(r => (r.visible === false ? { ...r.data, visible: false } : r.data))),   // hidden rows reach staff only
    // ai_drafts are read-only extras from atlas_get_slide; if one rides along in a save, the database keeps it as a
    // frozen copy that hides the live draft list (the Dec 2026 marrow core bug), so every save drops them here.
    saveSlide: (doc, note) => db(c => c.rpc('atlas_save_slide', { p_doc: Object.assign({}, doc, {
      regions: (doc.regions || []).map(r => { if (!r || typeof r !== 'object' || !('ai_drafts' in r)) return r; const o = Object.assign({}, r); delete o.ai_drafts; return o; }) }),
      p_note: note || null })).then(ok),
    // accept ('accepted', as the spot or as one more example) or reject an AI draft shape; returns the slide (editors)
    setDraftStatus: (shapeId, status, asExample) => db(c => c.rpc('atlas_set_draft_status',
      { p_shape: shapeId, p_status: status, p_as_example: asExample !== false })).then(ok),
    // add model outlines as AI drafts (atlas_import_drafts, editors): items [{slide, region, outline, box?, confidence?, model?, units?}];
    // returns {added, replaced, skipped, reasons, skips}. replace: first drop waiting drafts from the same model on those structures
    importDrafts: (items, model, replace) => db(c => c.rpc('atlas_import_drafts',
      { p_items: items, p_model: model || null, p_replace: !!replace })).then(ok),
    session: () => db(c => c.auth.getSession()).then(ok).then(d => d.session),
    // the signed-in person's atlas_profiles row ({ user_id, email, display_name, role, username, must_change_password }), or null
    profile: async () => {
      const s = await supa.session(); if (!s) return null;
      const get = cols => db(c => c.from('atlas_profiles').select(cols).eq('user_id', s.user.id).maybeSingle());
      let r = await get('user_id, email, display_name, role, username, must_change_password');
      if (r.error && /username|must_change_password/.test(r.error.message || '')) r = await get('user_id, email, display_name, role');   // before the passwords migration
      return ok(r);
    },
    client: () => client(),   // the supabase-js client, for the admin pages
    // username (or email, if it has an @) and password; usernames sign in as <username>@users.atlas.invalid
    signIn: (login, password) => db(c => c.auth.signInWithPassword({ email: loginEmail(login), password })).then(ok),
    // the signed-in person's own new password, then clear must_change_password
    changePassword: password => db(async c => {
      ok(await c.auth.updateUser({ password }));
      ok(await c.rpc('atlas_password_changed'));
    }),
    // admins: the atlas-users Edge Function (list, create, reset_password, set_role, remove); returns its JSON
    manageUsers: (action, body) => db(async c => {
      const { data, error } = await c.functions.invoke('atlas-users', { body: { action, ...(body || {}) } });
      if (!error) return data;
      let msg = error.message || String(error);
      try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e) { /* not our JSON: keep the client's message */ }
      if (/Failed to send a request/i.test(msg)) msg = 'Could not reach the atlas-users function (is it deployed, and is this site allowed?)';
      throw new Error(msg);
    }),
    signOut: () => db(c => c.auth.signOut()).then(r => { if (r && r.error) throw new Error(r.error.message); }),
    // pictures for module text (#105): bucket atlas-media, path modules/<module id>/<file>; editors only. Returns the public address.
    uploadMedia: (file, path) => db(async c => {
      if (!file || !/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type || '')) throw new Error('Only pictures can be uploaded (PNG, JPEG, WebP, GIF or AVIF).');
      if (file.size > 10 * 1024 * 1024) throw new Error('That picture is over 10 MB. Make it smaller first.');
      if (!/^modules\/[^/]+\/[^/]+$/.test(path || '')) throw new Error('A picture goes under modules/<module id>/<file name>.');
      ok(await c.storage.from(MEDIA).upload(path, file, { contentType: file.type, upsert: false, cacheControl: '31536000' }));
      return c.storage.from(MEDIA).getPublicUrl(path).data.publicUrl;
    }),
    // the pictures already uploaded under a folder (newest first): [{ name, path, url, size, at }]
    listMedia: prefix => db(async c => (ok(await c.storage.from(MEDIA).list(prefix, { limit: 200, sortBy: { column: 'created_at', order: 'desc' } })) || [])
      .filter(f => f.id && f.name !== '.emptyFolderPlaceholder').map(f => ({ name: f.name, path: `${prefix}/${f.name}`, size: (f.metadata || {}).size || null,
        at: f.created_at || null, url: c.storage.from(MEDIA).getPublicUrl(`${prefix}/${f.name}`).data.publicUrl }))),
  };

  let backend = CFG.backend === 'supabase' ? 'supabase' : 'files';
  if (backend === 'supabase' && !(CFG.supabaseUrl && CFG.supabaseKey)) {
    console.warn('Atlas: backend=supabase but wireframe/atlas-config.js has no supabaseUrl/supabaseKey; reading files instead.');
    backend = 'files';
  }
  // Shared by both backends. listQuiz: the quiz items students see on a slide (a slide document or its id); an item
  // with "visible": false stays out. In the database, row level security already drops hidden items for students.
  const B = backend === 'supabase' ? supa : files;
  const listQuiz = async slide => {
    const s = typeof slide === 'string' ? await B.getSlide(slide) : slide;
    return ((s && s.quiz) || []).filter(q => q && q.visible !== false);
  };
  // Plain text (module intros, notes, system intros) to HTML paragraphs: escaped, a blank line starts a new paragraph.
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const paragraphs = t => String(t || '').trim().split(/\n\s*\n/).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  // a made-up sign-in address shows as its username ('thirth@users.atlas.invalid' -> 'thirth')
  const shownName = email => String(email || '').replace(/@users\.atlas\.invalid$/i, '');
  // Reading text (module reading steps): paragraphs as above, plus **bold** and *italic*. Nothing else becomes markup.
  const richText = t => paragraphs(t).replace(/\*\*([^*\n][^*]*?)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, '$1<i>$2</i>');
  // a Basics module by its topic id (module.html?basics=he)
  const getBasics = slug => B.listBasics().then(l => l.find(m => m.slug === slug) || null);

  // Staff on student pages: the signed-in person's profile (any role), or null. Students pay nothing for this: files mode
  // and browsers with no saved sign-in (supabase-js keeps it in localStorage as sb-<project>-auth-token) answer null at once,
  // without loading supabase-js or asking the database. When it is staff, student pages load staff-edit.js (Edit pencils,
  // "hidden from students" labels); see docs/backend.md, "Page mapping".
  const signInHint = () => { try { return Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k)); } catch (e) { return false; } };
  let staffP = null;
  const staff = () => staffP || (staffP = backend !== 'supabase' || !signInHint() ? Promise.resolve(null)
    : supa.profile().then(p => (p && p.role ? p : null)).catch(() => null));
  if (backend === 'supabase' && !window.ATLAS_FORCE_BACKEND && /\/wireframe\//.test(location.pathname) && signInHint()) {
    staff().then(p => { if (!p || window.AtlasEdit) return;
      const s = document.createElement('script'); s.src = 'staff-edit.js'; document.head.appendChild(s);
      const n = document.createElement('script'); n.src = 'claude-notes.js?v=206'; document.head.appendChild(n); });   // Notes for Claude tab (staff only)
  }
  // One note into the staff-only 'Notes for Claude' list (atlas_task_comments), in the form claude-notes.js reads.
  const noteForClaude = async ({ title, url, text }) => {
    if (backend !== 'supabase') throw new Error('Notes live in the database.');
    const p = await supa.profile(); if (!p) throw new Error('Sign in first.');
    const c = await client(), t = ok(await c.from('atlas_tasks').select('id').eq('title', 'Notes for Claude').order('created_at').limit(1))[0];
    if (!t) throw new Error('The Notes for Claude list is missing.');
    const body = `[page] ${String(title || '').replace(/[|\n]/g, ' ').slice(0, 160)} | ${url}\n${String(text).split(String.fromCharCode(8212)).join(', ')}`.slice(0, 4000);
    return ok(await c.from('atlas_task_comments').insert({ task_id: t.id, author: p.user_id || p.id, body }).select('id'))[0];
  };
  window.Atlas = { backend, noteForClaude, asStudent: backend === 'supabase' && AS_STUDENT, ...B, listQuiz, paragraphs, richText, esc, shownName, getBasics, staff };
})();
