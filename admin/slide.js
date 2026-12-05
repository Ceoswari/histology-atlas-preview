// Slide detail (admin/slide.html?id=<slide id>): one slide's header (status, "Shown to students", Open in zoom editor)
// and tabs for Structures, Write-ups, Quiz and History. Reads atlas_get_slide (staff also get ai_drafts) and the
// atlas_slides row; writes only status and visibility, through the same calls as the library.
Admin.slide = (() => {
  const { $, esc, icons, when, ok, say, STATUSES, chip, visSwitch, thumb, color, mini } = Admin;
  let G = null, ID = '', doc = null, row = null, sysTitle = '', cur = 0, tab = 'structures', changeStatus = null, wantRegion = '';
  const ED = () => Admin.canEdit(G.profile);
  const editorUrl = (id, region) => `../wireframe/slide.html?slide=${encodeURIComponent(id)}&mode=edit&backend=supabase${region ? '#s=' + encodeURIComponent(region) : ''}`;
  const regions = () => (doc.regions || []).filter(r => r && r.id);
  const nDrafts = () => regions().reduce((n, r) => n + (r.ai_drafts || []).filter(d => d.status === 'ai_draft').length, 0);

  function head(){
    document.title = `${doc.title || ID}, Histology Atlas admin`;
    $('crSys').textContent = sysTitle; $('crSys').href = 'slides.html?system=' + encodeURIComponent(doc.system || '');
    $('crTitle').textContent = doc.title || ID;
    $('dThumb').innerHTML = thumb({ thumbnail: row && row.thumbnail, stain: doc.stain });
    $('dTitle').textContent = doc.title || ID;
    const m = (k, v) => v ? `<span><b>${k}</b>${esc(v)}</span>` : '';
    $('dMeta').innerHTML = m('Stain', doc.stain) + m('System', sysTitle) + m('Lectures', (doc.lectures || []).join(', ')) + m('Owner', doc.owner)
      + m('Reviewed by', (doc.reviewed_by || []).join(', ')) + `<span class="mono">${esc(ID)}</span>`;
    $('dChip').innerHTML = Admin.statusSelect(doc.status, { disabled: !ED(), id: 'dStatus' });
    $('dStatus').onchange = changeStatus;
    $('dVis').innerHTML = visSwitch(row ? row.visible : false, { disabled: !ED(), id: 'dVisible' });
    $('dEdit').href = editorUrl(ID); $('dEdit').classList.toggle('hidden', !ED());
    $('dPreview').href = `../wireframe/slide.html?slide=${encodeURIComponent(ID)}&backend=supabase`;
    $('qEdit').href = 'quizzes.html?slide=' + encodeURIComponent(ID);
    const n = nDrafts();
    $('dDrafts').classList.toggle('hidden', !n);
    $('dDrafts').innerHTML = n ? `<i data-lucide="sparkles"></i><span>${n} AI ${n === 1 ? 'outline is' : 'outlines are'} waiting on this slide.</span>
      <a href="drafts.html?slide=${encodeURIComponent(ID)}">Review ${n === 1 ? 'it' : 'them'}</a>` : '';
    $('nStruct').textContent = regions().length; $('nQuiz').textContent = (doc.quiz || []).length;
  }

  // ---- structures: Moodle-style index on the left, the selected one on the right ----
  function structures(){
    const rs = regions(), depth = r => { let d = 0, p = r.parent; while (p && d < 4) { const q = rs.find(x => x.id === p); p = q && q.parent; d++; } return d; };
    $('sList').innerHTML = rs.length ? rs.map((r, i) => { const d = (r.ai_drafts || []).length;
      return `<li data-i="${i}" role="button" tabindex="0"${i === cur ? ' class="on" aria-current="true"' : ''} style="padding-left:${12 + depth(r) * 18}px;--sw:${color(r, i)}">
        ${Admin.swatch(color(r, i), i + 1)}<span class="grow"><b>${esc(r.label || r.id)}</b>
        <span class="note">${r.box || r.outline ? 'Placed' : 'Not placed yet'}${(r.examples || []).length ? `, ${r.examples.length} more ${r.examples.length === 1 ? 'example' : 'examples'}` : ''}</span></span>
        ${d ? `<span class="sec-chip" data-sec="drafts" title="AI drafts waiting">${d} AI</span>` : ''}</li>`; }).join('')
      : '<li class="empty">No structures on this slide yet. Add them in the zoom editor.</li>';
    if ($('sDots')) $('sDots').innerHTML = rs.slice(0, 8).map((r, i) => `<i style="background:${color(r, i)}"></i>`).join('');
    $('sList').querySelectorAll('li[data-i]').forEach(li => {
      const go = () => { cur = +li.dataset.i; structures(); };
      li.onclick = go; li.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    });
    const r = rs[cur];
    if (!r) { $('sDetail').innerHTML = '<p class="empty">Nothing to show.</p>'; return; }
    const par = r.parent && rs.find(x => x.id === r.parent);
    const dd = (k, v) => `<dt>${k}</dt><dd>${v ? esc(v) : '<span class="empty">Not written yet</span>'}</dd>`;
    $('sDetail').style.setProperty('--sw', color(r, cur));
    $('sDetail').innerHTML = `<div class="edhead" style="border:none;padding:0;margin-bottom:14px">${Admin.swatch(color(r, cur), cur + 1)}
        <h2>${esc(r.label || r.id)}</h2>${ED() ? `<a class="btn sm" href="${editorUrl(ID, r.id)}"><i data-lucide="crosshair"></i>Edit placement in zoom editor</a>` : ''}</div>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) 200px;gap:20px;align-items:start">
        <dl>${dd('Part of', r.part_of)}${dd('How to identify', r.identify)}${dd('What it does', r.function)}
          <dt>Inside</dt><dd>${par ? esc(par.label || par.id) : '<span class="empty">Top level</span>'}</dd>
          <dt>Id</dt><dd><span class="mono">${esc(r.id)}</span></dd></dl>
        <div>${mini(r.box, r.outline, color(r, cur))}<p class="note" style="margin:6px 0 0">Where it was placed, on the whole slide.</p></div></div>`;
    icons();
  }
  // ---- write-ups: the reading text in the serif students see ----
  function writeups(){
    const rs = regions(), p = t => t ? `<p>${esc(t)}</p>` : '<p class="empty">Not written yet.</p>';
    $('wBody').innerHTML = `<span class="lab">Summary</span>${p(doc.summary)}`
      + rs.map((r, i) => `<h3>${Admin.swatch(color(r, i), i + 1)}${esc(r.label || r.id)}</h3>
        <span class="lab">How to identify</span>${p(r.identify)}<span class="lab">What it does</span>${p(r.function)}`).join('')
      + (doc.positions_note ? `<p class="note" style="margin-top:20px">${esc(doc.positions_note)}</p>` : '')
      + (ED() ? `<p style="margin-top:18px"><a class="btn" href="${editorUrl(ID)}"><i data-lucide="pencil"></i>Edit write-ups in the zoom editor</a></p>` : '');
  }
  function quiz(){
    const q = doc.quiz || [], T = { identify: 'Identify', mcq: 'Multiple choice', function: 'Function' };
    const label = id => { const rs = regions(), i = rs.findIndex(x => x.id === id), r = rs[i];
      return r ? `<span class="swlabel">${Admin.swatch(color(r, i), i + 1)}${esc(r.label || r.id)}</span>` : esc(id); };
    $('qBody').innerHTML = q.length ? `<table class="tbl"><thead><tr><th>#</th><th>Type</th><th>Question</th><th>Answer</th><th>Structure</th><th>Students</th></tr></thead><tbody>
      ${q.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(T[x.type] || x.type)}</td><td>${esc(x.prompt || '')}</td><td>${esc(x.answer || '')}</td>
        <td>${x.region ? label(x.region) : '<span class="empty">None</span>'}</td>
        <td>${x.visible === false ? '<span class="st-chip hidden-chip">Hidden</span>' : 'Shown'}</td></tr>`).join('')}</tbody></table>`
      : `<div class="empty-state"><b>No quiz items on this slide</b><p>Questions written here are tied to this slide and its structures.</p>
        <a class="btn primary" href="quizzes.html?slide=${encodeURIComponent(ID)}">Write the first question</a></div>`;
  }
  async function history(){
    const revs = await Admin.loadRevs(G.c, { slide: ID });
    Admin.renderRevs(G.c, $('revs'), revs || [], { editor: ED(), done: load, empty: 'No saves of this slide yet.' });
  }
  function show(t){
    tab = t;
    document.querySelectorAll('[role="tab"]').forEach(b => { const on = b.dataset.tab === t; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== t; });
    history_(t);
  }
  const history_ = t => { const p = new URLSearchParams(location.search); p.set('tab', t); window.history.replaceState(null, '', '?' + p); };

  async function load(){
    const [d, r, sys] = await Promise.all([G.c.rpc('atlas_get_slide', { p_id: ID }).then(ok),
      G.c.from('atlas_slides').select('id, system_id, title, status, visible, thumbnail, reviewed_by, updated_at, updated_by').eq('id', ID).maybeSingle().then(ok),
      G.c.from('atlas_systems').select('id, title').order('sort').then(ok), Admin.loadNames(G.c)]);
    if (!d) { $('app').classList.add('hidden'); $('none').classList.remove('hidden'); $('noneWhy').textContent = `There is no slide called ${ID}, or you may not see it.`; return; }
    doc = d; row = r; sysTitle = ((sys || []).find(y => y.id === d.system) || {}).title || d.system || '';
    if (wantRegion) { const k = regions().findIndex(x => x.id === wantRegion); if (k >= 0) cur = k; else say(`There is no structure ${wantRegion} on this slide.`, 'warn'); wantRegion = ''; }
    if (cur >= regions().length) cur = 0;
    Admin.setSystem(d.system);
    Admin.showsOn([['Slide page', `slide.html?slide=${encodeURIComponent(ID)}`], ['its quiz', `quiz.html?slide=${encodeURIComponent(ID)}`],
      [`${sysTitle || 'System'} page`, 'system.html']], `slide.html?slide=${encodeURIComponent(ID)}`);
    head(); structures(); writeups(); quiz(); await history();
    icons();
  }
  async function start(){
    G = await Admin.gate(); if (!G) return;
    const p = new URLSearchParams(location.search); ID = p.get('id') || p.get('slide') || ''; wantRegion = p.get('region') || '';
    Admin.dialog();
    if (!ID) { $('none').classList.remove('hidden'); $('crSys').classList.add('hidden'); $('crSep').classList.add('hidden'); return; }
    $('app').classList.remove('hidden');
    document.querySelectorAll('[role="tab"]').forEach(b => {
      b.onclick = () => show(b.dataset.tab);
      b.onkeydown = e => { const tabs = [...document.querySelectorAll('[role="tab"]')], i = tabs.indexOf(b);
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); show(n.dataset.tab); } };
    });
    show(['structures', 'writeups', 'quiz', 'history'].includes(p.get('tab')) ? p.get('tab') : 'structures');
    changeStatus = async () => {
      const status = $('dStatus').value, before = doc.status, name = doc.title || ID;
      say(`Changing ${name} to ${Admin.STATUS_WORD[status]}...`);
      try {
        if (!await Admin.slideStatus(G.c, { id: ID, status: before, reviewed_by: doc.reviewed_by }, status)) { $('dStatus').value = before; say(''); return; }
        say(`${name} is now ${Admin.STATUS_WORD[status]}.`, 'ok'); await load();
      } catch (x) { $('dStatus').value = before; say(`The database refused ${status} for ${name}: ${x.message}`, 'err'); }
    };
    $('dVis').addEventListener('change', async e => {
      const on = e.target.checked, name = doc.title || ID;
      try { await Admin.slideVisible(G.c, ID, on); say(`${name} is now ${on ? 'shown to students' : 'hidden from students'}.`, 'ok'); await load(); }
      catch (x) { e.target.checked = !on; say(`Could not change ${name}: ${x.message}`, 'err'); }
    });
    try { await load(); } catch (e) { say('Could not load the slide: ' + e.message, 'err'); }
  }
  return { start };
})();
