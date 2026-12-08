// Module builder (admin/modules.html, #82). Two lists in one page: a system's lecture modules (?system=<id>) and the Basics
// topics (?collection=basics); ?id=<module id> (or ?module=) opens one module in whichever list it belongs to. A module has a
// title, an intro, a lecture (lecture modules) or a short id (Basics), and steps of four kinds (module-steps.js): reading,
// slide, picture and quick check, added with the "Add step" chooser, reordered by drag or "Move to". Saving goes through
// atlas_save_module, which checks every step by its kind and keeps a revision. Reviewers see everything read-only.
// #105: the intro, readings and check explanations use the rich editor (rich-editor.js); pictures upload to the atlas-media
// bucket (downscaled to 2400 px wide first) and the Media drawer lists them; a live student preview sits on the right
// (module-preview.js). Pictures without a credit warn on save and block "Shown to students".
// #116: guided slide sections and the review (module-steps.js, guided-editor.js); a broken linked term holds the save.
Admin.modules = (() => {
  const { $, esc, icons, ok, say, inline, visSwitch } = Admin, S = Admin.steps;
  const GRIP = '<span class="handle" title="Drag to reorder"><i data-lucide="grip-vertical"></i></span>';
  const Q = new URLSearchParams(location.search);
  let G = null, ED = false, kit = null, sys = '', coll = Q.get('collection') === 'basics' ? 'basics' : 'lecture';
  let weeks = {}, weeksOk = false, mods = [], slides = [], lectures = [], systems = [], cur = null, sortMods = null, sortSteps = null, introEd = null, introPending = null, sel = 0;
  const basics = () => coll === 'basics';
  const studentUrl = d => basics() ? `module.html?basics=${encodeURIComponent(d.slug || '')}` : `module.html?system=${encodeURIComponent(sys)}&module=${encodeURIComponent(d.id)}`;

  // ---- the page's words follow the list it shows ----
  function mode(){
    const b = basics();
    document.documentElement.dataset.sec = b ? 'content' : 'modules';
    const tile = document.querySelector('.ptile'); if (tile) tile.innerHTML = `<i data-lucide="${b ? 'book-open' : 'list-ordered'}"></i>`;
    $('pageTitle').textContent = b ? 'Basics' : 'Lectures and modules'; $('crumb').textContent = b ? 'Basics' : 'Lectures and modules';
    document.title = (b ? 'Basics' : 'Lectures and modules') + ', Histology Atlas admin';
    $('pageLede').textContent = b ? 'Each Basics topic is a short module: readings, pictures, slides and quick checks, in order. Students open them from Basics on the top bar. A topic shows only when it is shown.'
      : 'A module walks students through a lecture\'s slides, readings, pictures and quick checks, then ends with a quiz. Students see a module only when it is shown, and a slide step only when its slide is shown too.';
    $('sysBar').classList.toggle('hidden', b); $('lecList').classList.toggle('hidden', b);
    $('lecList').href = 'lectures.html?system=' + encodeURIComponent(sys);
    const cl = document.querySelector('#sysBar .count-line'); if (cl) cl.textContent = 'Lectures follow the calendar order. Open a module to edit it, or Create one for a lecture.';
    $('newLabel').textContent = b ? 'New topic' : 'New module';
    $('fLecWrap').classList.toggle('hidden', b); $('fSlugWrap').classList.toggle('hidden', !b);
    Admin.setBasics(b);
    if (b) Admin.showsOn([['Basics', 'basics.html']], 'basics.html');
    else { Admin.setSystem(sys); Admin.showsOn([['System page, Modules tab', `system.html?system=${sys}`], ['Module page', 'module.html']], `system.html?system=${sys}`); }
  }

  async function loadList(){
    const cols = 'id, system_id, lecture_id, title, sort, visible, steps:atlas_module_steps(slide_id)';   // #126: which slides, for the warning
    const [m, s, l] = await Promise.all([
      (basics() ? G.c.from('atlas_modules').select(cols + ', slug').eq('collection', 'basics') : G.c.from('atlas_modules').select(cols).eq('system_id', sys)).order('sort').then(ok),
      (basics() ? G.c.from('atlas_slides').select('id, title, visible, regions:atlas_regions(key, label, sort)')
        : G.c.from('atlas_slides').select('id, title, visible, lectures, regions:atlas_regions(key, label, sort)').eq('system_id', sys)).order('id').then(ok),
      basics() ? Promise.resolve([]) : G.c.from('atlas_lectures').select('id, academic_year, week, number, title, sort, extra').eq('system_id', sys).order('sort').then(ok)]);
    mods = m || []; slides = s || []; lectures = l || [];
    weeks = {}; weeksOk = false;
    if (!basics()) {   // week dates and release switches (#121 migration); without them no release badges
      const year = yearLectures().length ? yearLectures()[0].academic_year : '';
      const r = await G.c.from('atlas_weeks').select('week, label, start_date, released').eq('system_id', sys).eq('academic_year', year);
      if (!r.error) { weeksOk = true; (r.data || []).forEach(w => { weeks[w.week] = w; }); }
    }
    renderList();
  }
  // basics: one list, drag to reorder. Lectures (#124): every lecture of the newest year under the calendar's week headings,
  // in calendar order, each with its release badge and its module (or Create); modules with no lecture of that year last.
  const head = (text, extra = '') => `<li class="empty grp" style="min-height:0;padding:6px 12px;background:var(--paper-sunk);cursor:default"><span class="note grow"><b>${esc(text)}</b></span>${extra}</li>`;
  // #126: a shown module whose steps sit on hidden slides looks empty to students; say so
  const stepCount = m => (m.steps || []).length;
  function stepWarn(m){
    if (!m || !m.visible) return '';
    const st = m.steps || [], off = st.filter(x => x.slide_id && (slides.find(s => s.id === x.slide_id) || {}).visible === false);
    if (!off.length) return '';
    const names = [...new Set(off.map(x => { const s = slides.find(y => y.id === x.slide_id); return (s && s.title) || x.slide_id; }))];
    const q = names.map(x => `"${x}"`), list = q.length === 1 ? q[0] : q.slice(0, -1).join(', ') + ' and ' + q[q.length - 1];
    return `Students see ${st.length - off.length} of ${st.length} ${st.length === 1 ? 'step' : 'steps'}: ${q.length === 1 ? 'slide' : 'slides'} ${list} ${q.length === 1 ? 'is' : 'are'} hidden`;
  }
  function modRow(m, l){
    const n = stepCount(m), rel = l && relBadge(l), w = stepWarn(m);
    const note = (basics() ? esc(m.slug || '') : `${rel || ''}${m.visible ? 'Module shown' : 'Hidden draft'}, ${n} ${n === 1 ? 'step' : 'steps'}`)
      + (w ? `<span class="stepwarn" title="${esc(w)}" style="display:block;color:var(--danger);font-weight:600">${esc(w)}</span>` : '');
    return `<li data-id="${esc(m.id)}"${cur && cur.id === m.id ? ' class="on" aria-current="true"' : ''}>
      ${ED && basics() ? GRIP : ''}<span class="grow" title="${esc(m.title)}"><b>${l ? esc(l.number) + ' ' : ''}${esc(m.title)}</b><span class="note">${note}</span></span>
      ${visSwitch(m.visible, { disabled: !ED, short: true })}</li>`;
  }
  const lecRow = l => `<li class="nomod" data-lec="${esc(l.id)}" style="cursor:default"><span class="grow" title="${esc(l.title)}"><b>${esc(l.number)} ${esc(l.title)}</b>
      <span class="note">${relBadge(l)}No module yet${slidesOf(l).length ? `, ${slidesOf(l).length} tagged ${slidesOf(l).length === 1 ? 'slide' : 'slides'}` : ''}</span></span>
      ${ED ? `<button class="btn sm icon" data-act="create" title="Create: a hidden module from this lecture's tagged slides"><i data-lucide="plus"></i><span class="sr">Create a module for lecture ${esc(l.number)}</span></button>` : ''}</li>`;
  function relBadge(l){
    if (!weeksOk) return '';
    const st = Admin.calModel.state(Admin.calModel.fromRow(l), weeks);
    return `<span class="rel-${st}" style="font-weight:600;color:${st === 'released' ? 'var(--chip-released)' : st === 'held' ? 'var(--danger)' : 'var(--chip-draft)'}">${Admin.calModel.STATE_WORD[st]}</span> · `;
  }
  function renderList(){
    let html = '';
    if (basics()) html = mods.length ? mods.map(m => modRow(m, null)).join('') : '<li class="empty">No Basics topics yet.</li>';
    else {
      const sched = `<a class="btn sm" href="lectures.html?system=${encodeURIComponent(sys)}" title="The week by week calendar"><i data-lucide="calendar-days"></i>Edit schedule</a>`;
      const yl = yearLectures(), used = new Set();
      if (!yl.length) html = head('No lectures for this block yet') + `<li class="empty" style="display:block;cursor:default">
        <p class="note">Build the schedule first, then each lecture gets a row here.</p><p style="display:flex;flex-wrap:wrap;gap:6px">
        <a class="btn sm" href="lectures.html?system=${encodeURIComponent(sys)}&add=week"><i data-lucide="calendar-plus"></i>Add week</a>
        <a class="btn sm" href="lectures.html?system=${encodeURIComponent(sys)}&add=lecture"><i data-lucide="plus"></i>Add lecture</a>
        <a class="btn sm" href="lectures.html?system=${encodeURIComponent(sys)}&add=import"><i data-lucide="upload"></i>Import a schedule file</a></p></li>`;
      else html = head('', sched) + Admin.calModel.groups(yl, weeks).map(g => head(g.label) + g.cards.map(c => {
        const l = yl.find(x => x.id === c.id), mine = mods.filter(m => m.lecture_id === l.id);
        mine.forEach(m => used.add(m.id));
        return mine.length ? mine.map(m => modRow(m, l)).join('') : lecRow(l);
      }).join('')).join('');
      const loose = mods.filter(m => !used.has(m.id));
      html += head('Other modules for this block', ED ? `<button class="btn sm" data-act="newLoose" type="button"><i data-lucide="plus"></i>New module</button>` : '')
        + (loose.length ? loose.map(m => modRow(m, lectures.find(x => x.id === m.lecture_id))).join('') : '<li class="empty" style="min-height:0;cursor:default"><span class="note">None.</span></li>');
    }
    $('mods').innerHTML = html;
    $('mods').querySelectorAll('[data-act="create"]').forEach(b => b.onclick = () => createFor(b.closest('li').dataset.lec, b));
    $('mods').querySelectorAll('[data-act="newLoose"]').forEach(b => b.onclick = () => $('newMod').click());
    $('mods').querySelectorAll('li[data-id]').forEach(li => li.onclick = e => { if (!e.target.closest('label, .handle')) open(li.dataset.id); });
    $('mods').querySelectorAll('[data-act="visible"]').forEach(el => el.onchange = () => setVisible(el.closest('li').dataset.id, el.checked, el));
    if (sortMods) sortMods.destroy();
    sortMods = ED && basics() && window.Sortable ? new Sortable($('mods'), { handle: '.handle', draggable: 'li[data-id]', animation: 120, onEnd: reorder }) : null;
    icons();
  }
  // the newest academic year's lectures, and the slides tagged with a lecture's number
  const slidesOf = l => slides.filter(s => (s.lectures || []).includes(l.number));
  function yearLectures(){
    const year = lectures.reduce((y, l) => (l.academic_year > y ? l.academic_year : y), '');
    return lectures.filter(l => l.academic_year === year);
  }
  // "Create": a hidden module named after the lecture, one slide step per tagged slide (id order, as atlas_seed_modules)
  async function createFor(lecId, btn){
    if (!kit.confirmLeave()) return;
    const l = lectures.find(x => x.id === lecId); if (!l) return;
    btn.disabled = true;
    try {
      const doc = ok(await G.c.rpc('atlas_save_module', { p_doc: { system: sys, lecture_id: l.id, title: l.title, intro: '',
        steps: slidesOf(l).map(s => ({ kind: 'slide', slide: s.id })) }, p_note: 'created from the lecture list' }));
      kit.set(false); await loadList(); if (doc && doc.id) await open(doc.id);
      say(`Made a hidden module for lecture ${l.number}. Show it to students when it is ready.`, 'ok');
    } catch (e) { btn.disabled = false; say('Could not create the module: ' + e.message, 'err'); }
  }
  async function setVisible(id, on, el){
    try {
      if (on) {   // a credit on every picture before students see it (#105)
        const d = cur && cur.id === id ? readForm() : ok(await G.c.rpc('atlas_get_module', { p_id: id }));
        const n = d ? missing(d) : 0;
        if (n) throw new Error(`${n === 1 ? 'a picture still needs' : n + ' pictures still need'} a credit. Add ${n === 1 ? 'it' : 'them'} first (click the picture in the text).`);
      }
      const rows = ok(await G.c.from('atlas_modules').update({ visible: on }).eq('id', id).select('id, visible'));
      if (!rows || !rows.length) throw new Error('nothing changed (editors only)');
      mods.find(m => m.id === id).visible = on; renderList(); headState();
      say(`${on ? 'Students can now see' : 'Hidden from students:'} ${mods.find(m => m.id === id).title}.`, 'ok');
    } catch (e) { el.checked = !on; say('Could not change visibility: ' + e.message, 'err'); }
  }
  async function reorder(){
    const ids = [...$('mods').querySelectorAll('li[data-id]')].map(li => li.dataset.id);
    try {
      for (const [i, id] of ids.entries()) {
        const m = mods.find(x => x.id === id);
        if (m.sort !== i + 1) { ok(await G.c.from('atlas_modules').update({ sort: i + 1 }).eq('id', id).select('id')); m.sort = i + 1; }
      }
      mods.sort((a, b) => a.sort - b.sort); say('Order saved.', 'ok');
    } catch (e) { say('Could not save the order: ' + e.message, 'err'); await loadList(); }
  }

  // ---- the form ----
  const lectureOpts = sel => '<option value="">(no lecture)</option>' + lectures.map(l =>
    `<option value="${esc(l.id)}"${l.id === sel ? ' selected' : ''}>${esc(l.number)} ${esc(l.title)}${l.academic_year ? ' (' + esc(l.academic_year) + ')' : ''}</option>`).join('');
  const slideOpts = sel => '<option value="">Pick a slide</option>' + slides.map(s =>
    `<option value="${esc(s.id)}"${s.id === sel ? ' selected' : ''}>${esc(s.title || s.id)}${s.visible ? '' : ' (hidden)'}</option>`).join('')
    + (sel && !slides.some(s => s.id === sel) ? `<option value="${esc(sel)}" selected>${esc(sel)} (not in this list)</option>` : '');
  const regionOpts = (slide, sel) => {
    const s = slides.find(x => x.id === slide), rs = (s && s.regions || []).slice().sort((a, b) => a.sort - b.sort);
    const missing = sel && !rs.some(r => r.key === sel) ? `<option value="${esc(sel)}" selected>${esc(sel)} (not on this slide)</option>` : '';
    return '<option value="">(no structure)</option>' + missing + rs.map(r => `<option value="${esc(r.key)}"${r.key === sel ? ' selected' : ''}>${esc(r.label || r.key)}</option>`).join('');
  };
  const CTX = { slideOpts, regionOpts, get slides(){ return slides; }, get profile(){ return G && G.profile; }, get ed(){ return ED; }, upload: file => upload(file), media: () => media(), onRich: () => { Admin.preview.update(); clearTimeout(credits.t); credits.t = setTimeout(() => cur && credits(), 200); } };
  const blank = kind => ({ kind, data: kind === 'check' ? { type: 'mcq', choices: [] } : kind === 'guided' ? { terms: [] } : kind === 'review' ? { highlight: true, selftest: true, quiz: true } : {} });
  // "Move to" for keyboard users (WCAG dragging alternative): one menu per step, rebuilt whenever the order changes
  function moves(){
    const L = [...$('steps').children];
    L.forEach((li, i) => { const m = li.querySelector('[data-act="move"]'); if (!m) return;
      m.innerHTML = `<option value="">Move to...</option>` + L.map((_, j) => j === i ? '' : `<option value="${j}">Position ${j + 1}</option>`).join(''); });
  }
  // the header above the form: title, the module's own "Shown to students" switch, and why students see nothing yet
  function headState(){
    if (!cur) return;
    const m = cur.id ? mods.find(x => x.id === cur.id) : null, on = !!(m && m.visible);
    $('edTitle').textContent = cur.id ? (cur.title || 'Module') : basics() ? 'New Basics topic' : 'New module';
    $('fVisWrap').innerHTML = m ? visSwitch(on, { disabled: !ED, id: 'fVis' }) : '';
    if ($('fVis')) $('fVis').onchange = e => setVisible(cur.id, e.target.checked, e.target);
    const w = on ? stepWarn({ ...m, steps: [...$('steps').children].map(li => ({ slide_id: (li.querySelector('select[data-k="slide"]') || {}).value || null })) }) : '';
    $('hidBanner').classList.toggle('hidden', on && !w); Admin.preview.update();
    $('hidBanner').querySelector('span').textContent = w ? w + '. Show the slide, or students open an incomplete module.'
      : m ? 'Hidden: students cannot see any step until this module is shown.' : 'New modules start hidden. Show this one when it is ready.';
  }
  let listPref = false;
  function syncList(){
    const on = listPref && !!cur;
    $('ed').classList.toggle('list-off', on); $('listBtn').setAttribute('aria-pressed', String(on));
    $('listBtn').title = on ? 'Show the module list' : 'Hide the module list'; $('listBtn').querySelector('.sr').textContent = $('listBtn').title;
  }
  function fill(doc){
    cur = doc; syncList(); $('pickHint').classList.add('hidden'); $('fields').classList.remove('hidden');
    $('fTitle').value = doc.title || ''; $('fSlug').value = doc.slug || '';
    const ih = doc.intro_html || (doc.intro ? Atlas.paragraphs(doc.intro) : '');
    if (introEd) introEd.setHTML(ih); else introPending = ih;
    $('fSlug').readOnly = !!doc.id; $('fSlug').title = doc.id ? 'The short id is in links students may have saved; make a new topic to change it.' : '';
    $('fLecture').innerHTML = lectureOpts(doc.lecture_id);
    $('steps').innerHTML = (doc.steps || []).map(st => S.row({ ...st, kind: st.kind || 'slide' }, CTX)).join('');
    $('preview').classList.toggle('hidden', !doc.id); if (doc.id) $('preview').href = Admin.stu(studentUrl(doc));
    $('mAssign').innerHTML = doc.id && window.Tasks ? Tasks.button(G.profile, { link_kind: 'module', link_module: doc.id, link_label: doc.title }, `Review the module ${doc.title}`) : '';
    $('delMod').classList.toggle('hidden', !doc.id || !ED);
    if (doc.id) Admin.showsOn(basics() ? [['Basics', 'basics.html'], ['this topic', studentUrl(doc)]] : [['Module page', studentUrl(doc)], ['System page, Modules tab', `system.html?system=${sys}`]], studentUrl(doc));
    inline($('saveMsg'), ''); [...$('steps').children].forEach(wireStep); afterSteps(); renderList(); headState();
    $('mediaBtn').disabled = !doc.id; $('mediaBtn').title = doc.id ? 'Pictures uploaded for this module' : 'Save the module once to upload pictures';
    select(0, true); credits();
    if (!ED) Admin.readOnly($('form'));
    kit.set(!doc.id && ED);
  }
  const changed = () => { kit.set(true); Admin.preview.update(); };
  const introHtml = () => introEd ? introEd.getHTML() : introPending || '';
  // one row's own controls (they stay with the row when it moves)
  function wireStep(li){
    const sl = li.querySelector('select[data-k="slide"]');
    if (sl && li.dataset.kind === 'slide') sl.onchange = () => { li.querySelector('select[data-k="region"]').innerHTML = regionOpts(sl.value, ''); changed(); };   // guided steps: guided-editor.js
    li.querySelector('[data-act="rmStep"]').onclick = () => { li.remove(); afterSteps(); changed(); };
    li.querySelector('[data-act="ins"]').onclick = () => choose(li);
    const as = li.querySelector('[data-act="assignStep"]');   // #86: a task about this step (its number as saved)
    if (as) as.onclick = () => { if (!cur || !cur.id || !window.Tasks) { say('Save the module first, then assign a task about one of its steps.', 'warn'); return; }
      const n = [...$('steps').children].indexOf(li) + 1;
      if (kit.dirty) say('This module has unsaved changes. The task points at step ' + n + ' as it is saved now.', 'warn');
      Tasks.create({ link_kind: 'module', link_module: cur.id, link_step: n, link_label: `Step ${n}, ${cur.title}` }, { title: `Review step ${n} of ${cur.title}` }); };
    li.querySelector('[data-act="move"]').onchange = e => {
      const m = e.target; if (m.value === '') return;
      const L = [...$('steps').children], to = +m.value, from = L.indexOf(li);
      li.remove(); const after = [...$('steps').children]; $('steps').insertBefore(li, after[to] || null);
      afterSteps(); changed(); li.querySelector('[data-act="move"]').focus();
      say(`Step moved from position ${from + 1} to ${to + 1}.`, 'ok'); };
    S.wire(li, changed, CTX);
  }
  function afterSteps(){
    moves(); Admin.preview.update();
    if (sortSteps) sortSteps.destroy();
    sortSteps = ED && window.Sortable ? new Sortable($('steps'), { handle: '.handle', animation: 120, onEnd: () => { moves(); changed(); } }) : null;
    icons();
  }
  // add a step of the chosen kind at the end, or after the row whose "+" was pressed
  function choose(after){
    $('chooser').dataset.after = after ? [...$('steps').children].indexOf(after) : '';
    $('chooser').showModal(); const t = $('chooser').querySelector('.tile'); if (t) t.focus();
  }
  function add(kind){
    const at = $('chooser').dataset.after, ref = at === '' ? null : $('steps').children[+at];
    const tmp = document.createElement('ol'); tmp.innerHTML = S.row(blank(kind), CTX); const li = tmp.firstElementChild;
    if (ref) ref.after(li); else $('steps').append(li);
    wireStep(li); afterSteps(); changed();
    const first = li.querySelector('.sbody input, .sbody select, .sbody textarea'); if (first) first.focus();
  }
  const readForm = () => ({ id: cur && cur.id || null, collection: coll, slug: basics() ? $('fSlug').value.trim().toLowerCase() : null,
    system: basics() ? null : sys, lecture_id: basics() ? null : $('fLecture').value || null,
    title: $('fTitle').value.trim(), intro: AtlasRich.toParagraphs(introHtml()), intro_html: AtlasRich.isEmpty(introHtml()) ? null : introHtml(),
    steps: [...$('steps').children].map(S.read) });

  // pictures in rich text without a credit, in a module document (steps as atlas_get_module or readForm give them)
  const missing = d => AtlasRich.missingCredits(d.intro_html).length
    + (d.steps || []).reduce((n, st) => n + AtlasRich.missingCredits((st.data || {}).html).length + AtlasRich.missingCredits((st.data || {}).why_html).length, 0);
  // each step's warning (a missing credit) on its row
  function credits(doc){
    doc = doc || readForm();
    [...$('steps').children].forEach((li, i) => { const w = doc.steps[i] && doc.steps[i].kind !== 'slide' ? S.warning(doc.steps[i]) : null, m = li.querySelector('.stepwarn');
      if (m) { m.hidden = !w; m.textContent = w || ''; } });
  }
  // the step being edited (0 = the intro), marked in the list and shown in the preview
  function select(i, quiet){
    sel = i; [...$('steps').children].forEach((li, k) => li.classList.toggle('sel', k + 1 === i));
    if (!quiet) Admin.preview.update(true); else Admin.preview.update();
  }
  // what the preview renders: the module as it is in the form now, in the shape Atlas.getModule gives students
  function pvDoc(){
    if (!cur) return null;
    const d = readForm(), lec = lectures.find(l => l.id === d.lecture_id), m = cur.id ? mods.find(x => x.id === cur.id) : null;
    return { doc: { id: d.id, collection: coll, slug: d.slug, title: d.title || 'Untitled module', intro: d.intro, intro_html: d.intro_html,
      lecture: lec ? lec.number : null, lecture_title: lec ? lec.title : null, visible: !!(m && m.visible),
      steps: d.steps.map((st, i) => ({ sort: i + 1, kind: st.kind, slide_id: st.slide || null, region_key: st.region || null, note: st.note || null, data: st.data || null })) },
      step: sel };
  }
  // a picture for this module: big ones shrink to 2400 px wide (WebP, or JPEG where WebP cannot be made), then atlas-media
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
    if (!cur || !cur.id) throw new Error('Save this module once before uploading pictures.');
    if (!/^image\//.test(file.type || '')) throw new Error('That file is not a picture.');
    const f = await shrink(file), base = f.name.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'picture';
    return Atlas.uploadMedia(f, `modules/${cur.id}/${Date.now().toString(36)}-${base}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`);
  }
  // the Media drawer: insert into the rich text last written in, else into the picture address being edited
  let lastUrl = null;
  function media(){
    Admin.media.open({ prefix: cur && cur.id ? `modules/${cur.id}` : null, ed: ED, upload,
      insert: url => { const r = RichEditor.active;
        if (r && document.body.contains(r.host)) { r.insertImage({ src: url }); return; }
        if (lastUrl && document.body.contains(lastUrl)) { lastUrl.value = url; lastUrl.dispatchEvent(new Event('input', { bubbles: true })); lastUrl.dispatchEvent(new Event('change', { bubbles: true })); return; }
        say('Click into a reading (or a picture address) first, then pick the picture.', 'warn'); } });
  }

  async function open(id){
    if (cur && cur.id === id) return;
    if (!kit.confirmLeave()) return;
    try { const d = ok(await G.c.rpc('atlas_get_module', { p_id: id })); if (!d) throw new Error('not found'); fill(d); }
    catch (e) { say('Could not open the module: ' + e.message, 'err'); }
  }
  // every step's problem shows on its own row; the first one also next to Save
  function check(doc){
    let first = null;
    [...$('steps').children].forEach((li, i) => {
      const p = S.problem(doc.steps[i], CTX), m = li.querySelector('.stepmsg');
      li.classList.toggle('bad', !!p); m.hidden = !p; m.textContent = p || '';
      if (p && !first) first = `Step ${i + 1}: ${p}`;
    });
    credits(doc);
    if (!doc.title) return 'A module needs a title.';
    if (basics() && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(doc.slug)) return 'The short id must be lowercase letters, numbers and hyphens, like reading-he.';
    return first;
  }
  async function save(){
    const doc = readForm(), bad = check(doc);
    if (bad) { inline($('saveMsg'), bad); const li = $('steps').querySelector('li.bad'); if (li) li.scrollIntoView({ block: 'nearest' }); return; }
    inline($('saveMsg'), 'Saving...', '');
    try {
      const d = ok(await G.c.rpc('atlas_save_module', { p_doc: doc, p_note: doc.id ? 'edit in admin' : 'new module' }));
      kit.set(false); cur = null; await loadList(); fill(d);
      const n = missing(d);
      inline($('saveMsg'), `Saved ${d.title}.` + (n ? ` ${n === 1 ? 'One picture needs' : n + ' pictures need'} a credit before this module can be shown to students.` : ''), n ? 'warn' : 'ok');
    } catch (e) {   // the database's own message (bad structure, em dash, ...); "Step n:" also marks that row
      inline($('saveMsg'), e.message);
      const n = /^Step (\d+):\s*(.*)$/.exec(e.message), li = n && $('steps').children[+n[1] - 1];
      if (li) { li.classList.add('bad'); const m = li.querySelector('.stepmsg'); m.hidden = false; m.textContent = n[2]; }
    }
  }
  async function del(){
    if (!cur || !cur.id || !confirm(`Delete the module "${cur.title}"? Its last version stays in Recent changes on the dashboard, where you can restore it.`)) return;
    try {
      const rows = ok(await G.c.from('atlas_modules').delete().eq('id', cur.id).select('id'));
      if (!rows || !rows.length) throw new Error('nothing deleted (editors only)');
      say(`Deleted ${cur.title}.`, 'ok'); kit.set(false); cur = null; syncList();
      $('fields').classList.add('hidden'); $('pickHint').classList.remove('hidden'); await loadList();
    } catch (e) { inline($('saveMsg'), 'Could not delete: ' + e.message); }
  }

  async function start(){
    G = await Admin.gate(); if (!G) return;
    ED = Admin.canEdit(G.profile);
    $('app').classList.remove('hidden');
    if (!ED) say(Admin.ROLE_NOTE.reviewer, 'warn');
    kit = Admin.editKit({ save, button: $('save'), editable: ED });
    ['fTitle', 'fLecture', 'fSlug'].forEach(id => $(id).addEventListener('input', changed));
    $('fLecture').addEventListener('change', changed);
    RichEditor.mount($('fIntro'), { tools: 'full', label: 'Module intro', readOnly: !ED, onChange: changed, upload, media,
      placeholder: 'What this module covers and what to look for.' })
      .then(api => { introEd = $('fIntro')._rt = api; if (introPending != null) api.setHTML(introPending); introPending = null; Admin.preview.update(); })
      .catch(e => { $('fIntro').innerHTML = `<p class="msg err">${esc(e.message)}</p>`; });
    // the step being edited follows the focus; the preview follows it
    $('form').addEventListener('focusin', e => { const li = e.target.closest('#steps > li');
      if (li) select([...$('steps').children].indexOf(li) + 1); else if (e.target.closest('#fTitle, #fIntro, #fLecture, #fSlug')) select(0);
      if (e.target.matches('[data-k$="url"]')) lastUrl = e.target; });
    $('mediaBtn').onclick = media;
    // more room to write: the module list folds away (remembered in this browser)
    // #124: the folded list only applies while a module is open; with nothing open the list always shows (the button
    // to unfold it sits in the module's header, so a folded list with nothing open looked like an empty page)
    const listOff = on => { listPref = on; syncList(); try { localStorage.setItem('atlas-builder-list', on ? 'off' : 'on'); } catch (e) { /* fine */ } };
    $('listBtn').onclick = () => listOff(!listPref);
    try { listPref = localStorage.getItem('atlas-builder-list') === 'off'; } catch (e) { /* fine */ }
    syncList();
    Admin.preview.init({ get: pvDoc, onStep: (i, mine) => { sel = i; [...$('steps').children].forEach((li, k) => li.classList.toggle('sel', k + 1 === i));
      if (!mine) { const li = $('steps').children[i - 1]; if (li && !li.contains(document.activeElement)) li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } } });
    $('fTitle').addEventListener('input', () => { if (cur && cur.id) $('edTitle').textContent = $('fTitle').value || 'Module'; });
    $('steps').addEventListener('input', changed); $('steps').addEventListener('change', changed);
    S.chooser($('chooser'), add);
    $('addStep').onclick = () => choose(null);
    $('newMod').onclick = () => { if (kit.confirmLeave()) fill({ id: null, title: '', intro: '', slug: '', lecture_id: null, steps: [] }); };
    $('delMod').onclick = del;
    if (!ED) Admin.readOnly($('app')); else $('newMod').classList.remove('hidden');
    try {
      systems = ok(await G.c.from('atlas_systems').select('id, title, sort').order('sort')) || [];
      const wantId = Q.get('id') || Q.get('module');
      let opened = null;
      if (wantId) {   // a deep link names the module: show the list it belongs to
        opened = ok(await G.c.rpc('atlas_get_module', { p_id: wantId }));
        if (!opened) say(`There is no module ${wantId}, or you may not see it.`, 'warn');
        else { coll = opened.collection === 'basics' ? 'basics' : 'lecture'; if (opened.system) sys = opened.system; }
      }
      if (!basics() && !sys) sys = (systems.find(s => s.id === Q.get('system')) || systems.find(s => s.id === 'heme-onc') || systems[0] || {}).id || '';
      $('sys').innerHTML = systems.map(s => `<option value="${esc(s.id)}"${s.id === sys ? ' selected' : ''}>${esc(s.title)}</option>`).join('');
      $('sys').disabled = false;
      $('sys').onchange = async () => {
        if (!kit.confirmLeave()) { $('sys').value = sys; return; }
        sys = $('sys').value; cur = null; syncList(); kit.set(false); $('fields').classList.add('hidden'); $('pickHint').classList.remove('hidden');
        mode(); await loadList();
      };
      mode();
      if (basics() || sys) await loadList(); else $('mods').innerHTML = '<li class="empty">No systems yet.</li>';
      if (opened) { fill(opened); focusStep(+Q.get('step') || 0); }
      else if (Q.get('new') && ED) $('newMod').click();   // "New module" from the calendar's strip (#124)
    } catch (e) { say('Could not load modules: ' + e.message, 'err'); }
    icons();
  }
  // #86: modules.html?id=<module>&step=<n> (a task's link) selects that step and brings it into view
  function focusStep(n){
    if (!n) return; const li = $('steps').children[n - 1];
    if (!li) { say(`This module has no step ${n} any more.`, 'warn'); return; }
    select(n); li.classList.add('flash'); li.scrollIntoView({ block: 'center' });
  }
  return { start };
})();
