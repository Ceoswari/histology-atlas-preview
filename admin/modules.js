// Lectures and modules (admin/modules.html, #82, #124, #132): the index of a system's lecture modules (?system=<id>), in
// calendar weeks with Create for a lecture that has none, or the Basics topics (?collection=basics). Each row opens the
// in-place editor (module-edit.html?id=<module>); the old form builder is gone (#132). The Shown switch hides or shows the
// published version; a module with unpublished changes, or never published, is shown from the editor (its checklist).
// Old links (modules.html?id=<module>&step=<n>, ?module=) go to the editor.
Admin.modules = (() => {
  const { $, esc, icons, ok, say, visSwitch } = Admin;
  const GRIP = '<span class="handle" title="Drag to reorder"><i data-lucide="grip-vertical"></i></span>';
  const Q = new URLSearchParams(location.search);
  let G = null, ED = false, sys = '', coll = Q.get('collection') === 'basics' ? 'basics' : 'lecture';
  let weeks = {}, weeksOk = false, mods = [], slides = [], lectures = [], systems = [], sortMods = null, drafts = new Set();
  const basics = () => coll === 'basics';
  const editUrl = (id, step) => `module-edit.html?id=${encodeURIComponent(id)}${step ? '&step=' + encodeURIComponent(step) : ''}`;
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
    Admin.setBasics(b);
    if (b) Admin.showsOn([['Basics', 'basics.html']], 'basics.html');
    else { Admin.setSystem(sys); Admin.showsOn([['System page, Modules tab', `system.html?system=${sys}`], ['Module page', 'module.html']], `system.html?system=${sys}`); }
  }

  async function loadList(){
    const cols = 'id, system_id, lecture_id, title, sort, visible, published_at, steps:atlas_module_steps(slide_id)';   // #126: which slides, for the warning
    const [m, s, l] = await Promise.all([
      (basics() ? G.c.from('atlas_modules').select(cols + ', slug').eq('collection', 'basics') : G.c.from('atlas_modules').select(cols).eq('system_id', sys)).order('sort').then(ok),
      (basics() ? G.c.from('atlas_slides').select('id, title, visible, regions:atlas_regions(key, label, sort)')
        : G.c.from('atlas_slides').select('id, title, visible, lectures, regions:atlas_regions(key, label, sort)').eq('system_id', sys)).order('id').then(ok),
      basics() ? Promise.resolve([]) : G.c.from('atlas_lectures').select('id, academic_year, week, number, title, sort, extra').eq('system_id', sys).order('sort').then(ok)]);
    mods = m || []; slides = s || []; lectures = l || [];
    try { drafts = new Set((ok(await G.c.from('atlas_module_drafts').select('module_id').not('doc', 'is', null)) || []).map(x => x.module_id)); } catch (e) { drafts = new Set(); }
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
    const state = !m.published_at ? 'Never published' : m.visible ? 'Module shown' : 'Hidden', ch = drafts.has(m.id) ? ', <b>unpublished changes</b>' : '';
    const note = (basics() ? esc(m.slug || '') + (m.published_at ? '' : ', never published') + ch : `${rel || ''}${state}, ${n} ${n === 1 ? 'step' : 'steps'}${ch}`)
      + (w ? `<span class="stepwarn" title="${esc(w)}" style="display:block;color:var(--danger);font-weight:600">${esc(w)}</span>` : '');
    return `<li data-id="${esc(m.id)}">
      ${ED && basics() ? GRIP : ''}<span class="grow" title="${esc(m.title)}"><b>${l ? esc(l.number) + ' ' : ''}${esc(m.title)}</b><span class="note">${note}</span></span>
      ${visSwitch(m.visible, { disabled: !ED || !m.published_at, short: true })}
      <a class="btn sm" href="${editUrl(m.id)}" title="Open the in-place editor"><i data-lucide="pencil"></i>${ED ? 'Edit' : 'Open'}</a></li>`;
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
    $('mods').querySelectorAll('li[data-id]').forEach(li => li.onclick = e => { if (!e.target.closest('label, .handle, a')) location.href = editUrl(li.dataset.id); });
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
  // "Create": a hidden, never-published module named after the lecture, one slide step per tagged slide (id order, as
  // atlas_seed_modules), saved as a draft; the editor opens on it
  async function createFor(lecId, btn){
    const l = lectures.find(x => x.id === lecId); if (!l) return;
    btn.disabled = true;
    try {
      const r = await Atlas.saveModuleDraft(null, { system: sys, collection: 'lecture', lecture_id: l.id, title: l.title, intro: '',
        steps: slidesOf(l).map(s => ({ kind: 'slide', slide: s.id })) }, 0);
      location.href = editUrl(r.id);
    } catch (e) { btn.disabled = false; say('Could not create the module: ' + e.message, 'err'); }
  }
  // the Shown switch: hide, or show the published version. Unpublished changes are shown from the editor, with its checklist.
  async function setVisible(id, on, el){
    const m = mods.find(x => x.id === id);
    if (on && drafts.has(id)) {
      el.checked = false;
      if (confirm(`"${m.title}" has saved changes that are not published yet. Open it to check and publish them?`)) location.href = editUrl(id);
      return;
    }
    try {
      const rows = ok(await G.c.from('atlas_modules').update({ visible: on }).eq('id', id).select('id, visible'));
      if (!rows || !rows.length) throw new Error('nothing changed (editors only)');
      m.visible = on; renderList();
      say(`${on ? 'Students can now see' : 'Hidden from students:'} ${m.title}.`, 'ok');
    } catch (e) { el.checked = !on; say('Could not change visibility: ' + (/published_before_shown/.test(e.message) ? 'publish it in the editor first.' : e.message), 'err'); }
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

  // "New module" / "New topic": a title (and a short id for Basics), then the editor opens on the new, never-published module
  function newModule(){
    const dlg = $('newDlg'), b = basics();
    $('nSlugWrap').classList.toggle('hidden', !b); $('nTitle').value = ''; $('nSlug').value = ''; $('nMsg').textContent = '';
    $('newDlgTitle').textContent = b ? 'New Basics topic' : 'New module';
    dlg.querySelector('[data-act="cancel"]').onclick = () => dlg.close();
    $('nForm').onsubmit = async e => {
      e.preventDefault();
      const title = $('nTitle').value.trim(), slug = $('nSlug').value.trim().toLowerCase();
      if (!title) { $('nMsg').textContent = 'Give it a title.'; return; }
      if (b && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) { $('nMsg').textContent = 'The short id is lowercase letters, numbers and hyphens, like reading-he.'; return; }
      $('nGo').disabled = true;
      try {
        const r = await Atlas.saveModuleDraft(null, b ? { collection: 'basics', slug, title, steps: [] } : { collection: 'lecture', system: sys, title, steps: [] }, 0);
        location.href = editUrl(r.id);
      } catch (x) { $('nGo').disabled = false; $('nMsg').textContent = x.message; }
    };
    dlg.showModal(); $('nTitle').focus();
  }

  async function start(){
    // #132: the form builder is gone; its deep links open the in-place editor
    const old = Q.get('id') || Q.get('module');
    if (old) { location.replace(editUrl(old, Q.get('step'))); return; }
    G = await Admin.gate(); if (!G) return;
    ED = Admin.canEdit(G.profile);
    $('app').classList.remove('hidden');
    if (!ED) say(Admin.ROLE_NOTE.reviewer, 'warn');
    $('newMod').onclick = newModule;
    if (ED) $('newMod').classList.remove('hidden');
    try {
      systems = ok(await G.c.from('atlas_systems').select('id, title, sort').order('sort')) || [];
      if (!basics()) sys = (systems.find(s => s.id === Q.get('system')) || systems.find(s => s.id === 'heme-onc') || systems[0] || {}).id || '';
      $('sys').innerHTML = systems.map(s => `<option value="${esc(s.id)}"${s.id === sys ? ' selected' : ''}>${esc(s.title)}</option>`).join('');
      $('sys').disabled = false;
      $('sys').onchange = async () => { sys = $('sys').value; history.replaceState(null, '', `modules.html?system=${encodeURIComponent(sys)}`); mode(); await loadList(); };
      mode();
      if (basics() || sys) await loadList(); else $('mods').innerHTML = '<li class="empty">No systems yet.</li>';
      if (Q.get('new') && ED) newModule();   // "New module" from the calendar's strip (#124)
    } catch (e) { say('Could not load modules: ' + e.message, 'err'); }
    icons();
  }
  return { start };
})();
