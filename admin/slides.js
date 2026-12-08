// Slide library (admin/slides.html): every slide as a table or a thumbnail grid, filtered by search, system, status,
// stain and "Shown to students". Status and the switch change in place (Admin.slideStatus / slideVisible); the title
// opens the slide detail page. Filters live in the URL so the home page can link to a filtered list.
Admin.slides = (() => {
  const { $, esc, icons, when, ok, say, STATUSES, chip, visSwitch, thumb } = Admin;
  let G = null, all = [], systems = [], view = 'table';
  const ED = () => Admin.canEdit(G.profile);
  const editorUrl = id => `../wireframe/slide.html?slide=${encodeURIComponent(id)}&mode=edit&backend=supabase`;
  const studentUrl = id => `../wireframe/slide.html?slide=${encodeURIComponent(id)}&backend=supabase`;
  const drafts = s => (s.regions || []).reduce((n, r) => n + (r.shapes || []).filter(x => x.status === 'ai_draft').length, 0);
  const sysName = id => (systems.find(y => y.id === id) || {}).title || id;
  const sysColor = id => Admin.systemColor(id, systems);
  const F = () => ({ q: $('fq').value.trim().toLowerCase(), system: $('fsys').value, status: $('fstatus').value, stain: $('fstain').value, shown: $('fshown').value });

  function imageCell(m){
    if (!m) return '<span class="img-none">No image</span>';
    if (m.status && m.status !== 'ready') return `<span class="img-int">${esc(m.status)}</span>`;
    const kind = m.kind === 'dzi' ? 'Tiled' : m.kind === 'tiff' ? 'Whole slide' : 'Figure';
    return m.internal_only ? `<span class="img-int" title="${esc(m.source)}">${kind}, Aperio (internal only)</span>`
      : `<span class="img-ok" title="${esc(m.source)}">${kind}</span>`;
  }
  const statusSelect = s => Admin.statusSelect(s.status, { disabled: !ED(), name: s.title || s.id });
  const day = t => t ? new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '';
  const quizN = s => s.quiz && s.quiz[0] ? s.quiz[0].count : 0;
  function row(s){
    const name = esc(s.title || s.id);
    return `<tr data-id="${esc(s.id)}">
      <td><div class="tcell-title">${thumb(s)}<div><a href="slide.html?id=${encodeURIComponent(s.id)}">${name}</a><span class="mono">${esc(s.id)}</span></div></div></td>
      <td>${esc(sysName(s.system_id))}<div class="note">${esc(s.stain || 'Stain not set')}</div><div class="note">${imageCell(s.image)}</div></td>
      <td>${statusSelect(s)}</td>
      <td>${visSwitch(s.visible, { disabled: !ED(), bare: true })}</td>
      <td class="num">${(s.regions || []).length}</td><td class="num">${drafts(s)}</td><td class="num">${quizN(s)}</td>
      <td title="${esc(when(s.updated_at))}">${day(s.updated_at)}<div class="note">${Admin.who(s.updated_by)}</div></td>
      <td class="actions">${ED() ? `<a class="btn sm icon" href="${editorUrl(s.id)}" title="Open in zoom editor"><i data-lucide="pencil"></i><span class="sr">Open in zoom editor</span></a>` : ''}
        <a class="btn sm icon" href="quizzes.html?slide=${encodeURIComponent(s.id)}" title="Quiz items"><i data-lucide="list-checks"></i><span class="sr">Quiz</span></a>
        <a class="btn sm icon" href="${studentUrl(s.id)}" title="View as student. You still see hidden slides while signed in."><i data-lucide="eye"></i><span class="sr">View as student</span></a></td></tr>`;
  }
  function card(s){
    const n = (s.regions || []).length, d = drafts(s), q = quizN(s);
    return `<article class="scard" data-id="${esc(s.id)}" style="--band:${sysColor(s.system_id)}"><a href="slide.html?id=${encodeURIComponent(s.id)}" tabindex="-1" aria-hidden="true">${thumb(s)}</a>
      <div class="body"><span class="eyebrow"><span class="sysdot" aria-hidden="true"></span>${esc(sysName(s.system_id))} · ${esc(s.stain || 'Stain not set')}</span>
        <a class="t" href="slide.html?id=${encodeURIComponent(s.id)}">${esc(s.title || s.id)}</a>
        <span class="counts">${n} ${n === 1 ? 'structure' : 'structures'}, ${q} ${q === 1 ? 'question' : 'questions'}${d ? `, ${d} AI ${d === 1 ? 'draft' : 'drafts'}` : ''}</span></div>
      <footer>${chip(s.status)}${visSwitch(s.visible, { disabled: !ED(), short: true })}</footer></article>`;
  }
  function render(){
    const f = F(), list = all.filter(s => (!f.system || s.system_id === f.system)
      && (!f.status || (f.status === 'open' ? ['stub', 'draft'].includes(s.status) : s.status === f.status))
      && (!f.stain || s.stain === f.stain) && (!f.shown || (f.shown === 'on') === !!s.visible)
      && (!f.q || [s.title, s.id, s.stain, (s.lectures || []).join(' '), ...(s.regions || []).map(r => r.label)].join(' ').toLowerCase().includes(f.q)));
    $('countLine').textContent = all.length ? `Showing ${list.length} of ${all.length} ${all.length === 1 ? 'slide' : 'slides'}.` : '';
    document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (!all.length) { $('library').innerHTML = `<div class="empty-state"><b>No slides yet</b><p>Slides come in through the importer
      (tools/db/build_seed.py) until uploading from this page is built.</p></div>`; return; }
    if (!list.length) { $('library').innerHTML = '<div class="empty-state"><b>No slides match these filters</b><p>Try a shorter search or clear the filters.</p><button class="btn" type="button" data-clear>Clear filters</button></div>';
      $('library').querySelector('[data-clear]').onclick = clear; return; }
    $('library').innerHTML = view === 'grid' ? `<div class="grid">${list.map(card).join('')}</div>`
      : `<table class="tbl lib"><thead><tr><th>Slide</th><th>System and image</th><th>Status</th><th>Shown to students</th><th class="num">Structures</th>
          <th class="num">AI drafts</th><th class="num">Quiz</th><th>Updated</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table>`;
    icons();
  }
  const idOf = el => el.closest('[data-id]').dataset.id;
  async function onChange(e){
    const el = e.target, act = el.dataset && el.dataset.act; if (!act) return;
    const id = idOf(el), s = all.find(x => x.id === id), name = s.title || id;
    if (act === 'visible') {
      const on = el.checked; say(`${on ? 'Showing' : 'Hiding'} ${name}...`);
      try { await Admin.slideVisible(G.c, id, on); say(`${name} is now ${on ? 'shown to students' : 'hidden from students'}.`, 'ok'); await load(); }
      catch (x) { el.checked = !on; say(`Could not change ${name}: ${x.message}`, 'err'); }
    }
    if (act === 'status') {
      const status = el.value, before = s.status; say(`Changing ${name} to ${Admin.STATUS_WORD[status]}...`);
      try {
        if (!await Admin.slideStatus(G.c, s, status)) { el.value = before; say(''); return; }
        say(`${name} is now ${Admin.STATUS_WORD[status]}.`, 'ok'); await load();
      } catch (x) { el.value = before; say(`The database refused ${status} for ${name}: ${x.message}`, 'err'); }
    }
  }
  // filters to the URL (replaceState), so a link or a reload keeps them
  let lastKey = '';
  function sync(){
    const f = F(), p = new URLSearchParams(), key = JSON.stringify(f);
    if (key === lastKey) return;   // a text box losing focus fires change too: re-rendering then would swallow the click that blurred it
    lastKey = key;
    Object.entries(f).forEach(([k, v]) => { if (v) p.set(k === 'system' ? 'system' : k, v); });
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
    render();
  }
  function clear(){ ['fq', 'fsys', 'fstatus', 'fstain', 'fshown'].forEach(id => { $(id).value = ''; }); sync(); }

  async function load(){
    const [sys, slides] = await Promise.all([
      G.c.from('atlas_systems').select('id, title, year, sort, visible').order('sort').then(ok),
      G.c.from('atlas_slides').select('id, system_id, title, stain, status, visible, lectures, thumbnail, reviewed_by, updated_at, updated_by, '
        + 'image:atlas_images(id, kind, file, source, internal_only, status), regions:atlas_regions(id, label, shapes:atlas_shapes(status)), '
        + 'quiz:atlas_quiz_items(count)').order('id').then(ok), Admin.loadNames(G.c)]);
    systems = sys || []; all = (slides || []).slice().sort((a, b) => (systems.findIndex(y => y.id === a.system_id) - systems.findIndex(y => y.id === b.system_id))
      || String(a.title || a.id).localeCompare(String(b.title || b.id)));
    const keep = (id, opts) => { const v = $(id).value; $(id).innerHTML = $(id).options[0].outerHTML + opts; $(id).value = v; };
    keep('fsys', systems.map(y => `<option value="${esc(y.id)}">${esc(y.title)}</option>`).join(''));
    keep('fstain', [...new Set(all.map(s => s.stain).filter(Boolean))].sort().map(v => `<option>${esc(v)}</option>`).join(''));
    render();
  }
  async function start(){
    G = await Admin.gate(); if (!G) return;
    $('app').classList.remove('hidden');
    try { view = localStorage.getItem('atlas-admin-library') === 'grid' ? 'grid' : 'table'; } catch (e) { /* keep table */ }
    const p = new URLSearchParams(location.search);
    $('fq').value = p.get('q') || '';
    $('fstatus').value = p.get('status') || ''; $('fshown').value = p.get('shown') || '';
    document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; try { localStorage.setItem('atlas-admin-library', view); } catch (e) {} render(); });
    $('filters').addEventListener('input', sync); $('filters').addEventListener('change', sync); $('fclear').onclick = clear;
    $('library').addEventListener('change', onChange);
    try {
      await load();
      $('fsys').value = p.get('system') || ''; $('fstain').value = p.get('stain') || ''; render();
    } catch (e) { say('Could not load the slides: ' + e.message, 'err'); }
  }
  return { start, load };
})();
