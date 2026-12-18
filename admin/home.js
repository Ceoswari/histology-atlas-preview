// Admin home (admin/index.html): what needs attention (counts that open filtered lists), recent changes with
// View and Restore, the signed-in person's own recent edits, and the systems at a glance.
Admin.home = (() => {
  const { $, esc, icons, when, ok, say } = Admin;
  let G = null;
  const isEditor = () => G && Admin.canEdit(G.profile);
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

  // Caleb, Dec 18, 2026: the dashboard asks for only what a person has to do. One "To check" card (AI outlines and
  // structures are both "look at it and answer", so they are one list on one screen, admin/review.html) and the hidden-slides
  // card. "Slides still in draft" and "Reviewed, not released" were dropped: nobody acted on them.
  function attention(slides, mods){
    const hidden = slides.filter(s => !s.visible).length, hidMods = mods.filter(m => !m.visible).length;
    const card = (href, sec, icon, n, k, d) => `<a href="${href}" data-sec="${sec}"${n ? '' : ' class="zero"'}><span class="itile" aria-hidden="true"><i data-lucide="${icon}"></i></span>
      <span class="n">${n}</span><span class="k">${k}</span><span class="d">${d}</span></a>`;
    const L = slides.map(s => Object.assign({ id: s.id, title: s.title }, Admin.checkCount(s))).filter(x => x.n)
      .sort((a, b) => (b.id.includes('aperio') - a.id.includes('aperio')) || a.id.localeCompare(b.id));
    const total = L.reduce((n, x) => n + x.n, 0);
    const short = t => String(t || '').replace(/\s*\(CMSRU Aperio[^)]*\)/, '').replace(/, normal$/, '');
    $('attn').innerHTML = card('review.html', 'drafts', 'list-checks', total, 'To check',
        total ? `${L.map(x => `${esc(short(x.title))} ${x.n}`).join(', ')}. Opens one outline at a time: Looks right, fix it, or say it is wrong.`
              : 'Nothing waiting. Every outline and structure has an answer.')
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
    attention(slides || [], mods || []);
    if (window.Tasks) await Tasks.dash(G.c, G.profile, $('myTasks'));   // #86: your next three tasks
    Admin.renderRevs(G.c, $('revs'), (revs || []).slice(0, 8), { editor: isEditor(), done: load });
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
