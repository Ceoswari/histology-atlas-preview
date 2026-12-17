// AI drafts review (admin/drafts.html): slides with model-proposed outlines on the left, the chosen slide's drafts on
// the right, grouped by the model that made them (source and confidence shown), each with Accept as an example, Accept
// as the main spot, or Reject, plus "Accept all from this model". A model filter narrows both lists (?model= in the URL).
// Drafts come from the ai_drafts key that atlas_get_slide adds for staff; decisions go through Atlas.setDraftStatus
// (atlas_set_draft_status, editors). Import drafts opens the importer (drafts-import.js, atlas_import_drafts).
Admin.drafts = (() => {
  const { $, esc, icons, ok, say, thumb, color, tissue } = Admin;
  let G = null, all = [], queue = [], cur = '', doc = null, model = new URLSearchParams(location.search).get('model') || '';
  // #139: ?need=1 shows only drafts under HIGH confidence, the ones a reviewer has to look at (like the yeast review)
  const HIGH = 0.85;
  let need = new URLSearchParams(location.search).get('need') === '1';
  let wantDraft = new URLSearchParams(location.search).get('draft') || '';   // #86: a task's link opens one draft
  const ED = () => Admin.canEdit(G.profile);
  const waiting = s => (s.regions || []).flatMap(r => (r.shapes || []).filter(x => x.status === 'ai_draft'));
  const isHigh = x => x.confidence != null && +x.confidence >= HIGH;
  const fits = x => (!model || (x.source || '') === model) && (!need || !isHigh(x));
  const editorUrl = (id, region, draft) => `../wireframe/slide.html?slide=${encodeURIComponent(id)}&mode=edit&backend=supabase${region ? '#s=' + encodeURIComponent(region) + (draft ? '&d=' + encodeURIComponent(draft) : '') : ''}`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  // confidence as a short bar plus the number (never the bar alone)
  const conf = c => c == null ? '<span class="conf none">No confidence given</span>'
    : `<span class="conf" title="Model confidence"><span class="bar" aria-hidden="true"><i style="width:${Math.round(Math.max(0, Math.min(1, +c)) * 100)}%"></i></span>${Math.round(+c * 100)}% confident</span>`;
  const url = () => { const q = new URLSearchParams(); if (cur) q.set('slide', cur); if (model) q.set('model', model); if (need) q.set('need', '1');
    window.history.replaceState(null, '', '?' + q.toString()); };

  function renderModels(){
    const n = new Map(); all.forEach(s => waiting(s).forEach(x => n.set(x.source || 'model', (n.get(x.source || 'model') || 0) + 1)));
    if (model && !n.has(model)) n.set(model, 0);
    $('modelBar').classList.toggle('hidden', !n.size);
    $('modelSel').innerHTML = `<option value="">All models (${[...n.values()].reduce((a, b) => a + b, 0)})</option>`
      + [...n].sort().map(([m, k]) => `<option value="${esc(m)}"${m === model ? ' selected' : ''}>${esc(m)} (${k})</option>`).join('');
    $('modelNote').textContent = n.size > 1 ? `${plural(n.size, 'model')} have drafts waiting` : '';
  }
  function renderQueue(){
    $('emptyAll').classList.toggle('hidden', queue.length > 0 || !!model || need);
    $('queue').classList.toggle('hidden', !queue.length && !model && !need);
    $('slidesQ').innerHTML = queue.length ? queue.map(s => `<li data-id="${esc(s.id)}" role="button" tabindex="0"${s.id === cur ? ' class="on" aria-current="true"' : ''}>${thumb(s)}
      <span class="grow"><b>${esc(s.title || s.id)}</b><span class="note">${plural(s.n, 'draft')} waiting</span></span></li>`).join('')
      : `<li class="empty">${need ? 'No drafts left that need a look' : 'No drafts from this model'}</li>`;
    $('slidesQ').querySelectorAll('li[data-id]').forEach(li => {
      const go = () => open(li.dataset.id);
      li.onclick = go; li.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    });
  }
  function renderPane(){
    const items = [], groups = new Map();
    (doc.regions || []).filter(r => r && r.id).forEach((r, i) => (r.ai_drafts || []).filter(d => d.status === 'ai_draft' && fits(d)).forEach(d => items.push({ r, i, d })));
    items.forEach(x => { const k = x.d.source || 'model'; (groups.get(k) || groups.set(k, []).get(k)).push(x); });
    $('pTitle').textContent = doc.title || cur;
    $('pOpen').href = editorUrl(cur); $('pOpen').classList.toggle('hidden', !ED());
    $('pDetail').href = 'slide.html?id=' + encodeURIComponent(cur);
    // a box with no outline is a rough placeholder, so the draft (a real outline) should usually replace it
    const rough = r => !!r.box && !(r.outline && r.outline.length);
    const spotNote = r => !r.box && !r.outline ? 'This structure has no spot yet, so accepting makes this its spot.'
      : rough(r) ? 'Its current spot is only a rough box. If this outline is right, make it the main spot.'
      : 'It already has an outlined spot. Accept this as a second example, or as the main spot if it is the better one.';
    const one = ({ r, i, d }) => { const main = rough(r) || (!r.box && !r.outline);
      const bE = `<button class="btn sm${main ? '' : ' primary'}" data-act="example"><i data-lucide="check"></i>Accept as an example</button>`,
        bM = `<button class="btn sm${main ? ' primary' : ''}" data-act="main"><i data-lucide="target"></i>Accept as the main spot</button>`;
      return `<div class="draft" data-shape="${esc(d.id)}">
        <a class="peek" href="${editorUrl(cur, r.id, d.id)}" title="Open this draft in the zoom editor">${tissue(doc.image, d.box, d.outline, color(r, i), r.label || r.id)}</a>
        <div class="what"><span class="eyebrow">Proposed for</span><br><b>${esc(r.label || r.id)}</b>
          <span class="src">${conf(d.confidence)}</span>
          ${r.identify ? `<span class="look"><b>Look for:</b> ${esc(r.identify)}</span>` : ''}
          <span class="note">Is the outline on that structure, and does it follow its edge? ${spotNote(r)}</span>
          <a class="note" href="${editorUrl(cur, r.id, d.id)}">Open just this draft in the zoom editor</a></div>
        <div class="acts">${ED() ? `${main ? bM + bE : bE + bM}
          <button class="btn sm danger" data-act="reject"><i data-lucide="x"></i>Reject</button>` : '<span class="note">Editors decide on drafts.</span>'}
          ${window.Tasks ? Tasks.button(G.profile, { link_kind: 'ai_draft', link_slide: cur, link_region: r.id, link_shape: d.id, link_label: `${r.label || r.id}, ${doc.title || cur}` },
            `Review the AI outline of ${r.label || r.id} on ${doc.title || cur}`, { label: 'Assign a task' }) : ''}</div></div>`; };
    $('pBody').innerHTML = items.length ? [...groups].map(([m, l]) => `<div class="mgroup" data-model="${esc(m)}"><div class="mhead">
        <span class="model-chip">${esc(m)}</span><span class="note">${plural(l.length, 'draft')} on this slide</span>
        ${ED() && l.length > 1 ? `<button class="btn sm" data-all="${esc(m)}"><i data-lucide="check-check"></i>Accept all from this model</button>` : ''}
        ${ED() && !need && l.some(x => isHigh(x.d)) && l.some(x => !isHigh(x.d)) ? `<button class="btn sm" data-high="${esc(m)}"><i data-lucide="check-check"></i>Accept all ${Math.round(HIGH * 100)}%+ from this model</button>` : ''}</div>
        ${l.map(one).join('')}</div>`).join('')
      : `<p class="empty" style="padding:18px">${need ? 'Nothing under ' + Math.round(HIGH * 100) + '% confident is waiting on this slide.' : model ? 'No drafts from this model on this slide.' : 'No drafts left on this slide.'}</p>`;
    $('pBody').querySelectorAll('[data-act]').forEach(b => b.onclick = () => decide(b.closest('[data-shape]').dataset.shape, b.dataset.act, b));
    $('pBody').querySelectorAll('[data-all]').forEach(b => b.onclick = () => acceptAll(b.dataset.all, groups.get(b.dataset.all), b));
    $('pBody').querySelectorAll('[data-high]').forEach(b => b.onclick = () => acceptAll(b.dataset.high, groups.get(b.dataset.high).filter(x => isHigh(x.d)), b, `${Math.round(HIGH * 100)}%+ `));
    icons();
    if (wantDraft) { const el = $('pBody').querySelector(`[data-shape="${CSS.escape(wantDraft)}"]`);
      if (el) { el.classList.add('flash'); el.scrollIntoView({ block: 'center' }); el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
      else say('That AI draft is not waiting any more: someone accepted or rejected it.', 'warn');
      wantDraft = ''; }
  }
  async function decide(shape, act, btn){
    const box = btn.closest('.draft'); box.querySelectorAll('button').forEach(x => { x.disabled = true; });
    const what = act === 'reject' ? 'Rejected' : act === 'main' ? 'Accepted as the main spot' : 'Accepted as an example';
    try {
      await Atlas.setDraftStatus(shape, act === 'reject' ? 'rejected' : 'accepted', act !== 'main');
      say(`${what}. ${act === 'reject' ? 'It will not come back.' : 'It is on the slide now, with the same status as the rest of the slide.'}`, 'ok');
      await load(true);
    } catch (e) { box.querySelectorAll('button').forEach(x => { x.disabled = false; }); say('Could not save that decision: ' + e.message, 'err'); }
  }
  // every waiting draft from one model on this slide, each as one more example (a person can still move or delete them)
  async function acceptAll(m, list, btn, which = ''){
    if (!list || !list.length) return;
    if (!confirm(`Accept all ${list.length} ${which}drafts from ${m} on ${doc.title || cur} as examples? Each becomes one more example of its structure.`)) return;
    $('pBody').querySelectorAll('button').forEach(x => { x.disabled = true; });
    let n = 0;
    try { for (const { d } of list) { await Atlas.setDraftStatus(d.id, 'accepted', true); n++; }
      say(`Accepted ${plural(n, 'draft')} from ${m} as examples.`, 'ok');
    } catch (e) { say(`Accepted ${n} of ${list.length}, then: ${e.message}`, 'err'); }
    await load(true);
  }
  async function open(id){
    cur = id; renderQueue();
    try {
      const d = await G.c.rpc('atlas_get_slide', { p_id: id }).then(ok);
      if (!d) throw new Error('not found');
      doc = d; renderPane(); url();
    } catch (e) { say('Could not open the slide: ' + e.message, 'err'); }
  }
  async function load(keep){
    const slides = ok(await G.c.from('atlas_slides').select('id, system_id, title, stain, thumbnail, regions:atlas_regions(id, shapes:atlas_shapes(status, source, confidence))').order('id'));
    all = (slides || []).filter(s => waiting(s).length);
    queue = all.map(s => Object.assign(s, { n: waiting(s).filter(fits).length })).filter(s => s.n > 0);
    Admin.draftBadge(G.c);
    const want = keep ? cur : new URLSearchParams(location.search).get('slide');
    renderModels(); renderQueue();
    if (!queue.length) { cur = ''; $('pTitle').textContent = 'Pick a slide'; $('pBody').innerHTML = ''; url(); return; }
    await open(queue.some(s => s.id === want) ? want : queue[0].id);
  }
  async function start(){
    // Caleb, Dec 17, 2026: task links (one draft, or "the ones that need a look") open the minimal outline check instead.
    // ?full=1 keeps this page.
    const q = new URLSearchParams(location.search);
    if (q.get('full') !== '1' && q.get('slide') && (q.get('draft') || q.get('need') === '1')) { location.replace('review.html' + location.search); return; }
    G = await Admin.gate(); if (!G) return;
    $('app').classList.remove('hidden');
    if (!ED()) say(Admin.ROLE_NOTE.reviewer, 'warn');
    const imp = Admin.importer.dialog(G, async m => { model = m || ''; await load(false); });
    $('importBtn').classList.toggle('hidden', !ED()); $('importBtn').onclick = () => imp.open();
    $('modelSel').onchange = () => { model = $('modelSel').value; load(true); };
    $('needOnly').checked = need; $('needOnly').onchange = () => { need = $('needOnly').checked; load(true); };
    try { await load(false); } catch (e) { say('Could not load the drafts: ' + e.message, 'err'); }
    icons();
  }
  return { start };
})();
