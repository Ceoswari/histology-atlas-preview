// Task board (admin/tasks.html, #86). Three views of atlas_tasks: My tasks (the default: your open tasks, overdue on top,
// one-click Start / Waiting / Mark done), Board (columns by status, drag or "Move to"), Due soon (two weeks at a glance, then
// grouped by when). Filters for person, priority and due window live in the URL. A task opens in the drawer on the right
// (tasks.html?task=<id>): rich details, the link to what it is about, comments, history and the due date.
// Status changes go through atlas_set_task_status (editors, or the assignee); everything else is a plain update (editors).
Admin.tasks = (() => {
  const { $, esc, icons, when, ok, say } = Admin;
  const T = Tasks, Q = new URLSearchParams(location.search);
  let G = null, ED = false, ADMIN = false, me = '', all = [], ncom = {}, prog = {}, view = 'mine', openId = null, sorts = [];
  const F = { who: Q.get('who') || '', pri: Q.get('pri') || '', due: Q.get('due') || '' };

  function url(){
    const q = new URLSearchParams(); if (view !== 'mine') q.set('view', view);
    Object.entries(F).forEach(([k, v]) => { if (v) q.set(k, v); }); if (openId) q.set('task', openId);
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
  }
  const whoId = () => F.who === 'me' ? me : F.who;
  // does a task pass the filters? (My tasks ignores the person filter: it is always you)
  function pass(t, mine){
    if (!mine && F.who && t.assignee !== whoId()) return false;
    if (F.pri && t.priority !== F.pri) return false;
    const n = T.daysLeft(t);
    if (F.due === 'overdue') return T.overdue(t);
    if (F.due === 'none') return !t.due_date;
    if (F.due) return n != null && n >= 0 && n <= +F.due;
    return true;
  }
  const filtered = () => !!(F.who || F.pri || F.due);
  const canSt = t => T.canStatus(G.profile, t);
  const comments = t => ncom[t.id] ? `<span class="tcom" title="${T.plural(ncom[t.id], 'comment')}"><i data-lucide="message-square"></i>${ncom[t.id]}</span>` : '';

  // ---- My tasks: a plain list a professor reads at a glance ----
  function row(t){
    return `<li class="trow s-${esc(t.status)}${T.overdue(t) ? ' late' : ''}" data-id="${esc(t.id)}">
      <span class="rail" aria-hidden="true"></span>
      <div class="tmain"><button type="button" class="tt" data-open>${esc(t.title)}</button>
        <div class="meta">${T.chip(t.status)}${T.due(t)}${T.prio(t.priority)}<span class="from">From ${esc(T.name(t.created_by))}</span>${comments(t)}</div>
        ${t.status !== 'done' ? T.bar(prog[t.id]) : ''}
        ${t.link_kind ? `<div class="tl">${T.linkBtn(t)}</div>` : ''}</div>
      <div class="tacts">${canSt(t) ? T.quickActs(t) : ''}</div></li>`;
  }
  function renderMine(){
    const list = all.filter(t => t.assignee === me && pass(t, true)).sort(T.mineOrder);
    const open = list.filter(t => t.status !== 'done'), done = list.filter(t => t.status === 'done')
      .sort((a, b) => String(b.done_at || '').localeCompare(String(a.done_at || ''))).slice(0, 5);
    const late = open.filter(T.overdue).length, week = open.filter(t => !T.overdue(t) && t.due_date && T.daysLeft(t) <= 7).length;
    $('v-mine').innerHTML = (open.length ? `<div class="msum" aria-label="Summary"><span><b>${open.length}</b> open</span>
        <span class="${late ? 'late' : 'zero'}"><b>${late}</b> overdue</span><span class="${week ? '' : 'zero'}"><b>${week}</b> due in the next 7 days</span></div>
        <ul class="tlist" id="mineList">${open.map(row).join('')}</ul>`
      : `<div class="empty-state"><b>${filtered() ? 'No open tasks of yours match these filters' : 'Nothing on your list'}</b>
        <p>${filtered() ? 'Clear the filters to see all of your tasks.' : 'When someone assigns you a task, it shows up here, with its due date and a button that opens the exact slide, structure or module.'}</p></div>`)
      + (done.length ? `<h2 class="sec tdone-h">Done lately</h2><ul class="tlist done" id="doneList">${done.map(row).join('')}</ul>` : '');
    icons();
  }

  // ---- Board: columns by status; drag a card, or use its "Move to" menu ----
  const byBoard = (a, b) => (a.sort - b.sort) || String(a.created_at || '').localeCompare(String(b.created_at || ''));
  function card(t){
    const lock = !canSt(t);
    return `<li class="tcard${T.overdue(t) ? ' late' : ''}${lock ? ' locked' : ''}" data-id="${esc(t.id)}" data-pri="${esc(t.priority)}">
      <button type="button" class="tt" data-open>${esc(t.title)}</button>
      <div class="meta">${T.due(t)}${T.prio(t.priority)}</div>
      ${t.status !== 'done' ? T.bar(prog[t.id]) : ''}
      <div class="cfoot"><span class="who" title="Assigned to ${esc(T.name(t.assignee))}"><span class="av" aria-hidden="true">${esc(T.initials(t.assignee))}</span>${esc(T.name(t.assignee))}</span>
        ${t.link_kind ? `<a class="lk" href="${esc(T.url(t))}" title="${esc(T.linkWord(t) + (t.link_label ? ': ' + t.link_label : ''))}"><i data-lucide="${T.ICON[t.link_kind]}"></i><span class="sr">${esc(T.linkWord(t))}</span></a>` : ''}
        ${comments(t)}
        <select class="moveto" data-move aria-label="Move ${esc(t.title)} to another column"${lock ? ' disabled title="Only the assignee or an editor can move it"' : ''}>
          ${T.ORDER.map(s => `<option value="${s}"${s === t.status ? ' selected' : ''}>${T.STATUS[s][0]}</option>`).join('')}</select></div></li>`;
  }
  function renderBoard(){
    const list = all.filter(t => pass(t));
    sorts.forEach(s => s.destroy()); sorts = [];
    $('v-board').innerHTML = `<div class="board">${T.ORDER.map(s => {
      let L = list.filter(t => t.status === s).sort(byBoard), more = 0;
      if (s === 'done') { L = L.sort((a, b) => String(b.done_at || '').localeCompare(String(a.done_at || ''))); more = Math.max(0, L.length - 20); L = L.slice(0, 20); }
      return `<section class="col s-${s}" aria-label="${T.STATUS[s][0]}"><header>${T.chip(s)}<span class="n">${L.length + more}</span></header>
        <ul class="cards" data-status="${s}">${L.map(card).join('')}</ul>
        ${more ? `<p class="note more">${more} older done ${more === 1 ? 'task' : 'tasks'} not shown.</p>` : ''}</section>`; }).join('')}</div>`;
    if (window.Sortable) document.querySelectorAll('#v-board .cards').forEach(ul => sorts.push(new Sortable(ul, {
      group: 'tasks', sort: ED, animation: 120, draggable: '.tcard', filter: '.locked, select, a', preventOnFilter: false,
      ghostClass: 'ghost', chosenClass: 'chosen', onEnd: dropped })));
    icons();
  }
  async function dropped(e){
    const id = e.item.dataset.id, to = e.to.dataset.status, from = e.from.dataset.status, t = all.find(x => x.id === id);
    if (!t || (to === from && e.oldIndex === e.newIndex)) return;
    const p = e.item.previousElementSibling, n = e.item.nextElementSibling, sv = el => (all.find(x => x.id === el.dataset.id) || {}).sort;
    const sort = p && n ? (sv(p) + sv(n)) / 2 : p ? sv(p) + 1 : n ? sv(n) - 1 : t.sort;
    await change(t, to !== from ? to : null, ED ? sort : null);
  }

  // ---- Due soon: the next two weeks as a strip, then every open task grouped by when it is due ----
  const GROUPS = [['late', 'Overdue', t => T.overdue(t)], ['today', 'Today', t => T.daysLeft(t) === 0], ['tomorrow', 'Tomorrow', t => T.daysLeft(t) === 1],
    ['week', 'Later this week', t => T.daysLeft(t) >= 2 && T.daysLeft(t) <= 7], ['later', 'Later', t => T.daysLeft(t) > 7], ['none', 'No due date', t => !t.due_date]];
  function soonRow(t){
    const d = t.due_date ? new Date(...t.due_date.split('-').map((x, i) => i === 1 ? x - 1 : +x)) : null;
    return `<li class="srow${T.overdue(t) ? ' late' : ''}" data-id="${esc(t.id)}">
      <span class="dblock" aria-hidden="true">${d ? `<b>${d.getDate()}</b><span>${d.toLocaleDateString([], { month: 'short' })}</span>` : '<b>&middot;</b><span>no date</span>'}</span>
      <div class="tmain"><button type="button" class="tt" data-open>${esc(t.title)}</button>
        <div class="meta">${T.due(t)}${T.chip(t.status)}${T.prio(t.priority)}<span class="from">For ${esc(T.name(t.assignee))}</span>${comments(t)}</div></div>
      <div class="tl">${T.linkBtn(t, 'btn sm quiet')}</div></li>`;
  }
  function renderSoon(){
    const list = all.filter(t => t.status !== 'done' && pass(t)).sort(T.mineOrder);
    const days = [...Array(14)].map((_, i) => T.addDays(i)), late = list.filter(T.overdue).length;
    const strip = `<ol class="strip" aria-label="The next two weeks">${late ? `<li class="late"><span class="wd">Overdue</span><b>${late}</b><span class="c">${late === 1 ? 'task' : 'tasks'}</span></li>` : ''}
      ${days.map((d, i) => { const n = list.filter(t => t.due_date === d).length, dt = new Date(...d.split('-').map((x, k) => k === 1 ? x - 1 : +x));
        return `<li class="${n ? 'has' : ''}${i === 0 ? ' today' : ''}${[0, 6].includes(dt.getDay()) ? ' wkend' : ''}" title="${esc(T.dayName(d))}: ${T.plural(n, 'task')}">
          <span class="wd">${i === 0 ? 'Today' : dt.toLocaleDateString([], { weekday: 'short' })}</span><b>${dt.getDate()}</b><span class="c">${n ? T.plural(n, 'task') : ''}</span></li>`; }).join('')}</ol>`;
    $('v-soon').innerHTML = list.length ? strip + GROUPS.map(([k, w, f]) => { const L = list.filter(f);
      return L.length ? `<section class="sgroup g-${k}"><h3>${w} <span class="n">${L.length}</span></h3><ul class="slist">${L.map(soonRow).join('')}</ul></section>` : ''; }).join('')
      : `<div class="empty-state"><b>Nothing due${filtered() ? ' that matches these filters' : ''}</b><p>Open tasks with a due date show up here, soonest first.</p></div>`;
    icons();
  }

  function render(){
    const mine = all.filter(t => t.assignee === me && t.status !== 'done');
    $('nMine').textContent = mine.length || ''; $('nMine').classList.toggle('late', mine.some(T.overdue));
    $('nBoard').textContent = all.filter(t => t.status !== 'done').length || '';
    $('nSoon').textContent = all.filter(t => t.status !== 'done' && t.due_date && T.daysLeft(t) <= 7).length || '';
    document.querySelectorAll('.ttabs [role="tab"]').forEach(b => { const on = b.dataset.view === view; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== view; });
    $('fWho').closest('label').classList.toggle('hidden', view === 'mine');   // My tasks is always yours
    $('fClear').classList.toggle('hidden', !filtered());
    const shown = view === 'mine' ? all.filter(t => t.assignee === me && pass(t, true)) : all.filter(t => pass(t) && (view === 'board' || t.status !== 'done'));
    $('fCount').textContent = filtered() ? `${T.plural(shown.length, 'task')} match` : '';
    ({ mine: renderMine, board: renderBoard, soon: renderSoon })[view]();
    url();
  }

  // one change from any view: a new status (atlas_set_task_status), a new place in its column (editors), or both
  async function change(t, status, sort){
    try {
      if (status && status !== t.status) await T.setStatus(G.c, t.id, status);
      if (sort != null && ED && sort !== t.sort) ok(await G.c.from('atlas_tasks').update({ sort }).eq('id', t.id).select());
      if (status && status !== t.status) { say(`"${t.title}" is now ${T.STATUS[status][0].toLowerCase()}.`, 'ok'); if (openId === t.id) dmsg('', ''); }
    } catch (e) { say(`Could not change "${t.title}": ${e.message}`, 'err'); if (openId === t.id) dmsg(`Could not change the status: ${e.message}`); }
    await load(); Admin.taskBadge(G.c);
  }
  async function load(){
    const [rows, coms] = await Promise.all([G.c.from('atlas_tasks').select('*').then(ok),
      G.c.from('atlas_task_comments').select('task_id').then(r => r.error ? [] : r.data || []), T.people(G.c)]);
    all = (rows || []).map(t => Object.assign(t, { sort: +t.sort || 0 }));
    ncom = {}; coms.forEach(c => { ncom[c.task_id] = (ncom[c.task_id] || 0) + 1; });
    prog = await T.progress(G.c, all.filter(t => t.status !== 'done'));
    if (await T.autoClose(G.c, G.profile, all, prog)) Admin.taskBadge(G.c);   // finished check tasks close themselves (Dec 18)
    render();
    if (openId) { const t = all.find(x => x.id === openId); if (t) paint(t); else closeDrawer(true); }
  }

  // ---- the drawer: one task, its details, link, comments and history ----
  let rich = null, richFor = null, richDirty = false;
  const dmsg = (t, k = 'err') => Admin.inline($('dwMsg'), t, k);
  async function openTask(id){
    const t = all.find(x => x.id === id);
    if (!t) { say('That task is not on the board any more. It may have been deleted.', 'warn'); openId = null; url(); return; }
    if (openId && openId !== id && !leaveDetails()) return;
    openId = id; url(); $('drawer').hidden = false; document.body.classList.add('dw-open');
    await paint(t); $('drawer').focus();
  }
  const leaveDetails = () => !richDirty || confirm('The details have changes you have not saved. Drop them?');
  function closeDrawer(force){
    if (!force && !leaveDetails()) return;
    if (rich) { rich.destroy(); rich = null; } richFor = null; richDirty = false;
    openId = null; $('drawer').hidden = true; document.body.classList.remove('dw-open'); url();
  }
  const opt = (v, w, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(w)}</option>`;
  async function paint(t){
    const fresh = richFor !== t.id, may = canSt(t);
    $('dwChip').innerHTML = T.chip(t.status) + (T.overdue(t) ? '<span class="tchip late"><i data-lucide="alarm-clock"></i>Overdue</span>' : '');
    if (fresh) {
      if (rich) { rich.destroy(); rich = null; } richDirty = false;
      $('dwBody').innerHTML = `<div id="dwTop"></div><p class="msg" id="dwMsg"></p><dl class="dwgrid" id="dwFields"></dl>
        <h3 class="dsec">Details</h3><div id="dwDetails" class="dwdetails"></div>
        <h3 class="dsec">Comments <span class="n" id="dwNC"></span></h3><ul class="thread" id="dwThread"><li class="empty">Loading...</li></ul>
        <div class="cbox"><label class="sr" for="dwComment">Write a comment</label><textarea id="dwComment" rows="2" placeholder="Ask a question or leave a note for the team"></textarea>
          <button class="btn sm" id="dwPost" type="button"><i data-lucide="send"></i>Post comment</button></div>
        <h3 class="dsec">History</h3><ul class="hist" id="dwHist"></ul>
        ${ADMIN ? '<div class="dwdel"><button class="btn sm danger" id="dwDel" type="button"><i data-lucide="trash-2"></i>Delete this task</button><span class="note">Only admins can delete.</span></div>' : ''}`;
      $('dwPost').onclick = () => post(t.id);
      $('dwComment').onkeydown = e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); post(t.id); } };
      if ($('dwDel')) $('dwDel').onclick = () => del(t.id);
      details(t); richFor = t.id;
    }
    $('dwTop').innerHTML = (ED ? `<label class="sr" for="dwName">Task title</label><textarea id="dwName" class="dwname" rows="1" maxlength="200">${esc(t.title)}</textarea>`
        : `<h2 id="dwTitle" class="dwname" tabindex="-1">${esc(t.title)}</h2>`)
      + (t.status !== 'done' && prog[t.id] ? `<div class="dwprog">${T.bar(prog[t.id])}</div>` : '')
      + (t.link_kind ? `<div class="dwlink">${T.linkBtn(t, 'btn tlink')}</div>` : '')
      + `<div class="dwacts">${may ? T.quickActs(t) : `<p class="note">Only ${esc(T.name(t.assignee))} or an editor can change the status of this task.</p>`}</div>`;
    const ppl = T.list;
    $('dwFields').innerHTML = `<dt>Status</dt><dd><select id="dwStatus"${may ? '' : ' disabled'} aria-label="Status">${T.ORDER.map(s => opt(s, T.STATUS[s][0], t.status)).join('')}</select></dd>
      <dt>Assigned to</dt><dd>${ED ? `<select id="dwWho" aria-label="Assigned to">${t.assignee ? '' : opt('', 'Nobody yet', '')}${ppl.map(p => opt(p.user_id, T.nameOfP(p), t.assignee)).join('')}</select>` : esc(T.name(t.assignee))}</dd>
      <dt>Due</dt><dd>${ED ? `<input type="date" id="dwDue" value="${esc(t.due_date || '')}" aria-label="Due date"> <span class="tdue ${T.dueClass(t)}">${esc(T.dueText(t))}</span>`
        : T.due(t)}</dd>
      <dt>Priority</dt><dd>${ED ? `<select id="dwPri" aria-label="Priority">${['high', 'normal', 'low'].map(p => opt(p, T.PRIORITY[p], t.priority)).join('')}</select>` : esc(T.PRIORITY[t.priority])}</dd>
      <dt>Made by</dt><dd>${esc(T.name(t.created_by))}, ${esc(when(t.created_at))}</dd>
      ${t.done_at ? `<dt>Done</dt><dd>${esc(when(t.done_at))}</dd>` : ''}`;
    $('dwTop').querySelectorAll('[data-st]').forEach(b => b.onclick = () => change(t, b.dataset.st));
    $('dwStatus').onchange = e => change(t, e.target.value);
    if (ED) {
      const nm = $('dwName'), fit = () => { nm.style.height = 'auto'; nm.style.height = nm.scrollHeight + 'px'; }; fit();
      nm.oninput = fit; nm.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); nm.blur(); } };
      nm.onchange = () => { const v = T.clean(nm.value); if (!v) { nm.value = t.title; dmsg('A task needs a title.'); return; } if (v !== t.title) save(t, { title: v }, 'the title'); };
      $('dwWho').onchange = e => save(t, { assignee: e.target.value || null }, 'who it is assigned to');
      $('dwDue').onchange = e => save(t, { due_date: e.target.value || null }, 'the due date');
      $('dwPri').onchange = e => save(t, { priority: e.target.value }, 'the priority');
    }
    thread(t.id); icons();
  }
  async function save(t, patch, what){
    try { const r = ok(await G.c.from('atlas_tasks').update(patch).eq('id', t.id).select());
      if (!r || !r.length) throw new Error('the database did not change it (only editors can)');
      dmsg(`Saved ${what}.`, 'ok'); }
    catch (e) { dmsg(`Could not save ${what}: ${e.message}`); }
    await load(); Admin.taskBadge(G.c);
  }
  // details: the rich editor (compact) for editors, the sanitized text for everyone else
  async function details(t){
    const box = $('dwDetails'), shown = () => box.innerHTML = String(t.details_html || '').trim()
      ? AtlasRich.body(t.details_html, '') : '<p class="note">No details. The title says it all.</p>';
    if (!ED) { shown(); return; }
    box.innerHTML = `<div class="dwrich" id="dwRich"></div><div class="dwsave"><button class="btn sm primary" id="dwSaveD" type="button" disabled><i data-lucide="save"></i>Save details</button>
      <span class="note" id="dwDNote">Bold, lists, links and pictures by address.</span></div>`;
    try {
      const ed = await RichEditor.mount($('dwRich'), { html: t.details_html || '', tools: 'compact', label: 'Task details',
        placeholder: 'What exactly needs doing, and anything that helps', onChange: () => { richDirty = true; $('dwSaveD').disabled = false; } });
      if (richFor !== t.id || !document.body.contains(box)) { ed.destroy(); return; }
      rich = ed;
      $('dwSaveD').onclick = async () => { const h = rich.getHTML().replace(/\s*(\u2014|&mdash;)\s*/g, ', ');   /* the database refuses em dashes */ $('dwSaveD').disabled = true; richDirty = false;
        await save(all.find(x => x.id === t.id) || t, { details_html: h || null }, 'the details'); };
    } catch (e) { shown(); box.insertAdjacentHTML('beforeend', `<p class="msg warn">${esc(e.message)}</p>`); }
    icons();
  }
  // comments and history, oldest first
  async function thread(id){
    const [cs, ev] = await Promise.all([G.c.from('atlas_task_comments').select('*').eq('task_id', id).then(r => r.error ? [] : r.data || []),
      G.c.from('atlas_task_events').select('*').eq('task_id', id).then(r => r.error ? [] : r.data || [])]);
    if (openId !== id) return;
    const by = (a, b) => String(a.created_at || a.at).localeCompare(String(b.created_at || b.at));
    $('dwNC').textContent = cs.length || '';
    $('dwThread').innerHTML = cs.length ? cs.sort(by).map(c => `<li${c.author === me ? ' class="me"' : ''}><span class="av" aria-hidden="true">${esc(T.initials(c.author))}</span>
      <div><b>${esc(T.name(c.author))}</b> <span class="note">${esc(when(c.created_at))}</span><p>${esc(c.body).replace(/\n/g, '<br>')}</p></div></li>`).join('')
      : '<li class="empty">No comments yet. Questions about this task go here, so nobody has to email.</li>';
    const W = s => (T.STATUS[s] || [s])[0];
    const line = e => e.kind === 'created' ? 'made this task' : e.kind === 'status' ? `moved it from ${W(e.from_value)} to <b>${W(e.to_value)}</b>`
      : e.kind === 'assigned' ? `assigned it to <b>${esc(T.name(e.to_value))}</b>` : e.to_value ? `set the due date to <b>${esc(T.dayName(e.to_value))}</b>` : 'removed the due date';
    $('dwHist').innerHTML = ev.length ? ev.sort(by).map(e => `<li data-kind="${esc(e.kind)}"><span class="dot" aria-hidden="true"></span><span><b>${esc(T.name(e.by))}</b> ${line(e)}</span>
      <span class="note">${esc(when(e.at))}</span></li>`).join('') : '<li class="empty">No changes yet.</li>';
  }
  async function post(id){
    const v = T.clean($('dwComment').value); if (!v) { $('dwComment').focus(); return; }
    $('dwPost').disabled = true;
    try { ok(await G.c.from('atlas_task_comments').insert({ task_id: id, body: v, author: me }).select()); $('dwComment').value = ''; dmsg('', ''); }
    catch (e) { dmsg('Could not post the comment: ' + e.message); }
    $('dwPost').disabled = false; await load();
  }
  async function del(id){
    const t = all.find(x => x.id === id); if (!t || !confirm(`Delete "${t.title}"? Its comments and history go with it. This cannot be undone.`)) return;
    try { const r = ok(await G.c.from('atlas_tasks').delete().eq('id', id).select());
      if (!r || !r.length) throw new Error('the database did not delete it (only admins can)');
      closeDrawer(true); say(`Deleted "${t.title}".`, 'ok'); }
    catch (e) { dmsg('Could not delete the task: ' + e.message); return; }
    await load(); Admin.taskBadge(G.c);
  }

  async function start(){
    G = await Admin.gate(); if (!G) return;
    ED = Admin.canEdit(G.profile); ADMIN = G.profile.role === 'admin'; me = G.profile.user_id;
    view = ['mine', 'board', 'soon'].includes(Q.get('view')) ? Q.get('view') : 'mine'; openId = Q.get('task') || null;
    $('app').classList.remove('hidden');
    if (ED) { $('newTask').classList.remove('hidden'); $('newTask').onclick = () => T.create({}, { done: () => load() }); }
    else $('lede').textContent = 'Tasks the team has asked of you and others. Start one, mark it done, or ask a question in its comments.';
    try { await T.people(G.c); } catch (e) { /* names fall back to "someone" */ }
    $('fWho').innerHTML = opt('', 'Everyone', F.who) + opt('me', 'Me', F.who) + T.list.filter(p => p.user_id !== me).map(p => opt(p.user_id, T.nameOfP(p), F.who)).join('');
    [['fWho', 'who'], ['fPri', 'pri'], ['fDue', 'due']].forEach(([id, k]) => { $(id).value = F[k]; $(id).onchange = () => { F[k] = $(id).value; render(); }; });
    $('fClear').onclick = () => { F.who = F.pri = F.due = ''; ['fWho', 'fPri', 'fDue'].forEach(id => { $(id).value = ''; }); render(); };
    document.querySelectorAll('.ttabs [role="tab"]').forEach(b => {
      b.onclick = () => { view = b.dataset.view; render(); };
      b.onkeydown = e => { const tabs = [...document.querySelectorAll('.ttabs [role="tab"]')], i = tabs.indexOf(b);
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); view = n.dataset.view; render(); } };
    });
    // one handler for all three views: open a task, a one-click status button, "Move to"
    $('app').addEventListener('click', e => {
      const li = e.target.closest('[data-id]'); if (!li) return; const t = all.find(x => x.id === li.dataset.id); if (!t) return;
      if (e.target.closest('[data-open]')) openTask(t.id);
      else if (e.target.closest('[data-st]')) change(t, e.target.closest('[data-st]').dataset.st);
    });
    $('app').addEventListener('change', e => { const s = e.target.closest('[data-move]'); if (!s) return;
      const t = all.find(x => x.id === s.closest('[data-id]').dataset.id); if (t) change(t, s.value, ED ? Date.now() : null); });
    $('dwClose').onclick = () => closeDrawer();
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && openId && !document.querySelector('dialog[open]')) closeDrawer(); });
    window.addEventListener('beforeunload', e => { if (richDirty) { e.preventDefault(); e.returnValue = ''; } });
    const want = openId; openId = null;
    try { await load(); if (want) await openTask(want); } catch (e) { say('Could not load the tasks: ' + e.message, 'err'); }
    // tasks.html?new=1&link_kind=...&title=... (the guided check's "Assign this fix"): the quick-create dialog, prefilled
    if (Q.get('new') && ED) { const link = Object.fromEntries(T.LINK_KEYS.filter(k => Q.get(k)).map(k => [k, /^link_(step|item)$/.test(k) ? +Q.get(k) : Q.get(k)]));
      T.create(link, { title: Q.get('title') || '', details: Q.get('details') || '', done: () => load() }); }
  }
  return { start, load };
})();
