// Module builder (admin/modules.html, #82). Two lists in one page: a system's lecture modules (?system=<id>) and the Basics
// topics (?collection=basics); ?id=<module id> (or ?module=) opens one module in whichever list it belongs to. A module has a
// title, an intro, a lecture (lecture modules) or a short id (Basics), and steps of four kinds (module-steps.js): reading,
// slide, picture and quick check, added with the "Add step" chooser, reordered by drag or "Move to". Saving goes through
// atlas_save_module, which checks every step by its kind and keeps a revision. Reviewers see everything read-only.
Admin.modules = (() => {
  const { $, esc, icons, ok, say, inline, visSwitch } = Admin, S = Admin.steps;
  const GRIP = '<span class="handle" title="Drag to reorder"><i data-lucide="grip-vertical"></i></span>';
  const Q = new URLSearchParams(location.search);
  let G = null, ED = false, kit = null, sys = '', coll = Q.get('collection') === 'basics' ? 'basics' : 'lecture';
  let mods = [], slides = [], lectures = [], systems = [], cur = null, sortMods = null, sortSteps = null;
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
    $('newLabel').textContent = b ? 'New topic' : 'New module';
    $('fLecWrap').classList.toggle('hidden', b); $('fSlugWrap').classList.toggle('hidden', !b);
    Admin.setBasics(b);
    if (b) Admin.showsOn([['Basics', 'basics.html']], 'basics.html');
    else { Admin.setSystem(sys); Admin.showsOn([['System page, Modules tab', `system.html?system=${sys}`], ['Module page', 'module.html']], `system.html?system=${sys}`); }
  }

  async function loadList(){
    const cols = 'id, system_id, lecture_id, title, sort, visible, steps:atlas_module_steps(count)';
    const [m, s, l] = await Promise.all([
      (basics() ? G.c.from('atlas_modules').select(cols + ', slug').eq('collection', 'basics') : G.c.from('atlas_modules').select(cols).eq('system_id', sys)).order('sort').then(ok),
      (basics() ? G.c.from('atlas_slides').select('id, title, visible, regions:atlas_regions(key, label, sort)')
        : G.c.from('atlas_slides').select('id, title, visible, regions:atlas_regions(key, label, sort)').eq('system_id', sys)).order('id').then(ok),
      basics() ? Promise.resolve([]) : G.c.from('atlas_lectures').select('id, academic_year, week, number, title, sort').eq('system_id', sys).order('sort').then(ok)]);
    mods = m || []; slides = s || []; lectures = l || [];
    renderList();
  }
  function renderList(){
    const lec = id => { const l = lectures.find(x => x.id === id); return l ? 'Lecture ' + l.number : 'No lecture'; };
    $('mods').innerHTML = mods.length ? mods.map(m => { const n = m.steps && m.steps[0] ? m.steps[0].count : 0;
      return `<li data-id="${esc(m.id)}"${cur && cur.id === m.id ? ' class="on" aria-current="true"' : ''}>
      ${ED ? GRIP : ''}<span class="grow"><b>${esc(m.title)}</b><span class="note">${basics() ? esc(m.slug || '') : esc(lec(m.lecture_id))}, ${n} ${n === 1 ? 'step' : 'steps'}</span></span>
      ${visSwitch(m.visible, { disabled: !ED, short: true })}</li>`; }).join('')
      : `<li class="empty">${basics() ? 'No Basics topics yet.' : 'No modules in this system yet.'}</li>`;
    $('mods').querySelectorAll('li[data-id]').forEach(li => li.onclick = e => { if (!e.target.closest('label, .handle')) open(li.dataset.id); });
    $('mods').querySelectorAll('[data-act="visible"]').forEach(el => el.onchange = () => setVisible(el.closest('li').dataset.id, el.checked, el));
    if (sortMods) sortMods.destroy();
    sortMods = ED && window.Sortable ? new Sortable($('mods'), { handle: '.handle', animation: 120, onEnd: reorder }) : null;
    icons();
  }
  async function setVisible(id, on, el){
    try {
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
  const CTX = { slideOpts, regionOpts, get ed(){ return ED; } };
  const blank = kind => ({ kind, data: kind === 'check' ? { type: 'mcq', choices: [] } : {} });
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
    $('hidBanner').classList.toggle('hidden', on);
    $('hidBanner').querySelector('span').textContent = m ? 'Hidden: students cannot see any step until this module is shown.'
      : 'New modules start hidden. Show this one when it is ready.';
  }
  function fill(doc){
    cur = doc; $('pickHint').classList.add('hidden'); $('fields').classList.remove('hidden');
    $('fTitle').value = doc.title || ''; $('fIntro').value = doc.intro || ''; $('fSlug').value = doc.slug || '';
    $('fSlug').readOnly = !!doc.id; $('fSlug').title = doc.id ? 'The short id is in links students may have saved; make a new topic to change it.' : '';
    $('fLecture').innerHTML = lectureOpts(doc.lecture_id);
    $('steps').innerHTML = (doc.steps || []).map(st => S.row({ ...st, kind: st.kind || 'slide' }, CTX)).join('');
    $('preview').classList.toggle('hidden', !doc.id); if (doc.id) $('preview').href = Admin.stu(studentUrl(doc));
    $('delMod').classList.toggle('hidden', !doc.id || !ED);
    if (doc.id) Admin.showsOn(basics() ? [['Basics', 'basics.html'], ['this topic', studentUrl(doc)]] : [['Module page', studentUrl(doc)], ['System page, Modules tab', `system.html?system=${sys}`]], studentUrl(doc));
    inline($('saveMsg'), ''); introPreview(); [...$('steps').children].forEach(wireStep); afterSteps(); renderList(); headState();
    if (!ED) Admin.readOnly($('form'));
    kit.set(!doc.id && ED);
  }
  const introPreview = () => { $('introPrev').innerHTML = Atlas.paragraphs($('fIntro').value) || '<p class="empty">Nothing yet. Students then see the standard intro.</p>'; };
  const changed = () => kit.set(true);
  // one row's own controls (they stay with the row when it moves)
  function wireStep(li){
    const sl = li.querySelector('select[data-k="slide"]');
    if (sl) sl.onchange = () => { li.querySelector('select[data-k="region"]').innerHTML = regionOpts(sl.value, ''); changed(); };
    li.querySelector('[data-act="rmStep"]').onclick = () => { li.remove(); afterSteps(); changed(); };
    li.querySelector('[data-act="ins"]').onclick = () => choose(li);
    li.querySelector('[data-act="move"]').onchange = e => {
      const m = e.target; if (m.value === '') return;
      const L = [...$('steps').children], to = +m.value, from = L.indexOf(li);
      li.remove(); const after = [...$('steps').children]; $('steps').insertBefore(li, after[to] || null);
      afterSteps(); changed(); li.querySelector('[data-act="move"]').focus();
      say(`Step moved from position ${from + 1} to ${to + 1}.`, 'ok'); };
    S.wire(li, changed);
  }
  function afterSteps(){
    moves();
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
    title: $('fTitle').value.trim(), intro: $('fIntro').value, steps: [...$('steps').children].map(S.read) });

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
      const p = S.problem(doc.steps[i]), m = li.querySelector('.stepmsg');
      li.classList.toggle('bad', !!p); m.hidden = !p; m.textContent = p || '';
      if (p && !first) first = `Step ${i + 1}: ${p}`;
    });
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
      inline($('saveMsg'), `Saved ${d.title}.`, 'ok');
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
      say(`Deleted ${cur.title}.`, 'ok'); kit.set(false); cur = null;
      $('fields').classList.add('hidden'); $('pickHint').classList.remove('hidden'); await loadList();
    } catch (e) { inline($('saveMsg'), 'Could not delete: ' + e.message); }
  }

  async function start(){
    G = await Admin.gate(); if (!G) return;
    ED = Admin.canEdit(G.profile);
    $('app').classList.remove('hidden');
    if (!ED) say(Admin.ROLE_NOTE.reviewer, 'warn');
    kit = Admin.editKit({ save, button: $('save'), editable: ED });
    ['fTitle', 'fIntro', 'fLecture', 'fSlug'].forEach(id => $(id).addEventListener('input', changed));
    $('fLecture').addEventListener('change', changed);
    $('fIntro').addEventListener('input', introPreview);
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
        sys = $('sys').value; cur = null; kit.set(false); $('fields').classList.add('hidden'); $('pickHint').classList.remove('hidden');
        mode(); await loadList();
      };
      mode();
      if (basics() || sys) await loadList(); else $('mods').innerHTML = '<li class="empty">No systems yet.</li>';
      if (opened) fill(opened);
    } catch (e) { say('Could not load modules: ' + e.message, 'err'); }
    icons();
  }
  return { start };
})();
