// Tasks core (#86): what every page with tasks shares. Words and colors for status and priority, due dates in the
// browser's own calendar, deep links from a task to the exact thing it is about, the staff list, the "Assign a task"
// button and its quick-create dialog, and the dashboard's "Your tasks" card. The board itself is tasks.js.
// Needs admin.js (window.Admin) and wireframe/atlas-data.js. Plain JS, no build step.
window.Tasks = (() => {
  const { esc, ok, icons } = Admin;
  const STATUS = { todo: ['To do', 'circle'], in_progress: ['In progress', 'circle-dot'], waiting: ['Waiting', 'circle-pause'], done: ['Done', 'circle-check'] };
  const ORDER = ['todo', 'in_progress', 'waiting', 'done'];
  const PRIORITY = { high: 'High', normal: 'Normal', low: 'Low' };
  const KIND = { slide: 'Slide', structure: 'Structure', module: 'Module', quiz_item: 'Quiz question', ai_draft: 'AI draft' };
  const clean = v => String(v || '').replace(/\s*\u2014\s*/g, ', ').trim();   // the database refuses em dashes

  // ---- dates: due_date is a plain calendar day; "today" is the browser's ----
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const day = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
  const todayIso = () => iso(new Date());
  const addDays = (n, from) => { const d = from ? day(from) : new Date(); d.setDate(d.getDate() + n); return iso(d); };
  const daysLeft = t => t.due_date ? Math.round((day(t.due_date) - day(todayIso())) / 864e5) : null;
  const overdue = t => t.status !== 'done' && t.due_date != null && daysLeft(t) < 0;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const dayName = s => day(s).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  function dueText(t){
    if (!t.due_date && t.status !== 'done') return 'No due date';
    const n = daysLeft(t);
    if (t.status === 'done') return t.done_at ? 'Done ' + new Date(t.done_at).toLocaleDateString([], { month: 'short', day: 'numeric' }) : 'Done';
    return n < 0 ? `Overdue by ${plural(-n, 'day')}` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : n < 7 ? `Due ${day(t.due_date).toLocaleDateString([], { weekday: 'long' })}` : 'Due ' + dayName(t.due_date);
  }
  const dueClass = t => t.status === 'done' || !t.due_date ? '' : overdue(t) ? 'late' : daysLeft(t) <= 2 ? 'soon' : '';
  // My tasks order: open first; overdue on top; then soonest due, no date last; high priority first; oldest first
  const PR = { high: 0, normal: 1, low: 2 };
  const mineOrder = (a, b) => ((a.status === 'done') - (b.status === 'done')) || (overdue(b) - overdue(a))
    || ((a.due_date || '9999') < (b.due_date || '9999') ? -1 : (a.due_date || '9999') > (b.due_date || '9999') ? 1 : 0)
    || (PR[a.priority] - PR[b.priority]) || String(a.created_at || '').localeCompare(String(b.created_at || ''));

  // ---- people: names from atlas_staff_directory (any staff member may read it) ----
  let PEOPLE = null;
  async function people(c){
    if (PEOPLE) return PEOPLE;
    const r = await c.rpc('atlas_staff_directory'); PEOPLE = (r.data || []).slice();
    PEOPLE.sort((a, b) => (nameOfP(a)).localeCompare(nameOfP(b)));
    return PEOPLE;
  }
  const nameOfP = p => p.username || p.display_name || Atlas.shownName(p.email) || 'someone';
  const name = id => { const p = (PEOPLE || []).find(x => x.user_id === id); return id ? (p ? nameOfP(p) : 'someone') : 'nobody yet'; };
  const initials = id => name(id).replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?';

  // ---- links: the exact page and item a task is about (admin pages, relative to admin/) ----
  const E = encodeURIComponent;
  function url(t){
    const s = E(t.link_slide || '');
    if (isOutlineTask(t)) return `review.html?slide=${s}&need=1`;   // outline checks open the minimal task screen
    switch (t.link_kind) {
      case 'slide': return `slide.html?id=${s}`;
      case 'structure': return `review.html?slide=${s}&region=${E(t.link_region || '')}`;   // the same one-at-a-time check screen (Dec 18)
      case 'module': return `module-edit.html?id=${E(t.link_module || '')}${t.link_step ? '&step=' + t.link_step : ''}`;
      case 'quiz_item': return `quizzes.html?slide=${s}&item=${t.link_item}`;
      case 'ai_draft': return `review.html?slide=${s}&draft=${E(t.link_shape || '')}`;
      default: return '';
    }
  }
  const OPEN = { slide: 'Open the slide', structure: 'Open the structure', module: 'Open the module', quiz_item: 'Open the quiz question', ai_draft: 'Open the AI draft' };
  const linkWord = t => isOutlineTask(t) ? 'Check the outlines' : t.link_kind === 'module' && t.link_step ? 'Open the module step' : OPEN[t.link_kind] || '';
  const ICON = { slide: 'microscope', structure: 'crosshair', module: 'list-ordered', quiz_item: 'list-checks', ai_draft: 'sparkles' };
  // the link as a button: "Open the structure: White pulp, Spleen"
  const linkBtn = (t, cls = 'btn sm') => t.link_kind ? `<a class="${cls} tlink" href="${esc(url(t))}" data-kind="${esc(t.link_kind)}"><i data-lucide="${ICON[t.link_kind]}"></i>
    <span>${esc(linkWord(t))}${t.link_label ? `<span class="what">: ${esc(t.link_label)}</span>` : ''}</span></a>` : '';
  const LINK_KEYS = ['link_kind', 'link_slide', 'link_region', 'link_module', 'link_step', 'link_item', 'link_shape', 'link_label'];

  const chip = s => `<span class="tchip s-${esc(s)}"><i data-lucide="${(STATUS[s] || STATUS.todo)[1]}"></i>${esc((STATUS[s] || [s])[0])}</span>`;
  const prio = p => p && p !== 'normal' ? `<span class="tprio p-${esc(p)}">${p === 'high' ? '<i data-lucide="arrow-up"></i>' : '<i data-lucide="arrow-down"></i>'}${esc(PRIORITY[p])} priority</span>` : '';
  const due = t => `<span class="tdue ${dueClass(t)}"><i data-lucide="${overdue(t) ? 'alarm-clock' : t.status === 'done' ? 'circle-check' : 'calendar'}"></i>${esc(dueText(t))}</span>`;
  // a status change: the one call both assignees and editors use (atlas_set_task_status checks who may)
  // ---- progress on "check the unsure AI outlines" tasks: how many of the slide's unsure outlines have been decided since the
  // task was made. A task counts as one when it links a slide and its details point at the drafts page with need=1 (#139).
  // Unsure = an AI outline under 85% confidence; decided = no longer ai_draft, changed after the task was created.
  const isOutlineTask = t => t.link_kind === 'slide' && !!t.link_slide && /drafts\.html[^"]*need=1/.test(String(t.details_html || ''));
  const AI_HIGH = 0.85;
  async function progress(c, tasks){
    const want = (tasks || []).filter(isOutlineTask), out = {};
    if (!want.length) return out;
    const ids = [...new Set(want.map(t => t.link_slide))];
    let slides = [];
    try { slides = ok(await c.from('atlas_slides').select('id, regions:atlas_regions(shapes:atlas_shapes(status, confidence, updated_at))').in('id', ids)) || []; }
    catch (e) { return out; }   // progress is a nicety: a failed read just leaves it off
    const shapes = Object.fromEntries(slides.map(s => [s.id, (s.regions || []).flatMap(r => r.shapes || [])]));
    want.forEach(t => {
      const unsure = (shapes[t.link_slide] || []).filter(x => x.confidence != null && +x.confidence < AI_HIGH);
      const left = unsure.filter(x => x.status === 'ai_draft').length;
      const done = unsure.filter(x => x.status !== 'ai_draft' && String(x.updated_at || '') >= String(t.created_at || '')).length;
      out[t.id] = { done, total: done + left, left };
    });
    return out;
  }
  // Caleb, Dec 18, 2026: a finished task leaves the list. An outline-check task with every outline decided is marked done
  // (atlas_set_task_status, so it keeps its history) the next time anyone who may change it opens the dashboard or Tasks.
  async function autoClose(c, profile, tasks, prog){
    const fin = (tasks || []).filter(t => t.status !== 'done' && prog[t.id] && prog[t.id].total && !prog[t.id].left && canStatus(profile, t));
    for (const t of fin) { try { await setStatus(c, t.id, 'done'); t.status = 'done'; } catch (e) { /* stays open; nothing lost */ } }
    return fin.length;
  }
  // "30 of 103 checked" with a thin bar (always the words too, never the bar alone)
  const bar = p => !p || !p.total ? '' : `<span class="tprog${p.left ? '' : ' all'}" title="${p.left ? plural(p.left, 'outline') + ' left' : 'All checked'}">
    <span class="pbar" aria-hidden="true"><i style="width:${Math.round(p.done / p.total * 100)}%"></i></span>${p.left ? `${p.done} of ${p.total} checked, ${p.left} left` : `All ${p.total} checked`}</span>`;

  const setStatus = async (c, id, status) => ok(await c.rpc('atlas_set_task_status', { p_id: id, p_status: status }));
  // may this person change this task's status? editors always, anyone else only on their own task
  const canStatus = (profile, t) => !!profile && (Admin.canEdit(profile) || t.assignee === profile.user_id);
  // the one-click buttons for a task, by its status
  function quickActs(t){
    const b = (s, label, icon, primary) => `<button type="button" class="btn sm${primary ? ' primary' : ''}" data-st="${s}"><i data-lucide="${icon}"></i>${label}</button>`;
    if (t.status === 'todo') return b('in_progress', 'Start', 'play', true) + b('waiting', 'Waiting', 'circle-pause') + b('done', 'Mark done', 'check');
    if (t.status === 'in_progress') return b('done', 'Mark done', 'check', true) + b('waiting', 'Waiting', 'circle-pause');
    if (t.status === 'waiting') return b('in_progress', 'Resume', 'play', true) + b('done', 'Mark done', 'check');
    return b('todo', 'Reopen', 'rotate-ccw');
  }

  // ---- "Assign a task": a button any page can print (editors only); a click opens the quick-create dialog ----
  // link: { link_kind, link_slide, link_region, link_module, link_step, link_item, link_shape, link_label }, plus title and details
  const button = (profile, link, title, { details = '', small = true, label = 'Assign a task', icon = false } = {}) => Admin.canEdit(profile)
    ? `<button type="button" class="btn${small ? ' sm' : ''}${icon ? ' icon' : ''} assign" data-assign="${esc(JSON.stringify(Object.assign({}, link, { title, details })))}"
        title="${esc(label)}"><i data-lucide="clipboard-plus"></i>${icon ? `<span class="sr">${esc(label)}</span>` : esc(label)}</button>` : '';
  let dlg = null, pending = null, onDone = null;
  const toHtml = t => clean(t) ? clean(t).split(/\n\s*\n/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') : null;
  function build(){
    document.body.insertAdjacentHTML('beforeend', `<dialog id="taskDlg" class="taskdlg" data-sec="tasks" aria-labelledby="tdHead">
      <form id="tdForm" novalidate><header><span class="ttile" aria-hidden="true"><i data-lucide="clipboard-plus"></i></span><b id="tdHead">Assign a task</b>
        <button type="button" class="btn sm quiet" id="tdX"><i data-lucide="x"></i>Close</button></header>
      <div class="tdbody"><div class="tdlink" id="tdLink"></div>
        <label class="f"><span>What needs doing</span><input type="text" id="tdName" maxlength="200" autocomplete="off"></label>
        <div class="tdrow"><label class="f"><span>Assign to</span><select id="tdWho"></select></label>
          <div class="f"><label for="tdDue">Due</label><input type="date" id="tdDue">
            <div class="quick" role="group" aria-label="Pick a due date">${[['0', 'Today'], ['1', 'Tomorrow'], ['7', 'In a week'], ['14', 'In two weeks'], ['', 'No date']]
              .map(([n, w]) => `<button type="button" class="qd" data-days="${n}">${w}</button>`).join('')}</div></div></div>
        <fieldset class="f seg"><legend>Priority</legend>${['low', 'normal', 'high'].map(p => `<label><input type="radio" name="tdPri" value="${p}"><span>${PRIORITY[p]}</span></label>`).join('')}</fieldset>
        <label class="f"><span>Details <small>(optional; you can add pictures and formatting later on the task)</small></span><textarea id="tdDetails" rows="3"></textarea></label>
        <p class="msg" id="tdMsg"></p></div>
      <footer><button type="button" class="btn" id="tdCancel">Cancel</button><button type="submit" class="btn primary" id="tdGo"><i data-lucide="send"></i>Assign task</button></footer></form></dialog>`);
    dlg = document.getElementById('taskDlg');
    const close = () => { dlg.close(); };
    dlg.querySelector('#tdX').onclick = close; dlg.querySelector('#tdCancel').onclick = close;
    dlg.addEventListener('close', () => { if (pending) { const p = pending; pending = null; p(null); } });
    dlg.querySelectorAll('.qd').forEach(b => b.onclick = () => { dlg.querySelector('#tdDue').value = b.dataset.days === '' ? '' : addDays(+b.dataset.days); });
    dlg.querySelector('#tdForm').onsubmit = e => { e.preventDefault(); submit(); };
    icons();
  }
  let LINK = {};
  function paintLink(){
    const el = dlg.querySelector('#tdLink');
    el.innerHTML = LINK.link_kind ? `<span class="eyebrow">About</span><span class="kind" data-kind="${esc(LINK.link_kind)}"><i data-lucide="${ICON[LINK.link_kind]}"></i>${esc(KIND[LINK.link_kind])}${LINK.link_kind === 'module' && LINK.link_step ? ' step ' + LINK.link_step : ''}</span>
      <b>${esc(LINK.link_label || '')}</b><button type="button" class="btn sm quiet" id="tdUnlink" title="Make the task without this link">Remove link</button>` : '';
    el.classList.toggle('hidden', !LINK.link_kind);
    if (LINK.link_kind) el.querySelector('#tdUnlink').onclick = () => { LINK = {}; paintLink(); };
    icons();
  }
  // open the dialog; resolves with the new task row, or null when cancelled
  async function create(link = {}, { title = '', details = '', done } = {}){
    if (!dlg) build();
    const c = await Atlas.client(), list = await people(c);
    LINK = Object.fromEntries(LINK_KEYS.filter(k => link[k] != null && link[k] !== '').map(k => [k, link[k]]));
    paintLink(); onDone = done || null;
    const last = localStorage.getItem('atlas-task-assignee');
    const pick = list.some(p => p.user_id === last) ? last : (list.find(p => p.role === 'editor') || {}).user_id || '';
    dlg.querySelector('#tdWho').innerHTML = '<option value="">Pick a person</option>' + list.map(p => `<option value="${esc(p.user_id)}"${p.user_id === pick ? ' selected' : ''}>${esc(nameOfP(p))}${p.display_name && p.username ? ' (' + esc(p.display_name) + ')' : ''}</option>`).join('');
    dlg.querySelector('#tdName').value = title; dlg.querySelector('#tdDetails').value = details || '';
    dlg.querySelector('#tdDue').value = addDays(7);
    dlg.querySelector('input[name="tdPri"][value="normal"]').checked = true;
    Admin.inline(dlg.querySelector('#tdMsg'), '', '');
    dlg.querySelector('#tdGo').disabled = false;
    dlg.showModal(); dlg.querySelector('#tdName').focus(); dlg.querySelector('#tdName').select();
    return new Promise(r => { pending = r; });
  }
  async function submit(){
    const v = id => dlg.querySelector(id).value, msg = dlg.querySelector('#tdMsg'), go = dlg.querySelector('#tdGo');
    const title = clean(v('#tdName')), who = v('#tdWho');
    if (!title) { Admin.inline(msg, 'Give the task a short name, for example "Check the white pulp outline".'); dlg.querySelector('#tdName').focus(); return; }
    if (!who) { Admin.inline(msg, 'Pick who should do it.'); dlg.querySelector('#tdWho').focus(); return; }
    go.disabled = true; Admin.inline(msg, 'Saving...', '');
    const row = Object.assign({ title, assignee: who, due_date: v('#tdDue') || null, priority: dlg.querySelector('input[name="tdPri"]:checked').value,
      status: 'todo', details_html: toHtml(v('#tdDetails')), sort: Date.now() }, LINK);
    try {
      const c = await Atlas.client(), got = ok(await c.from('atlas_tasks').insert(row).select());
      const t = Array.isArray(got) ? got[0] : got;
      localStorage.setItem('atlas-task-assignee', who);
      const p = pending; pending = null; dlg.close();
      Admin.say(`Task assigned to ${name(who)}: "${title}". It is on the task board.`, 'ok');
      Admin.taskBadge(c); if (onDone) onDone(t); if (p) p(t);
    } catch (e) { go.disabled = false; Admin.inline(msg, 'Could not save the task: ' + e.message); }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-assign]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    let a = {}; try { a = JSON.parse(b.dataset.assign); } catch (x) { /* fine: an empty task */ }
    create(a, { title: a.title, details: a.details });
  }, true);

  // ---- the dashboard's "Your tasks" card: the next three due, each opening the task, with its link ----
  async function dash(c, profile, el){
    if (!el) return;
    let mine = [];
    try { await people(c); mine = (ok(await c.rpc('atlas_my_tasks', { p_today: todayIso() })) || []).filter(t => t.status !== 'done').sort(mineOrder); }
    catch (e) { el.classList.add('hidden'); return; }   // before the #86 migration: no card
    const prog0 = await progress(c, mine);
    if (await autoClose(c, profile, mine, prog0)) mine = mine.filter(t => t.status !== 'done');
    const late = mine.filter(overdue).length, next = mine.slice(0, 3), prog = prog0;
    el.classList.remove('hidden'); el.classList.toggle('has-late', late > 0);
    el.innerHTML = `<div class="cardhead"><span class="itile" aria-hidden="true"><i data-lucide="list-todo"></i></span><h3>Your tasks</h3>
        <span class="note">${mine.length ? `${plural(mine.length, 'open task')}${late ? `, <b class="late">${late} overdue</b>` : ''}` : 'Nothing assigned to you right now.'}</span>
        <a class="btn sm" href="tasks.html">${mine.length > 3 ? `See all ${mine.length}` : 'Open my tasks'}</a></div>
      ${next.length ? `<ul class="dtasks">${next.map(t => `<li class="${overdue(t) ? 'late' : ''}"><a class="tt" href="tasks.html?task=${esc(t.id)}">${esc(t.title)}</a>
        <span class="meta">${due(t)}${prio(t.priority)}${t.status !== 'todo' ? chip(t.status) : ''}<span class="from">From ${esc(name(t.created_by))}</span>${bar(prog[t.id])}</span>
        ${linkBtn(t, 'btn sm quiet')}</li>`).join('')}</ul>` : `<p class="dnone">When someone assigns you something, it shows up here and in Tasks on the left.</p>`}`;
    icons();
  }

  return { STATUS, ORDER, PRIORITY, KIND, ICON, clean, todayIso, addDays, daysLeft, overdue, dueText, dueClass, dayName, mineOrder, plural, people, name, initials,
    nameOfP, url, linkWord, linkBtn, chip, prio, due, setStatus, canStatus, quickActs, button, create, dash, toHtml, LINK_KEYS, progress, bar, isOutlineTask, autoClose,
    get list(){ return PEOPLE || []; } };
})();
