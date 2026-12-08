// The in-place module editor (admin/module-edit.html?id=<module>&step=<n>, #132). The faculty frame around the real student
// module: wireframe/module-render.js draws it exactly as students get it (editing: true keeps every step), then
// module-edit-kinds.js and module-edit-terms.js make each step editable where it stands. Plan: docs/inplace-editing.md.
// Saving: the whole module goes to atlas_save_module_draft (Save, Cmd+S, and 2 s after the last change), which only faculty
// read. "Visible to students" and "Publish changes" put the saved draft live with atlas_publish_module after a checklist.
// Each write carries the draft version it started from; a newer one (someone else saved) opens the conflict dialog.
// Reviewers see the same page read-only: no toolbars, no saving, no heartbeat.
Admin.moduleEdit = (() => {
  const { $, esc, icons, ok, say, inline } = Admin;
  const Q = new URLSearchParams(location.search);
  const AUTOSAVE = 2000, BEAT = 30000;
  let G = null, ED = false, kit = null, id = null, info = null, doc = null, pub = null, version = 0, problems = [];
  let slides = [], lectures = [], byId = {}, view = null, cur = 0, timer = 0, saving = false, again = false, savedAt = null, sortOut = null;
  const clone = x => JSON.parse(JSON.stringify(x));
  const K = () => Admin.meKinds;

  // ---- the module document (the shape atlas_save_module_draft takes) ----
  const stepOf = st => ({ kind: st.kind || 'slide', slide: st.slide || null, region: st.region || null, note: st.note || null, data: st.data == null ? null : st.data });
  const norm = d => ({ id: d.id || null, collection: d.collection || 'lecture', slug: d.slug || null, system: d.system || null, lecture_id: d.lecture_id || null,
    title: d.title || '', intro: d.intro || null, intro_html: d.intro_html || null, steps: (d.steps || []).map(stepOf) });
  const canon = d => JSON.stringify(norm(d));
  const changed = () => !!(doc && pub && canon(doc) !== canon(pub));
  const basics = () => doc && doc.collection === 'basics';
  // what the renderer takes (Atlas.getModule's shape)
  function toM(d){
    const l = lectures.find(x => x.id === d.lecture_id);
    return { id: d.id, collection: d.collection, slug: d.slug, title: d.title || 'Untitled module', intro: d.intro, intro_html: d.intro_html,
      lecture: l ? l.number : null, lecture_title: l ? l.title : null, visible: !!(info && info.visible),
      steps: d.steps.map((st, i) => ({ sort: i + 1, kind: st.kind, slide_id: st.slide || null, region_key: st.region || null, note: st.note || null, data: st.data || null })) };
  }
  // slide documents for slide and guided steps (staff read hidden slides too; ai_drafts are never drawn)
  async function slideDocs(){
    const want = [...new Set(doc.steps.filter(st => st.kind === 'slide' || st.kind === 'guided').map(st => st.slide).filter(s => s && !(s in byId)))];
    await Promise.all(want.map(s => Atlas.getSlide(s).then(d => { byId[s] = d; }, () => { byId[s] = null; })));
  }
  const shownSlides = () => Object.fromEntries(Object.entries(byId).filter(([, s]) => s));

  // ---- drawing: the student view, then the editing layer on the step on screen ----
  async function render(at){
    await slideDocs();
    const m = toM(doc), l = lectures.find(x => x.id === doc.lecture_id);
    view = ModuleRender.create($('mod'), { M: m, byId: shownSlides(), L: [0, l ? l.number : '', l ? l.title : ''], LEC: l ? l.number : null, SUPA: true,
      pkey: 'edit:' + id, persist: false, editing: true, onRendered: decorate });
    view.go(Math.max(0, Math.min(at == null ? cur : at, view.steps.length - 1)));
  }
  const total = () => view ? view.steps.length : 0;
  const isSection = i => i >= 1 && i <= doc.steps.length;   // 0 is the intro, the last (lecture modules) the quiz
  function decorate(st, i, root){
    cur = i;
    try { K().decorate(st, i, root, CTX); } catch (e) { console.error(e); say('Could not make this step editable: ' + e.message, 'err'); }
    outline(); tools(); icons();
  }

  // ---- the outline on the left: the sections in order, drag to reorder, + Add section ----
  function outline(){
    const nav = $('outline'), steps = view ? view.steps : [];
    const warn = i => { const p = problems.find(x => x.step === i); return p ? ` <span class="me-dot bad" title="${esc(p.message)}"></span>` : ''; };
    nav.innerHTML = `<ol>${steps.map((s, i) => { const sec = isSection(i), k = sec ? doc.steps[i - 1].kind : s.kind;
      return `<li class="${i === cur ? 'on' : ''}${sec ? ' sec' : ''}" data-i="${i}">${sec && ED ? '<span class="handle" title="Drag to reorder" aria-hidden="true"><i data-lucide="grip-vertical"></i></span>' : '<span class="handle off"></span>'}
        <button type="button" class="me-go"><span class="me-k">${esc(K().label(k))}</span><span class="me-n">${K().name(sec ? doc.steps[i - 1] : { kind: k }, byId, doc)}</span></button>${sec ? warn(i) : ''}</li>`; }).join('')}</ol>
      ${ED ? '<button type="button" class="btn sm me-add" id="addBtn"><i data-lucide="plus"></i>Add section</button>' : ''}`;
    nav.querySelectorAll('.me-go').forEach(b => b.onclick = () => view.go(+b.closest('li').dataset.i));
    if ($('addBtn')) $('addBtn').onclick = () => choose(Math.min(Math.max(cur, 0), doc.steps.length));
    if (sortOut) sortOut.destroy();
    sortOut = ED && window.Sortable ? new Sortable(nav.querySelector('ol'), { handle: '.handle:not(.off)', draggable: 'li.sec', animation: 120,
      onEnd: e => { if (e.oldIndex === e.newIndex) return; const a = e.oldIndex - 1, b = e.newIndex - 1;   // list positions include the intro
        const [x] = doc.steps.splice(a, 1); doc.steps.splice(Math.max(0, Math.min(doc.steps.length, b)), 0, x); edited(true, b + 1); } }) : null;
  }
  // the section's own toolbar (top right of the step): move, duplicate, delete, add after
  function tools(){
    const t = $('tools'), i = cur, sec = isSection(i);
    if (!ED) { t.innerHTML = ''; return; }
    t.innerHTML = (sec ? `<button type="button" class="btn sm icon" data-t="up" title="Move up"${i <= 1 ? ' disabled' : ''}><i data-lucide="arrow-up"></i><span class="sr">Move up</span></button>
      <button type="button" class="btn sm icon" data-t="down" title="Move down"${i >= doc.steps.length ? ' disabled' : ''}><i data-lucide="arrow-down"></i><span class="sr">Move down</span></button>
      <button type="button" class="btn sm icon" data-t="dup" title="Duplicate"><i data-lucide="copy"></i><span class="sr">Duplicate</span></button>
      <button type="button" class="btn sm icon danger" data-t="del" title="Delete this section"><i data-lucide="trash-2"></i><span class="sr">Delete this section</span></button>` : '')
      + (basics() || i < total() - 1 ? `<button type="button" class="btn sm" data-t="add"><i data-lucide="plus"></i>Add after</button>` : '');
    t.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
      const k = b.dataset.t, a = i - 1;
      if (k === 'add') return choose(Math.min(i, doc.steps.length));
      if (k === 'up' && a > 0) { [doc.steps[a - 1], doc.steps[a]] = [doc.steps[a], doc.steps[a - 1]]; return edited(true, i - 1); }
      if (k === 'down' && a < doc.steps.length - 1) { [doc.steps[a + 1], doc.steps[a]] = [doc.steps[a], doc.steps[a + 1]]; return edited(true, i + 1); }
      if (k === 'dup') { doc.steps.splice(a + 1, 0, clone(doc.steps[a])); return edited(true, i + 1); }
      if (k === 'del') {
        const gone = doc.steps.splice(a, 1)[0]; edited(true, Math.min(i, doc.steps.length));
        undoToast(`Deleted "${K().plain(gone, byId)}".`, () => { doc.steps.splice(a, 0, gone); edited(true, i); });
      }
    });
  }
  function undoToast(text, undo){
    say(text, 'ok'); const m = $('msg'), b = document.createElement('button');
    b.type = 'button'; b.className = 'btn sm'; b.textContent = 'Undo'; b.style.marginLeft = '10px';
    b.onclick = () => { undo(); say('Put back.', 'ok'); }; m.append(b);
    setTimeout(() => { if (b.isConnected) b.remove(); }, 10000);
  }
  // "Add section": the six kinds; the new one goes after position `after` (0 = first) and opens
  function choose(after){
    const dlg = $('chooser');
    dlg.querySelector('.tiles').innerHTML = Object.entries(K().KINDS).map(([k, x]) => `<button type="button" class="tile" data-kind="${k}">
      <span class="tico" aria-hidden="true"><i data-lucide="${x[1]}"></i></span><b>${x[0]}</b><span>${x[2]}</span></button>`).join('');
    dlg.querySelectorAll('.tile').forEach(b => b.onclick = () => { dlg.close(); doc.steps.splice(after, 0, K().blank(b.dataset.kind, doc.steps, after)); edited(true, after + 1); });
    dlg.querySelector('[data-act="cancel"]').onclick = () => dlg.close();
    icons(); dlg.showModal();
  }

  // ---- changes and saving ----
  // every edit lands here: structural ones (add, move, delete, a new slide) redraw the student view at step `at`
  function edited(structural, at){
    if (!ED) return;
    kit.set(true); status();
    clearTimeout(timer); timer = setTimeout(() => kit.run(), AUTOSAVE);
    if (structural) render(at);
    else if (!edited.q) { edited.q = true; requestAnimationFrame(() => { edited.q = false; outline(); icons(); }); }   // names in the outline follow the typing
  }
  async function save(){
    if (!ED) return;
    clearTimeout(timer);
    if (saving) { again = true; return; }
    saving = true; saved('Saving...');
    const snap = norm(doc), text = JSON.stringify(snap);
    try {
      const r = await Atlas.saveModuleDraft(id, snap, version);
      version = r.version; problems = r.problems || []; savedAt = new Date();
      if (canon(doc) === text) kit.set(false);
      saved(); outline(); status();
    } catch (e) {
      if (e.conflict) conflict(e.conflict, snap);
      else saved('Not saved: ' + e.message, 'err');
    } finally {
      saving = false;
      if (again) { again = false; if (kit.dirty) save(); }
    }
  }
  function saved(text, kind){
    const el = $('saved');
    if (text) { el.textContent = text; el.className = 'me-saved ' + (kind || ''); return; }
    el.className = 'me-saved';
    el.textContent = savedAt ? `Saved ${savedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : info && info.updated_at ? `Draft saved ${Admin.when(info.updated_at)}${info.updated_by ? ' by ' + info.updated_by : ''}` : '';
  }
  // the chip, the switch and which buttons show
  function status(){
    const never = !info.published_at, vis = !!info.visible, ch = changed();
    const [cls, text] = never ? ['never', 'Never published, hidden from students'] : ch ? ['draft', vis ? 'Draft, not published yet' : 'Hidden from students, draft saved']
      : vis ? ['pub', 'Published'] : ['hid', 'Hidden from students'];
    $('status').className = 'me-status ' + cls; $('status').textContent = text;
    $('visSw').checked = vis; $('visSw').disabled = !ED;
    $('publishBtn').classList.toggle('hidden', !ED || !vis || !ch);
    $('discardBtn').classList.toggle('hidden', !ED || !ch || never);
    $('saveBtn').disabled = !ED || !kit.dirty;
  }

  // ---- publish, show, hide, discard ----
  // the checklist: red holds the publish (the database's own list, credits), amber only warns
  function checklist(){
    const red = [], amber = [];
    problems.forEach(p => red.push([p.step, p.message.replace(/^Step \d+:\s*/, '')]));
    doc.steps.forEach((st, i) => {
      const n = K().credits(st); if (n) red.push([i + 1, `${n === 1 ? 'A picture needs' : n + ' pictures need'} a credit (click the picture to add it).`]);
      const u = Admin.meTerms.unmarked(st, byId); if (u) amber.push([i + 1, `${u} linked ${u === 1 ? 'term points' : 'terms point'} at structures not marked on the slide yet. Students see plain text for ${u === 1 ? 'it' : 'them'}.`]);
      const s = (st.kind === 'slide' || st.kind === 'guided') && slides.find(x => x.id === st.slide);
      if (s && s.visible === false) amber.push([i + 1, `Slide "${s.title || s.id}" is hidden, so students do not see this section until it is shown.`]);
    });
    if (!doc.steps.length) amber.push([null, 'This module has no sections yet. Students see only its intro' + (basics() ? '.' : ' and the quiz.')]);
    return { red, amber };
  }
  async function publish(show){
    if (kit.dirty) await save();
    if (kit.dirty) return;   // the save failed or was refused; its message is on the bar
    const never = !info.published_at, dlg = $('publish'), { red, amber } = checklist(), name = esc(doc.title || 'this module');
    $('pubTitle').textContent = show ? 'Show this module to students?' : 'Publish your changes?';
    $('pubLede').innerHTML = (show ? `<b class="me-strong">Students will see "${name}"${never ? ' for the first time' : ''}.</b> ` : `Students will see the saved version of "${name}". `)
      + (never ? 'Every publish is kept in Recent changes, so it can be restored.' : 'The version students see now stays in Recent changes, so it can be restored.');
    const row = (cls, [n, t]) => `<li class="${cls}"><span class="me-dot ${cls}"></span><span>${n ? `<b>${esc(K().plain(doc.steps[n - 1], byId))}</b> (section ${n}): ` : ''}${esc(t)}</span>${n ? `<button type="button" class="btn sm quiet" data-go="${n}">Go to it</button>` : ''}</li>`;
    $('pubList').innerHTML = red.map(x => row('bad', x)).join('') + amber.map(x => row('warn', x)).join('')
      + (red.length ? '' : '<li class="ok"><span class="me-dot ok"></span><span>Ready: nothing holds this back.</span></li>');
    $('pubList').querySelectorAll('[data-go]').forEach(b => b.onclick = () => { dlg.close(); view.go(+b.dataset.go); });
    inline($('pubMsg'), red.length ? `Fix the ${red.length === 1 ? 'red item' : red.length + ' red items'} to publish.` : '', 'err');
    $('pubGo').disabled = !!red.length; $('pubGo').querySelector('span').textContent = show ? 'Publish and show' : 'Publish changes';
    $('pubNote').value = '';
    dlg.querySelectorAll('[data-act="cancel"]').forEach(b => b.onclick = () => dlg.close());
    $('pubGo').onclick = async () => {
      $('pubGo').disabled = true; inline($('pubMsg'), 'Publishing...', '');
      try {
        const r = await Atlas.publishModule(id, version, $('pubNote').value.trim(), show ? true : null);
        dlg.close(); await reload(true);
        say(show ? `Students can now see ${doc.title}.` : `Published. Students now see the saved version of ${doc.title}.`, 'ok');
        return r;
      } catch (e) {
        $('pubGo').disabled = false;
        if (e.conflict) { dlg.close(); conflict(e.conflict, norm(doc)); } else inline($('pubMsg'), e.message);
      }
    };
    icons(); dlg.showModal();
  }
  async function visToggle(){
    const on = $('visSw').checked; $('visSw').checked = !on;   // stays as it was until it worked
    try {
      if (on && (!info.published_at || changed() || kit.dirty)) return publish(true);
      await Atlas.publishModule(id, version, null, on);
      info.visible = on; status(); say(on ? `Students can now see ${doc.title}.` : `Hidden from students: ${doc.title}.`, 'ok');
    } catch (e) { if (e.conflict) conflict(e.conflict, norm(doc)); else say('Could not change visibility: ' + e.message, 'err'); }
  }
  async function discard(){
    if (!confirm('Throw away the draft and go back to the version students see?')) return;
    try {
      clearTimeout(timer); const r = await Atlas.discardModuleDraft(id, version); version = r.version;
      kit.set(false); await reload(true); say('Draft discarded. This is the version students see.', 'ok');
    } catch (e) { if (e.conflict) conflict(e.conflict, norm(doc)); else say('Could not discard: ' + e.message, 'err'); }
  }
  // someone else saved after this page loaded: load theirs (mine kept in this tab), or save mine over it
  function conflict(c, mine){
    const dlg = $('conflict'), when = c.at ? new Date(c.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'just now';
    $('cfText').textContent = `${c.by || 'Someone'} saved this module at ${when}, after you opened it. Load their version (yours is kept in this tab, so you can put it back), or save yours over theirs.`;
    $('cfTheirs').onclick = async () => { dlg.close();
      try { sessionStorage.setItem('atlas-mine:' + id, JSON.stringify(mine)); } catch (e) { /* storage blocked */ }
      kit.set(false); await reload(true); mineBanner(); };
    $('cfMine').onclick = () => { dlg.close(); version = c.version | 0; kit.set(true); save(); };
    if (!dlg.open) dlg.showModal();
  }
  function mineBanner(){
    let m = null; try { m = JSON.parse(sessionStorage.getItem('atlas-mine:' + id) || 'null'); } catch (e) { m = null; }
    const b = $('mine'); b.classList.toggle('hidden', !m || !ED); if (!m || !ED) return;
    b.innerHTML = `<span>Your earlier version is kept in this tab.</span><button type="button" class="btn sm" data-x="put">Put mine back</button><button type="button" class="btn sm quiet" data-x="drop">Forget it</button>`;
    b.querySelector('[data-x="put"]').onclick = () => { doc = m; sessionStorage.removeItem('atlas-mine:' + id); b.classList.add('hidden'); edited(true, cur); };
    b.querySelector('[data-x="drop"]').onclick = () => { sessionStorage.removeItem('atlas-mine:' + id); b.classList.add('hidden'); };
  }
  // the heartbeat: who else is editing, and whether a newer draft was saved meanwhile
  async function beat(){
    if (!ED || document.hidden) return;
    try {
      const r = await Atlas.touchModuleDraft(id), o = $('others');
      o.classList.toggle('hidden', !r.editing_by);
      if (r.editing_by) o.textContent = `${r.editing_by} is also editing this module. Saves are checked against each other, so nothing is overwritten without asking.`;
      if (r.version !== version && !saving && !kit.dirty) { o.classList.remove('hidden');
        o.innerHTML = `${esc(r.editing_by || 'Someone')} saved a newer version. <button type="button" class="btn sm">Load it</button>`;
        o.querySelector('button').onclick = () => reload(true); }
    } catch (e) { /* the next beat tries again */ }
  }

  // ---- loading ----
  async function reload(redraw){
    info = await Atlas.getModuleDraft(id);
    pub = norm({ ...info.published, lecture_id: info.published.lecture_id, steps: (info.published.steps || []) });
    doc = clone(norm(info.draft ? { ...info.draft, id } : pub));   // a copy: editing must never touch the published version
    version = info.version | 0; problems = info.problems || []; savedAt = null;
    fields(); status(); saved();
    if (redraw) await render(cur);
  }
  // the settings drawer and the page words follow the document
  function fields(){
    $('fTitle').value = doc.title || ''; $('fSlug').value = doc.slug || '';
    $('fLecWrap').classList.toggle('hidden', basics()); $('fSlugWrap').classList.toggle('hidden', !basics());
    $('fLecture').innerHTML = '<option value="">(no lecture)</option>' + lectures.map(l =>
      `<option value="${esc(l.id)}"${l.id === doc.lecture_id ? ' selected' : ''}>${esc(l.number)} ${esc(l.title)}${l.academic_year ? ' (' + esc(l.academic_year) + ')' : ''}</option>`).join('');
    $('crumb').textContent = doc.title || 'Module';
    document.title = `${doc.title || 'Module'}, edit module, Histology Atlas admin`;
    $('crumbList').textContent = basics() ? 'Basics' : 'Lectures and modules';
    $('crumbList').href = basics() ? 'modules.html?collection=basics' : `modules.html?system=${encodeURIComponent(doc.system || '')}`;
    $('stuLink').href = '../wireframe/' + (basics() ? `module.html?basics=${encodeURIComponent(doc.slug || '')}` : `module.html?module=${encodeURIComponent(id)}`) + '&backend=supabase';
  }

  // ---- pictures: upload (big ones shrink to 2400 px wide first) and the module's Media drawer ----
  async function shrink(file){
    if (!/^image\/(png|jpeg|webp|avif)$/.test(file.type)) return file;
    let bm; try { bm = await createImageBitmap(file); } catch (e) { return file; }
    if (bm.width <= 2400) { bm.close(); return file; }
    const c = document.createElement('canvas'); c.width = 2400; c.height = Math.round(bm.height * 2400 / bm.width);
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); bm.close();
    const blob = await new Promise(res => c.toBlob(b => res(b && b.type === 'image/webp' ? b : null), 'image/webp', 0.88))
      || await new Promise(res => c.toBlob(res, 'image/jpeg', 0.88));
    return new File([blob], file.name.replace(/\.[a-z0-9]+$/i, '') + (blob.type === 'image/webp' ? '.webp' : '.jpg'), { type: blob.type });
  }
  async function upload(file){
    if (!/^image\//.test(file.type || '')) throw new Error('That file is not a picture.');
    const f = await shrink(file), base = f.name.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'picture';
    return Atlas.uploadMedia(f, `modules/${id}/${Date.now().toString(36)}-${base}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`);
  }
  // insert(url): into the rich text last written in, else into the picture being edited (CTX.pictureTarget)
  async function media(){
    const dlg = $('media'), prefix = `modules/${id}`;
    dlg.querySelector('[data-act="close"]').onclick = () => dlg.close();
    $('mediaUp').disabled = !ED; $('mediaUp').onclick = () => $('mediaFile').click();
    const list = async () => {
      const ul = $('mediaList'); ul.innerHTML = '<li class="empty">Loading...</li>';
      try {
        const l = await Atlas.listMedia(prefix);
        ul.innerHTML = l.length ? l.map(m => `<li><button type="button" data-url="${esc(m.url)}" title="Insert ${esc(m.name)}"><img src="${esc(m.url)}" alt="" loading="lazy">
          <span>${esc(m.name)}</span></button></li>`).join('') : '<li class="empty">No pictures uploaded for this module yet.</li>';
        ul.querySelectorAll('button[data-url]').forEach(b => b.onclick = () => { dlg.close(); insertPicture(b.dataset.url); });
      } catch (e) { ul.innerHTML = `<li class="empty">Could not list the pictures: ${esc(e.message)}</li>`; }
    };
    $('mediaFile').onchange = async () => { const l = [...$('mediaFile').files]; $('mediaFile').value = '';
      for (const f of l) { inline($('mediaMsg'), `Uploading ${f.name}...`, ''); try { await upload(f); inline($('mediaMsg'), `Uploaded ${f.name}.`, 'ok'); }
        catch (e) { inline($('mediaMsg'), 'Could not upload: ' + e.message); } }
      list(); };
    if (!dlg.open) dlg.showModal();
    await list();
  }
  function insertPicture(url){
    const r = window.RichEditor && RichEditor.active;
    if (r && document.body.contains(r.host)) { r.insertImage({ src: url }); return; }
    if (CTX.pictureTarget) { CTX.pictureTarget(url); return; }
    say('Click into a text (or open a picture) first, then pick the picture.', 'warn');
  }

  // ---- settings drawer, delete ----
  function settings(){
    const dlg = $('settings');
    dlg.querySelector('[data-act="close"]').onclick = () => dlg.close();
    dlg.onclose = () => render(cur);
    $('fTitle').oninput = () => { doc.title = $('fTitle').value.trim(); $('crumb').textContent = doc.title || 'Module'; edited(false); };
    $('fLecture').onchange = () => { doc.lecture_id = $('fLecture').value || null; edited(false); };
    $('fSlug').oninput = () => { doc.slug = $('fSlug').value.trim().toLowerCase(); edited(false); };
    $('mediaBtn').onclick = () => { dlg.close(); media(); };
    $('delBtn').onclick = del;
    if (!ED) Admin.readOnly(dlg);
    icons(); dlg.showModal();
  }
  async function del(){
    if (!confirm(`Delete the module "${doc.title}"? Its last version stays in Recent changes on the dashboard, where you can restore it.`)) return;
    try {
      const rows = ok(await G.c.from('atlas_modules').delete().eq('id', id).select('id'));
      if (!rows || !rows.length) throw new Error('nothing deleted (editors only)');
      kit.set(false); location.href = $('crumbList').href;
    } catch (e) { say('Could not delete: ' + e.message, 'err'); }
  }

  // what the per-kind editors get (module-edit-kinds.js, module-edit-terms.js)
  const CTX = {
    get ed(){ return ED; }, get doc(){ return doc; }, get slides(){ return slides; }, get byId(){ return byId; }, get profile(){ return G && G.profile; },
    get view(){ return view; }, get cur(){ return cur; }, lectures: () => lectures,
    step: i => doc.steps[i - 1], changed: () => edited(false), restructure: at => edited(true, at == null ? cur : at),
    upload, media, pictureTarget: null, settings,
    loadSlide: async sid => { if (!(sid in byId)) { try { byId[sid] = await Atlas.getSlide(sid); } catch (e) { byId[sid] = null; } } return byId[sid]; },
  };

  async function start(){
    G = await Admin.gate(); if (!G) return;
    ED = Admin.canEdit(G.profile);
    id = Q.get('id') || Q.get('module');
    if (!id) { say('No module named. Open one from Lectures and modules.', 'warn'); return; }
    kit = Admin.editKit({ save, button: $('saveBtn'), editable: ED });
    try { await reload(false); }
    catch (e) { say(/no module/i.test(e.message) ? `There is no module ${id}. It may have been deleted.` : 'Could not open the module: ' + e.message, 'err'); return; }
    $('app').classList.remove('hidden');
    if (!ED) say(Admin.ROLE_NOTE.reviewer + ' This is the draft faculty are working on.', 'warn');
    Admin.setBasics(basics()); if (!basics()) Admin.setSystem(doc.system);
    try {
      const sq = G.c.from('atlas_slides').select('id, system_id, title, visible, lectures, thumbnail, image:atlas_images(kind, file, status), regions:atlas_regions(key, label, sort)').order('id');
      const [s, l] = await Promise.all([(basics() ? sq : sq.eq('system_id', doc.system)).then(ok),
        basics() ? Promise.resolve([]) : G.c.from('atlas_lectures').select('id, academic_year, number, title, sort').eq('system_id', doc.system).order('sort').then(ok)]);
      slides = s || []; lectures = l || []; fields();
    } catch (e) { say('Could not load the slide list: ' + e.message, 'err'); }
    $('visSw').onchange = visToggle;
    $('publishBtn').onclick = () => publish(false);
    $('discardBtn').onclick = discard;
    $('settingsBtn').onclick = settings;
    if (!ED) $('bar').querySelectorAll('[data-edit]').forEach(b => b.classList.add('hidden'));
    await render(+Q.get('step') || 0);
    if (+Q.get('step') && +Q.get('step') > doc.steps.length) say(`This module has no section ${Q.get('step')} any more.`, 'warn');
    mineBanner();
    if (ED) { beat(); setInterval(beat, BEAT); }
    icons();
  }
  return { start, get doc(){ return doc; }, get version(){ return version; } };
})();
