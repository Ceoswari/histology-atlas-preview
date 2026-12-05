// Lectures editor (admin/lectures.html, #82 phase 3). One table per system and academic year: inline edit of week,
// number and title, add, delete and drag to reorder, all applied on Save (deletes, then updates, then inserts).
// Each changed row gets a revision from the database trigger, so a deleted lecture can be restored from the dashboard.
Admin.lectures = (() => {
  const { $, esc, icons, ok, say, inline } = Admin;
  let G = null, ED = false, kit = null, sys = '', year = '', rows = [], years = [], sortRows = null;

  async function loadSystem(keepYear){
    const all = ok(await G.c.from('atlas_lectures').select('id, academic_year, week, number, title, sort').eq('system_id', sys).order('sort'));
    years = [...new Set(all.map(l => l.academic_year))].sort().reverse();
    if (keepYear && !years.includes(keepYear)) years.unshift(keepYear);
    year = keepYear && years.includes(keepYear) ? keepYear : years[0] || '';
    $('year').innerHTML = years.length ? years.map(y => `<option${y === year ? ' selected' : ''}>${esc(y)}</option>`).join('') : '<option value="">(none yet)</option>';
    rows = all.filter(l => l.academic_year === year);
    render();
  }
  const rowHtml = l => `<tr data-id="${esc(l.id || '')}"><td><span class="handle" title="Drag to reorder"${ED ? '' : ' hidden'}><i data-lucide="grip-vertical"></i></span></td>
    <td><input type="number" class="num" data-k="week" min="1" max="60" value="${l.week == null ? '' : esc(l.week)}" aria-label="Week"></td>
    <td><input type="text" data-k="number" value="${esc(l.number)}" placeholder="15 or 21-22" aria-label="Number" style="width:120px"></td>
    <td><input type="text" data-k="title" value="${esc(l.title)}" aria-label="Title"></td>
    <td class="actions"><button class="btn sm icon danger" data-act="rm" data-edit title="Delete this lecture"><i data-lucide="trash-2"></i><span class="sr">Delete this lecture</span></button></td></tr>`;
  function render(){
    $('rows').innerHTML = rows.length ? rows.map(rowHtml).join('')
      : `<tr class="none"><td colspan="5" class="empty">${year ? 'No lectures for ' + esc(year) + ' yet.' : 'No lectures for this system yet. Add the first one below.'}</td></tr>`;
    wire();
    if (!ED) Admin.readOnly($('form'));
  }
  function wire(){
    $('rows').querySelectorAll('[data-act="rm"]').forEach(b => b.onclick = () => {
      const tr = b.closest('tr'), name = tr.querySelector('[data-k="number"]').value + ' ' + tr.querySelector('[data-k="title"]').value;
      if (tr.dataset.id && !confirm(`Delete lecture ${name.trim()} when you save? A module tied to it keeps its steps but loses the lecture link.`)) return;
      tr.remove(); kit.set(true);
    });
    if (sortRows) sortRows.destroy();
    sortRows = ED && window.Sortable ? new Sortable($('rows'), { handle: '.handle', animation: 120, onEnd: () => kit.set(true) }) : null;
    icons();
  }
  async function save(){
    const now = [...$('rows').querySelectorAll('tr[data-id]')].map((tr, i) => {
      const v = k => tr.querySelector(`[data-k="${k}"]`).value.trim();
      return { id: tr.dataset.id || null, week: v('week') === '' ? null : +v('week'), number: v('number'), title: v('title'), sort: i + 1 };
    });
    const bad = now.findIndex(l => !l.number || !l.title);
    if (bad >= 0) { inline($('saveMsg'), `Row ${bad + 1}: a lecture needs a number and a title.`); return; }
    const nums = now.map(l => l.number), dup = nums.find((n, i) => nums.indexOf(n) !== i);
    if (dup) { inline($('saveMsg'), `Lecture number ${dup} appears twice in ${year}.`); return; }
    if (!year) { inline($('saveMsg'), 'Pick or add an academic year first.'); return; }
    const keep = new Set(now.filter(l => l.id).map(l => l.id)), gone = rows.filter(l => !keep.has(l.id));
    inline($('saveMsg'), 'Saving...', '');
    let done = 0;
    try {
      for (const l of gone) { ok(await G.c.from('atlas_lectures').delete().eq('id', l.id).select('id')); done++; }
      for (const l of now.filter(x => x.id)) {
        const o = rows.find(x => x.id === l.id);
        if (o.week === l.week && o.number === l.number && o.title === l.title && o.sort === l.sort) continue;
        ok(await G.c.from('atlas_lectures').update({ week: l.week, number: l.number, title: l.title, sort: l.sort }).eq('id', l.id).select('id')); done++;
      }
      for (const l of now.filter(x => !x.id)) {
        ok(await G.c.from('atlas_lectures').insert({ system_id: sys, academic_year: year, week: l.week, number: l.number, title: l.title, sort: l.sort }).select('id')); done++;
      }
      kit.set(false); await loadSystem(year);
      inline($('saveMsg'), done ? `Saved ${done} ${done === 1 ? 'change' : 'changes'}.` : 'Nothing to save.', 'ok');
    } catch (e) {
      inline($('saveMsg'), `${e.message}${done ? ` (${done} earlier ${done === 1 ? 'change was' : 'changes were'} saved)` : ''}`);
    }
  }

  async function start(){
    G = await Admin.gate(); if (!G) return;
    ED = Admin.canEdit(G.profile);
    $('app').classList.remove('hidden');
    if (!ED) say(Admin.ROLE_NOTE.reviewer, 'warn');
    kit = Admin.editKit({ save, button: $('save'), editable: ED });
    $('rows').addEventListener('input', () => kit.set(true));
    $('addRow').onclick = () => {
      const none = $('rows').querySelector('tr.none'); if (none) none.remove();
      $('rows').insertAdjacentHTML('beforeend', rowHtml({ id: '', week: null, number: '', title: '' })); wire(); kit.set(true);
      $('rows').lastElementChild.querySelector('[data-k="number"]').focus();
    };
    $('newYear').onclick = () => {
      if (!kit.confirmLeave()) return;
      const y = (prompt('Academic year, like 2026-27') || '').trim(); if (!y) return;
      if (!/^\d{4}-\d{2}$/.test(y)) { say('Write the year like 2026-27.', 'err'); return; }
      year = y; if (!years.includes(y)) years.unshift(y);
      $('year').innerHTML = years.map(v => `<option${v === y ? ' selected' : ''}>${esc(v)}</option>`).join('');
      rows = []; kit.set(false); render();
    };
    if (!ED) Admin.readOnly($('app')); else $('newYear').classList.remove('hidden');
    try {
      const systems = ok(await G.c.from('atlas_systems').select('id, title, sort').order('sort'));
      const want = new URLSearchParams(location.search).get('system');   // lectures.html?system=<id> (nav, student pencils)
      sys = (systems.find(s => s.id === want) || systems.find(s => s.id === 'heme-onc') || systems[0] || {}).id || '';
      Admin.setSystem(sys); Admin.showsOn([['System page, By lecture tab', `system.html?system=${sys}`]], `system.html?system=${sys}`);
      $('sys').innerHTML = systems.map(s => `<option value="${esc(s.id)}"${s.id === sys ? ' selected' : ''}>${esc(s.title)}</option>`).join('');
      $('sys').disabled = $('year').disabled = false;
      $('sys').onchange = async () => { if (!kit.confirmLeave()) { $('sys').value = sys; return; } sys = $('sys').value; Admin.setSystem(sys); kit.set(false); await loadSystem(); };
      $('year').onchange = async () => { if (!kit.confirmLeave()) { $('year').value = year; return; } kit.set(false); await loadSystem($('year').value); };
      if (sys) await loadSystem();
    } catch (e) { say('Could not load lectures: ' + e.message, 'err'); }
    icons();
  }
  return { start };
})();
