// Student feedback (admin/feedback.html, all staff): what students sent from the Give feedback link (wireframe/feedback.js).
// Rows come from atlas_feedback (supabase/migrations/20261224120000_atlas_feedback.sql); until it runs the page says so.
Admin.feedback = (() => {
  const { $, esc, icons, when } = Admin;
  const KIND = { mistake: 'Something looks wrong', confusing: 'Something is confusing', idea: 'An idea', other: 'Something else', survey: 'Feedback questions' };
  let G = null, rows = [], showDone = false;
  // only a student page of this site becomes a link: the address came from a visitor
  const link = r => /^[a-z-]+\.html([?#][^\s"'<>]*)?$/.test(r.page || '') ? `<a href="../wireframe/${esc(r.page)}">${esc(r.page_title || r.page)}</a>` : esc(r.page_title || '');
  const answers = a => a && typeof a === 'object' ? `<dl>${Object.entries(a).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(String(v))}</dd>`).join('')}</dl>` : '';
  function render(){
    const open = rows.filter(r => !r.done_at), done = rows.length - open.length, list = showDone ? rows : open;
    $('fbAll').classList.toggle('hidden', !done); $('fbAll').textContent = showDone ? 'Hide done' : `Show done (${done})`;
    $('fbList').innerHTML = list.map(r => `<article class="${r.done_at ? 'done' : ''}" data-id="${esc(r.id)}">
      <div class="m"><b>${esc(KIND[r.kind] || r.kind)}</b><span>${when(r.created_at)}</span><span>${link(r)}</span></div>
      ${r.body ? `<p class="t">${esc(r.body)}</p>` : ''}${answers(r.answers)}
      <button class="btn sm" type="button"><i data-lucide="${r.done_at ? 'undo-2' : 'check'}"></i>${r.done_at ? 'Put back' : 'Mark done'}</button></article>`).join('')
      || `<p class="note">${rows.length ? 'Everything here is handled.' : 'Nothing yet. Comments show up here as students send them.'}</p>`;
    $('fbList').querySelectorAll('article button').forEach(b => b.onclick = () => mark(b.closest('article').dataset.id, b));
    icons();
  }
  async function mark(id, b){
    const r = rows.find(x => String(x.id) === id); b.disabled = true;
    const { error } = await (await Atlas.client()).rpc('atlas_feedback_done', { p_id: r.id, p_done: !r.done_at });
    if (error) { b.disabled = false; Admin.say('Could not save that: ' + error.message, 'err'); return; }
    r.done_at = r.done_at ? null : new Date().toISOString(); Admin.say(''); render();
  }
  async function start(){
    G = await Admin.gate(); if (!G) return;
    const { data, error } = await (await Atlas.client()).from('atlas_feedback').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) { Admin.say(/PGRST205|42P01/.test(error.code) ? 'Student feedback is not switched on yet: the database step (20261224120000_atlas_feedback.sql) still has to be run.' : 'Could not load the feedback: ' + error.message, 'warn'); return; }
    rows = data || []; $('fbAll').onclick = () => { showDone = !showDone; render(); }; render();
  }
  return { start };
})();
