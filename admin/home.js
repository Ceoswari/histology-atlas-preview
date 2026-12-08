// Admin home (admin/index.html): what needs attention (counts that open filtered lists), recent changes with
// View and Restore, the signed-in person's own recent edits, and the systems at a glance.
Admin.home = (() => {
  const { $, esc, icons, when, ok, say } = Admin;
  let G = null;
  const isEditor = () => G && Admin.canEdit(G.profile);
  const drafts = s => (s.regions || []).reduce((n, r) => n + (r.shapes || []).filter(x => x.status === 'ai_draft').length, 0);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

  function attention(slides, mods){
    const open = slides.filter(s => s.status === 'stub' || s.status === 'draft').length;
    const reviewed = slides.filter(s => s.status === 'reviewed').length;
    const ai = slides.reduce((n, s) => n + drafts(s), 0);
    const hidden = slides.filter(s => !s.visible).length, hidMods = mods.filter(m => !m.visible).length;
    // each card in its section's color: a tinted plate with an icon tile (atlas-ui.css [data-sec])
    const card = (href, sec, icon, n, k, d) => `<a href="${href}" data-sec="${sec}"${n ? '' : ' class="zero"'}><span class="itile" aria-hidden="true"><i data-lucide="${icon}"></i></span>
      <span class="n">${n}</span><span class="k">${k}</span><span class="d">${d}</span></a>`;
    // structures with a spot that faculty have not answered yet (region key "check", saved from the slide page)
    // on any slide with at least one marked structure, every structure is asked: marked ones checked, unmarked ones "please find one"
    const todo = []; slides.forEach(s => { const R = s.regions || [];
      if (s.extra && s.extra.faculty_check === false) return;           // slide set aside from the faculty check (e.g. superseded by an Aperio copy)
      if (!R.some(r => (r.shapes || []).some(x => x.status === 'accepted'))) return;
      R.forEach(r => { if (!(r.extra && r.extra.check && r.extra.check.verdict)) todo.push([s.id, r.key]); }); });
    // the guided check (wireframe/slide.html &task=check) walks the slides in this order: the Aperio scans first
    const per = {}; todo.forEach(([id]) => per[id] = (per[id] || 0) + 1);
    const order = Object.keys(per).sort((a, b) => (b.includes('aperio') - a.includes('aperio')) || a.localeCompare(b));
    const nm = id => { const s = slides.find(x => x.id === id); return s ? s.title : id; };
    const checkHref = order.length ? `../wireframe/slide.html?slide=${encodeURIComponent(order[0])}&task=check&backend=supabase` : 'slides.html';
    $('attn').innerHTML = card(checkHref, 'drafts', 'list-checks', todo.length, 'Structures to check',
        todo.length ? `Across ${plural(order.length, 'slide')}: ${order.map(id => `${esc(nm(id))} (${per[id]})`).join(', ')}. Opens the guided check, one structure at a time.` : 'Every placed structure has a faculty answer.')
      + card('slides.html?status=open', 'slides', 'pencil-line', open, 'Slides still in draft', 'Stub or draft: still being written or checked.')
      + card('slides.html?status=reviewed', 'quizzes', 'badge-check', reviewed, 'Reviewed, not released', 'Checked by a person, waiting to go out.')
      + card('drafts.html', 'drafts', 'sparkles', ai, 'AI outlines to review', ai ? 'Proposed by the model. Accept or reject each one.' : 'Nothing waiting. The model has not sent any yet.')
      + card('slides.html?shown=off', 'modules', 'eye-off', hidden, 'Slides hidden from students', hidMods ? `Plus ${plural(hidMods, 'hidden module')}.` : 'Every module is shown.');
    Admin.icons();
  }
  function mine(revs){
    const me = G.profile.user_id, list = revs.filter(r => r.by === me).slice(0, 5);
    const href = r => { const k = r.kind || 'slide';
      return k === 'slide' ? `slide.html?id=${encodeURIComponent(r.slide_id || r.ref)}` : k === 'module' ? `module-edit.html?id=${encodeURIComponent(r.ref)}`
        : k === 'lecture' ? 'lectures.html' : k === 'system' ? 'content.html' : `content.html?tab=${encodeURIComponent(String(r.ref || '').split(':')[0])}`; };
    $('mine').innerHTML = list.length ? list.map(r => `<li><a href="${href(r)}">${esc(Admin.revName(r))}</a><div class="note">${when(r.at)}${r.note ? ', ' + esc(r.note) : ''}</div></li>`).join('')
      : `<li class="empty">${isEditor() ? 'Nothing you saved yet. Your last five edits show up here.' : 'Reviewers do not save, so this stays empty.'}</li>`;
  }
  function systems(sys, slides){
    $('sysList').innerHTML = sys.length ? sys.map(y => { const n = slides.filter(s => s.system_id === y.id).length;
      return `<li><a href="slides.html?system=${encodeURIComponent(y.id)}">${esc(y.title)}</a> <span class="note">${esc(y.year || '')}</span>
        <div class="note">${n ? `${n} ${n === 1 ? 'slide' : 'slides'}` : 'No slides yet'}, ${y.visible ? 'shown to students' : 'hidden from students'}</div></li>`; }).join('')
      : '<li class="empty">No systems yet.</li>';
  }

  async function load(){
    const [sys, slides, mods, revs] = await Promise.all([
      G.c.from('atlas_systems').select('id, title, year, sort, visible').order('sort').then(ok),
      G.c.from('atlas_slides').select('id, title, system_id, status, visible, extra, regions:atlas_regions(id, key, extra, shapes:atlas_shapes(status))').order('id').then(ok),
      G.c.from('atlas_modules').select('id, visible').then(r => r.error ? [] : r.data || []),
      Admin.loadRevs(G.c), Admin.loadNames(G.c)]);
    attention(slides || [], mods || []); systems(sys || [], slides || []); mine(revs || []);
    if (window.Tasks) await Tasks.dash(G.c, G.profile, $('myTasks'));   // #86: your next three tasks
    Admin.renderRevs(G.c, $('revs'), revs || [], { editor: isEditor(), done: load });
    icons();
  }
  async function start(){
    G = await Admin.gate(); if (!G) return;
    $('dash').classList.remove('hidden');
    Admin.dialog();
    try { await load(); } catch (e) { say('Could not load the atlas: ' + e.message, 'err'); }
  }
  return { start, load };
})();
