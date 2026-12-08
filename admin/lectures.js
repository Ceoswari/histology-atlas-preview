// Lecture calendar (admin/lectures.html, #121; was the #82 phase 3 table). One calendar per system and academic year:
// week tabs, Mon to Fri columns of cards in order, an unscheduled tray, drag between days, into the tray or onto a week
// tab. Cards are lectures, labs, workshops, reviews, exams and holidays (a holiday greys out its day). Each week has a
// release switch and each card can override it; students see only released lectures and their modules (row level
// security, migration 20261214120000_atlas_lecture_calendar.sql). Before that migration the release controls hide and
// everything counts as released. Everything is applied on Save: deletes, renumbers (atlas_renumber_lecture, which
// retags the slides), updates, inserts, then weeks. Lectures keep a revision per change (database trigger).
Admin.lectures = (() => {
  const { $, esc, icons, ok, say, inline } = Admin, M = Admin.calModel;
  let G = null, ED = false, MIG = false, kit = null, sys = '', year = '', years = [];
  let allMods = [], rows = [], cards = [], weeks = {}, extraWeeks = new Set(), mods = {}, slides = [], wk = null, sorts = [];

  // ---- loading ----
  async function loadSystem(keepYear){
    const all = ok(await G.c.from('atlas_lectures').select('id, academic_year, week, number, title, sort, extra').eq('system_id', sys).order('sort'));
    years = [...new Set(all.map(l => l.academic_year))].sort().reverse();
    if (keepYear && !years.includes(keepYear)) years.unshift(keepYear);
    year = keepYear && years.includes(keepYear) ? keepYear : years[0] || '';
    $('year').innerHTML = years.length ? years.map(y => `<option${y === year ? ' selected' : ''}>${esc(y)}</option>`).join('') : '<option value="">(none yet)</option>';
    rows = all.filter(l => l.academic_year === year);
    cards = rows.map(M.fromRow); extraWeeks = new Set();
    weeks = {};
    if (MIG) ok(await G.c.from('atlas_weeks').select('week, label, start_date, released').eq('system_id', sys).eq('academic_year', year))
      .forEach(w => { weeks[w.week] = { ...w, saved: true }; });
    await loadModules();
    const list = weekList();
    if (wk === null || !list.includes(wk)) wk = thisWeek(list);
    render();
  }
  async function loadModules(){
    const [m, s] = await Promise.all([G.c.from('atlas_modules').select('id, lecture_id, title, visible').eq('system_id', sys).order('sort').then(ok),
      G.c.from('atlas_slides').select('id, lectures').eq('system_id', sys).order('id').then(ok)]);
    mods = {}; (m || []).forEach(x => { if (x.lecture_id && (!mods[x.lecture_id] || x.visible)) mods[x.lecture_id] = x; });
    allMods = m || [];
    slides = s || [];
  }
  // the weeks to show as tabs: every week a card or a week row names, plus weeks added here; 'none' for cards with no week
  function weekList(){
    const n = new Set([...cards.filter(c => c.week != null).map(c => c.week), ...Object.keys(weeks).map(Number), ...extraWeeks]);
    const list = [...n].sort((a, b) => a - b);
    if (!list.length) list.push(1);
    if (cards.some(c => c.week == null)) list.push('none');
    return list;
  }
  // open on the week that holds today, else the first one
  function thisWeek(list){
    const today = new Date().toISOString().slice(0, 10);
    const hit = list.find(n => { const w = weeks[n]; if (!w || !w.start_date) return false;
      const end = new Date(new Date(w.start_date + 'T00:00:00Z').getTime() + 6 * 864e5).toISOString().slice(0, 10);
      return w.start_date <= today && today <= end; });
    return hit !== undefined ? hit : list[0];
  }
  const weekVal = v => (v === 'none' || v === '' || v == null ? null : +v);
  const released = n => { const w = weeks[n]; return !w || w.released; };

  // ---- week tabs and the week bar ----
  function renderTabs(){
    const list = weekList();
    $('tabs').innerHTML = list.map(n => { const on = n === wk, count = cards.filter(c => (n === 'none' ? c.week == null : c.week === n)).length;
      const dot = MIG && n !== 'none' ? `<span class="dot${released(n) ? '' : ' draft'}" title="${released(n) ? 'Released' : 'Not released'}"></span>` : '';
      return `<button type="button" class="wtab${on ? ' on' : ''}" role="tab" aria-selected="${on}" data-wk="${n}">${dot}${esc(M.weekLabel(n === 'none' ? null : n, weeks[n]))}
        <span class="n" title="${count} ${count === 1 ? 'card' : 'cards'}">${count}</span></button>`; }).join('')
      + (ED ? '<button type="button" class="btn sm" id="addWeek" data-edit><i data-lucide="plus"></i>Add week</button>' : '');
    $('tabs').querySelectorAll('.wtab').forEach(b => b.onclick = () => { wk = b.dataset.wk === 'none' ? 'none' : +b.dataset.wk; render(); });
    if ($('addWeek')) $('addWeek').onclick = () => {
      const nums = weekList().filter(n => n !== 'none'), n = (nums.length ? Math.max(...nums) : 0) + 1;
      extraWeeks.add(n); if (MIG) weeks[n] = { week: n, label: null, start_date: null, released: false, dirty: true };
      wk = n; kit.set(true); render();
    };
  }
  function renderBar(){
    if (wk === 'none') { $('wkbar').innerHTML = '<span class="note">Cards with no week. Drag one onto a week tab, or open it and pick a week.</span>'; return; }
    const w = weeks[wk] || {};
    $('wkbar').innerHTML = `<label>Monday of week ${wk} <input type="date" id="wDate" value="${esc(w.start_date || '')}"${MIG ? '' : ' disabled title="Dates are stored after the database update for #121"'}></label>
      <label class="grow">Tab label (optional) <input type="text" id="wLabel" value="${esc(w.label || '')}" placeholder="${esc(M.weekLabel(wk, { ...w, label: null }))}"${MIG ? '' : ' disabled'}></label>
      ${MIG ? `<label class="vis" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="wRel"${released(wk) ? ' checked' : ''}> Week released to students</label>` : ''}`;
    if (!MIG) return;
    const touch = () => { weeks[wk] = Object.assign({ week: wk, label: null, start_date: null, released: released(wk) }, weeks[wk], { dirty: true }); return weeks[wk]; };
    $('wDate').onchange = e => { touch().start_date = M.monday(e.target.value) || null; kit.set(true); render(); };
    $('wLabel').oninput = e => { touch().label = e.target.value.trim() || null; kit.set(true); renderTabs(); icons(); };
    $('wRel').onchange = e => { touch().released = e.target.checked; kit.set(true); render(); };
  }

  // ---- the board: Mon to Fri, then the tray ----
  function modBadge(c){
    if (c.type === 'holiday') return '';
    const m = c.id && mods[c.id];
    if (m) return `<a class="mb ${m.visible ? 'vis' : 'hid'}" href="modules.html?system=${encodeURIComponent(sys)}&id=${encodeURIComponent(m.id)}"
      title="Open the module">${m.visible ? 'Module: visible' : 'Module: hidden draft'}</a>`;
    if (ED && c.id) return `<button type="button" class="mb" data-act="mkmod" title="Make a hidden module from the slides tagged ${esc(c.orig.number)}">No module, Create</button>`;
    return `<span class="mb" title="${c.id ? '' : 'Save first, then create its module'}">No module</span>`;
  }
  function cardHtml(c){
    const st = M.state(c, weeks), moved = c.orig && c.number !== c.orig.number;
    return `<li class="card t-${c.type}${c.id ? '' : ' new'}${moved ? ' moved' : ''}" data-key="${esc(c.key)}">
      <div class="ctop"><span class="num">${esc(c.number)}</span><span class="tchip">${c.type === 'holiday' ? 'Break' : esc(M.typeWord(c.type))}</span>
        <button type="button" class="btn sm icon edit" data-act="edit" title="Open this card"><i data-lucide="${ED ? 'pencil' : 'eye'}"></i><span class="sr">Open ${esc(c.number)}</span></button></div>
      <div class="ttl">${esc(c.title) || '<span class="empty">No title yet</span>'}</div>
      <div class="meta">${MIG && c.type !== 'holiday' ? `<span class="rb ${st}" title="${c.release === 'inherit' ? 'Follows the week' : 'Set on this card'}">${M.STATE_WORD[st]}</span>` : ''}${modBadge(c)}</div></li>`;
  }
  function column(day){
    const here = M.order(cards.filter(c => (wk === 'none' ? c.week == null : c.week === wk) && (wk === 'none' || c.day === day)));
    const w = weeks[wk], off = day && here.some(c => c.type === 'holiday');
    const head = day ? `${M.DAYS[day - 1]} <span class="note">${M.dayDate(w, day)}</span>` : wk === 'none' ? 'No week' : 'Unscheduled';
    return `<section class="col${day ? '' : ' tray'}${off ? ' off' : ''}" aria-label="${day ? M.DAYS[day - 1] : 'Unscheduled'}"><header><span>${head}</span>
      <button type="button" class="btn sm icon" data-act="add" data-day="${day || ''}" data-edit title="Add a card here"><i data-lucide="plus"></i><span class="sr">Add a card</span></button></header>
      <ul data-day="${day || ''}">${here.map(cardHtml).join('')}</ul></section>`;
  }
  const isEmpty = () => !cards.length && !Object.keys(weeks).length && !extraWeeks.size;
  function emptyHtml(){
    return `<div class="calempty"><b>No lectures for this block${year ? ' in ' + esc(year) : ''} yet.</b>
      <p class="note">Add the weeks and lectures by hand, or import the course schedule file and check it before anything is added.</p>
      <div class="acts" data-edit><button type="button" class="btn" data-act="eWeek"><i data-lucide="calendar-plus"></i>Add week</button>
        <button type="button" class="btn" data-act="eLec"><i data-lucide="plus"></i>Add lecture</button>
        <button type="button" class="btn primary" data-act="eImp"><i data-lucide="upload"></i>Import a schedule file</button></div></div>`;
  }
  // modules that hang on no lecture of this year: links into the builder, plus New module
  function renderLoose(){
    const ids = new Set(cards.filter(c => c.id).map(c => c.id)), loose = allMods.filter(m => !m.lecture_id || !ids.has(m.lecture_id));
    const link = m => `<li><a href="modules.html?system=${encodeURIComponent(sys)}&id=${encodeURIComponent(m.id)}"><i data-lucide="list-ordered"></i>${esc(m.title)}
      <span class="note">${m.visible ? 'shown' : 'hidden draft'}</span></a></li>`;
    $('looseList').innerHTML = `<ul>${loose.map(link).join('')}${ED ? `<li><a href="modules.html?system=${encodeURIComponent(sys)}&new=1"><i data-lucide="plus"></i>New module</a></li>` : ''}</ul>`
      + (loose.length ? '' : '<p class="note">None yet: every module here belongs to a lecture on the calendar.</p>');
  }
  function render(){
    renderTabs(); renderBar(); renderLoose();
    if (isEmpty()) {
      $('board').innerHTML = emptyHtml(); $('board').style.gridTemplateColumns = '1fr';
      $('board').querySelector('[data-act="eWeek"]').onclick = () => $('addWeek') && $('addWeek').click();
      $('board').querySelector('[data-act="eLec"]').onclick = () => openCard(M.blank(weekVal(wk === 'none' ? 1 : wk), null, 'lecture', M.nextNumber(cards, 'lecture')), true);
      $('board').querySelector('[data-act="eImp"]').onclick = () => $('impFile').click();
      if (!ED) Admin.readOnly($('board'));
      icons(); return;
    }
    $('board').innerHTML = wk === 'none' ? column(null) : [1, 2, 3, 4, 5, null].map(column).join('');
    $('board').style.gridTemplateColumns = wk === 'none' ? 'minmax(220px,420px)' : '';
    $('board').querySelectorAll('[data-act="edit"]').forEach(b => b.onclick = () => openCard(byKey(b.closest('li').dataset.key)));
    $('board').querySelectorAll('.card').forEach(li => li.ondblclick = e => { if (!e.target.closest('a, button')) openCard(byKey(li.dataset.key)); });
    $('board').querySelectorAll('[data-act="add"]').forEach(b => b.onclick = () => {
      const day = b.dataset.day ? +b.dataset.day : null, type = 'lecture';
      openCard(M.blank(weekVal(wk), day, type, M.nextNumber(cards, type)), true);
    });
    $('board').querySelectorAll('[data-act="mkmod"]').forEach(b => b.onclick = () => createModule(byKey(b.closest('li').dataset.key), b));
    sorts.forEach(s => s.destroy());
    sorts = ED && window.Sortable ? [...$('board').querySelectorAll('ul[data-day]')].map(ul => new Sortable(ul, { group: 'cal', animation: 120,
      forceFallback: true, fallbackTolerance: 4, filter: 'a, button', preventOnFilter: false, onStart, onEnd })) : [];
    if (!ED) { Admin.readOnly($('board')); Admin.readOnly($('wkbar')); }
    icons();
  }
  const byKey = k => cards.find(c => c.key === k);

  // ---- dragging: between columns (Sortable), or onto a week tab (the pointer decides on drop) ----
  const tabAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('.wtab') : null; };
  const pointer = e => (e && e.changedTouches && e.changedTouches[0]) || e;
  function hover(e){ const p = pointer(e); document.querySelectorAll('.wtab.drop').forEach(t => t.classList.remove('drop'));
    const t = p && tabAt(p.clientX, p.clientY); if (t && !t.classList.contains('on')) t.classList.add('drop'); }
  function onStart(){ document.body.classList.add('dragging'); document.addEventListener('mousemove', hover); document.addEventListener('touchmove', hover); }
  function onEnd(evt){
    document.body.classList.remove('dragging'); document.removeEventListener('mousemove', hover); document.removeEventListener('touchmove', hover);
    document.querySelectorAll('.wtab.drop').forEach(t => t.classList.remove('drop'));
    const p = pointer(evt.originalEvent), tab = p && p.clientX != null && tabAt(p.clientX, p.clientY), c = byKey(evt.item.dataset.key);
    if (tab && c && tab.dataset.wk !== String(wk)) {
      c.week = weekVal(tab.dataset.wk); if (c.week == null) c.day = null;
      c.pos = 1e5; kit.set(true); render();
      say(`Moved ${c.number} to ${M.weekLabel(c.week, weeks[c.week])}.`, 'ok'); return;
    }
    $('board').querySelectorAll('ul[data-day]').forEach(ul => [...ul.children].forEach((li, i) => {
      const x = byKey(li.dataset.key); if (!x) return;
      if (wk !== 'none') x.day = ul.dataset.day ? +ul.dataset.day : null;
      x.pos = i + 1;
    }));
    kit.set(true); render();
  }

  // ---- one card: type, number, title, week, day, release ----
  let editing = null, isNew = false;
  function openCard(c, fresh){
    if (!c) return;
    editing = c; isNew = !!fresh;
    const opt = (list, v) => list.map(([k, w]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(w)}</option>`).join('');
    $('dlgTitle').textContent = fresh ? 'New card' : `${M.typeWord(c.type)} ${c.number}`;
    $('cType').innerHTML = opt(M.TYPES, c.type);
    $('cNum').value = c.number; $('cTitle').value = c.title;
    const nums = weekList().filter(n => n !== 'none');
    $('cWeek').innerHTML = opt([...nums.map(n => [n, M.weekLabel(n, weeks[n])]), ['none', 'No week']], c.week == null ? 'none' : c.week);
    $('cDay').innerHTML = opt([['', 'Unscheduled (tray)'], ...M.DAYS.map((d, i) => [i + 1, d])], c.day || '');
    $('cRelWrap').classList.toggle('hidden', !MIG); $('cRel').innerHTML = opt(M.RELEASE, c.release);
    $('cNum').disabled = !ED || (!MIG && !!c.id);
    $('cNum').title = !MIG && c.id ? 'Changing a number needs the database update for #121, so slide tags can follow' : '';
    $('cDel').classList.toggle('hidden', !ED || fresh);
    const note = () => { const v = $('cNum').value.trim();
      $('cNote').textContent = c.orig && v && v !== c.orig.number ? `On save, slides tagged ${c.orig.number} are retagged ${v}. The slide files in the repo are not changed.`
        : c.id ? 'Numbers stay with the card when you drag it.' : ''; };
    $('cNum').oninput = note; note();
    let was = c.type;   // a new card's suggested number follows its type until someone types one
    $('cType').onchange = () => { if (fresh && $('cNum').value === M.nextNumber(cards, was)) $('cNum').value = M.nextNumber(cards, $('cType').value); was = $('cType').value; };
    ['cType', 'cTitle', 'cWeek', 'cDay', 'cRel'].forEach(id => { $(id).disabled = !ED; });
    $('cOk').classList.toggle('hidden', !ED);
    $('dlg').showModal(); (ED ? $('cTitle') : $('cCancel')).focus();
  }
  function closeCard(apply){
    const c = editing; if (!c) return $('dlg').close();
    if (apply && ED) {
      const num = $('cNum').value.trim(), title = $('cTitle').value.trim();
      if (!num || !title) { $('cNote').textContent = 'A card needs a number and a title.'; return; }
      if (cards.some(x => x !== c && x.number === num)) { $('cNote').textContent = `Number ${num} is already on another card in ${year}.`; return; }
      const week = weekVal($('cWeek').value), day = $('cDay').value ? +$('cDay').value : null;
      if (week !== c.week || day !== c.day) c.pos = 1e5;
      Object.assign(c, { type: $('cType').value, number: num, title, week, day: week == null ? null : day, release: MIG ? $('cRel').value : c.release });
      if (isNew) cards.push(c);
      kit.set(true); render();
    }
    editing = null; $('dlg').close();
  }
  function removeCard(){
    const c = editing; if (!c) return;
    if (c.id && !confirm(`Remove ${c.number} ${c.title} when you save? A module tied to it keeps its steps but loses the lecture link. The lecture keeps a revision.`)) return;
    cards = cards.filter(x => x !== c); editing = null; $('dlg').close(); kit.set(true); render();
  }

  // ---- "No module, Create": a hidden module from the slides tagged with the saved number (as atlas_seed_modules) ----
  async function createModule(c, btn){
    if (!c || !c.id) return;
    btn.disabled = true;
    const steps = slides.filter(s => (s.lectures || []).includes(c.orig.number)).map(s => ({ kind: 'slide', slide: s.id }));
    try {
      ok(await G.c.rpc('atlas_save_module', { p_doc: { system: sys, lecture_id: c.id, title: c.orig.title, intro: '', steps }, p_note: 'created from the lecture calendar' }));
      await loadModules(); render();
      say(`Made a hidden module for ${c.orig.number} with ${steps.length} ${steps.length === 1 ? 'slide' : 'slides'}. Open it from the card to edit and show it.`, 'ok');
    } catch (e) { btn.disabled = false; say('Could not create the module: ' + e.message, 'err'); }
  }

  // ---- save: deletes, renumbers (slide tags follow), updates, inserts, weeks ----
  async function save(){
    if (!year) { inline($('saveMsg'), 'Pick or add an academic year first.'); return; }
    const bad = cards.find(c => !c.number.trim() || !c.title.trim());
    if (bad) { inline($('saveMsg'), `A card in ${M.weekLabel(bad.week, weeks[bad.week])} needs a number and a title.`); return; }
    const nums = cards.map(c => c.number), dup = nums.find((n, i) => nums.indexOf(n) !== i);
    if (dup) { inline($('saveMsg'), `Lecture number ${dup} appears twice in ${year}.`); return; }
    const plan = M.renumberPlan(cards);
    if (!MIG && plan && plan.length) { inline($('saveMsg'), 'Changing a lecture number needs the database update for #121, so slide tags follow. Put the old number back for now.'); return; }
    if (!plan) { inline($('saveMsg'), 'Two cards swap numbers. Give one a temporary number, save, then finish the swap.'); return; }
    const sorted = M.order(cards); sorted.forEach((c, i) => { c.sort = i + 1; });
    const keep = new Set(cards.filter(c => c.id).map(c => c.id)), gone = rows.filter(l => !keep.has(l.id));
    inline($('saveMsg'), 'Saving...', '');
    let done = 0, retagged = 0;
    try {
      for (const l of gone) { ok(await G.c.from('atlas_lectures').delete().eq('id', l.id).select('id')); done++; }
      for (const c of plan) { const r = ok(await G.c.rpc('atlas_renumber_lecture', { p_id: c.id, p_number: c.number })); retagged += (r && r.slides) || 0; done++; }
      for (const c of sorted.filter(x => x.id)) {
        const o = c.orig, extra = M.extraOf(c, MIG);
        if (o.week === c.week && o.title === c.title && o.sort === c.sort && M.sameJson(o.extra, extra)) continue;
        ok(await G.c.from('atlas_lectures').update({ week: c.week, title: c.title, sort: c.sort, extra }).eq('id', c.id).select('id')); done++;
      }
      for (const c of sorted.filter(x => !x.id)) {
        ok(await G.c.from('atlas_lectures').insert({ system_id: sys, academic_year: year, week: c.week, number: c.number, title: c.title, sort: c.sort,
          extra: M.extraOf(c, MIG) }).select('id')); done++;
      }
      if (MIG) for (const w of Object.values(weeks).filter(x => x.dirty)) {
        ok(await G.c.from('atlas_weeks').upsert({ system_id: sys, academic_year: year, week: w.week, label: w.label || null, start_date: w.start_date || null,
          released: !!w.released }, { onConflict: 'system_id,academic_year,week' }).select('week')); done++;
      }
      kit.set(false); await loadSystem(year);
      inline($('saveMsg'), (done ? `Saved ${done} ${done === 1 ? 'change' : 'changes'}.` : 'Nothing to save.')
        + (retagged ? ` Retagged ${retagged} ${retagged === 1 ? 'slide' : 'slides'} in the database (the repo slide files still carry the old numbers).` : ''), 'ok');
    } catch (e) {
      inline($('saveMsg'), `${e.message}${done ? ` (${done} earlier ${done === 1 ? 'change was' : 'changes were'} saved; reload to see where things stand)` : ''}`);
    }
  }

  // ---- import a schedule file (#124): parse, preview with a checkbox per row, then add to the unsaved calendar ----
  let imp = null;
  async function importFile(file){
    if (!file) return;
    try {
      imp = Admin.calImport.parse(JSON.parse(await file.text()), cards);
    } catch (e) { say('Could not read that file: ' + e.message, 'err'); return; }
    finally { $('impFile').value = ''; }
    const yr = year || imp.year;
    $('impNote').textContent = `${imp.items.length} rows for ${yr || 'this academic year'}${imp.block ? ' (file says block ' + imp.block + ')' : ''}. `
      + 'Professors, rooms and times are left out; lunch and self-directed learning are skipped. Untick anything you do not want. Nothing is stored until you save the calendar.';
    $('impRows').innerHTML = imp.items.map((x, i) => `<tr><td><input type="checkbox" data-i="${i}" checked aria-label="Add ${esc(x.number)}"></td>
      <td>${x.week}</td><td>${x.day ? M.DAYS[x.day - 1] : 'Tray'}</td><td>${esc(M.typeWord(x.type))}</td><td><code>${esc(x.number)}</code></td>
      <td>${esc(x.title)}</td><td class="note">${esc(x.note)}</td></tr>`).join('');
    $('impDlg').showModal();
  }
  function importApply(){
    if (!imp) return;
    if (!year) { year = imp.year; if (!years.includes(year)) years.unshift(year);
      $('year').innerHTML = years.map(v => `<option${v === year ? ' selected' : ''}>${esc(v)}</option>`).join(''); }
    const keep = new Set([...$('impRows').querySelectorAll('input:checked')].map(x => +x.dataset.i));
    let n = 0;
    imp.items.forEach((x, i) => { if (!keep.has(i)) return;
      const c = M.blank(x.week, x.day, x.type, x.number); c.title = x.title; c.pos = 1e4 + i; cards.push(c); extraWeeks.add(x.week); n++; });
    if (MIG) Object.entries(imp.weeks).forEach(([w, d]) => { const k = +w;
      if (!weeks[k] || !weeks[k].start_date) weeks[k] = Object.assign({ week: k, label: null, released: false }, weeks[k], { start_date: d, dirty: true }); });
    const first = Math.min(...[...keep].map(i => imp.items[i].week)); if (isFinite(first)) wk = first;
    imp = null; $('impDlg').close(); kit.set(n > 0); render();
    say(`Added ${n} ${n === 1 ? 'card' : 'cards'} from the file. Check the weeks, then Save.${MIG ? ' Imported weeks start as Draft.' : ''}`, 'ok');
  }

  // ---- start ----
  async function start(){
    G = await Admin.gate(); if (!G) return;
    ED = Admin.canEdit(G.profile);
    $('app').classList.remove('hidden');
    if (!ED) say(Admin.ROLE_NOTE.reviewer, 'warn');
    kit = Admin.editKit({ save, button: $('save'), editable: ED });
    $('dlgForm').onsubmit = e => { e.preventDefault(); closeCard(true); };
    $('cCancel').onclick = () => closeCard(false);
    $('dlg').addEventListener('cancel', () => { editing = null; });
    $('cDel').onclick = removeCard;
    $('importBtn').onclick = () => $('impFile').click();
    $('impFile').onchange = e => importFile(e.target.files[0]);
    $('impForm').onsubmit = e => { e.preventDefault(); importApply(); };
    $('impCancel').onclick = () => { imp = null; $('impDlg').close(); };
    $('newYear').onclick = () => {
      if (!kit.confirmLeave()) return;
      const y = (prompt('Academic year, like 2026-27') || '').trim(); if (!y) return;
      if (!/^\d{4}-\d{2}$/.test(y)) { say('Write the year like 2026-27.', 'err'); return; }
      year = y; if (!years.includes(y)) years.unshift(y);
      $('year').innerHTML = years.map(v => `<option${v === y ? ' selected' : ''}>${esc(v)}</option>`).join('');
      rows = []; cards = []; weeks = {}; extraWeeks = new Set(); wk = 1; kit.set(false); render();
    };
    if (!ED) Admin.readOnly($('app')); else { $('newYear').classList.remove('hidden'); $('importBtn').classList.remove('hidden'); }
    try {
      MIG = !(await G.c.from('atlas_weeks').select('week').limit(1)).error;   // the #121 migration is in
      $('noRelease').classList.toggle('hidden', MIG);
      const systems = ok(await G.c.from('atlas_systems').select('id, title, sort').order('sort'));
      const want = new URLSearchParams(location.search).get('system');   // lectures.html?system=<id> (nav, student pencils)
      sys = (systems.find(s => s.id === want) || systems.find(s => s.id === 'heme-onc') || systems[0] || {}).id || '';
      Admin.setSystem(sys); Admin.showsOn([['System page, By lecture tab', `system.html?system=${sys}`]], `system.html?system=${sys}`);
      $('sys').innerHTML = systems.map(s => `<option value="${esc(s.id)}"${s.id === sys ? ' selected' : ''}>${esc(s.title)}</option>`).join('');
      $('sys').disabled = $('year').disabled = false;
      $('sys').onchange = async () => { if (!kit.confirmLeave()) { $('sys').value = sys; return; } sys = $('sys').value; wk = null; Admin.setSystem(sys); kit.set(false); await loadSystem(); };
      $('year').onchange = async () => { if (!kit.confirmLeave()) { $('year').value = year; return; } wk = null; kit.set(false); await loadSystem($('year').value); };
      if (sys) await loadSystem();
      const add = new URLSearchParams(location.search).get('add');   // from the Modules page's empty block (#124)
      if (ED && add === 'week' && $('addWeek')) $('addWeek').click();
      if (ED && add === 'lecture') openCard(M.blank(wk === 'none' ? null : wk, null, 'lecture', M.nextNumber(cards, 'lecture')), true);
      if (ED && add === 'import') say('Pick the schedule file with "Import a schedule file". You see every row before anything is added.', 'ok');
    } catch (e) { say('Could not load lectures: ' + e.message, 'err'); }
    icons();
  }
  return { start };
})();
