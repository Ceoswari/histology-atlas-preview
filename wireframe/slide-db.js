// Faculty edit mode, database side (#82 phase 2). Loaded by slide.html in <head>; everything runs only when called,
// and only does something in ?mode=edit with the supabase backend (files mode keeps the localStorage draft + Download/Copy).
// Uses slide.html's globals at call time (SID, D, R, editMode, dirty, osd, loadDraft, markerSVG, labelPos, scol, refreshAll ...).
window.SDB = (() => {
  const S = { canSave: false, profile: null, timer: null, notes: [], busy: null, unsynced: false, drafts: {}, dsel: null, dkey: '', only: null };
  const active = () => typeof editMode !== 'undefined' && editMode && window.Atlas && Atlas.backend === 'supabase';
  const TKEY = () => 'histo-edit-at-' + SID, USE = () => 'histo-use-draft-' + SID;
  const hhmm = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const el = id => document.getElementById(id);
  const ls = (k, v) => { try { v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };

  function css(){
    if (el('sdbCss')) return;
    document.head.insertAdjacentHTML('beforeend', `<style id="sdbCss">
      #dbSt{color:#333;font-weight:600}#dbSt.err{color:#b3261e}#dbSt.ok{color:#2e7d4f}#dbSt a{color:inherit}
      .dbOffer{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 10px;background:#fff6d6;border-bottom:2px dashed #222;font-size:13px}
      .dtag{position:absolute;z-index:6;white-space:nowrap;font:600 11px system-ui;background:rgba(255,255,255,.95);border:1.5px dashed #444;
        padding:1px 6px;cursor:pointer;transform:translate(8px,-50%)}
      .dtag.on{background:#222;color:#fff}
      #dpanel{position:absolute;top:10px;right:10px;z-index:9;background:#fff;border:1.5px solid #222;padding:8px 10px;width:290px;font-size:13px}
      #dpanel .acts{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}</style>`);
  }
  function st(html, kind = ''){ const s = el('dbSt'); if (s) { s.className = kind; s.innerHTML = html; } }
  const signInLink = () => `<a href="../admin/login.html">Sign in to save to the database</a>`;

  // editbar: database status + "Save to database"; checks who is signed in
  async function start(){
    if (!active() || el('dbSt')) return; css();
    el('editSt').insertAdjacentHTML('beforebegin', `<button class="btn" id="dbSave" title="Save the whole slide to the database (Cmd+S)">Save to database</button><span id="dbSt">Checking sign-in...</span>`);
    el('dbSave').onclick = () => saveNow('saved from the editor');
    try {
      const s = await Atlas.session(); S.profile = s ? await Atlas.profile() : null;
      S.canSave = !!S.profile && ['admin', 'editor'].includes(S.profile.role);
      if (!s) st(signInLink());
      else if (!S.canSave) st(`Signed in as ${S.profile ? S.profile.role : 'someone without an atlas role'}: cannot save. ${signInLink()} with an editor account`, 'err');
      else st(`Signed in as ${S.profile.email || 'editor'} (${S.profile.role})`);
    } catch (e) { st(`Database unreachable: ${e.message}`, 'err'); }
    el('dbSave').disabled = !S.canSave;
  }

  // AI drafts ride on the database doc as region.ai_drafts; keep them out of D (never saved, never exported)
  function takeDrafts(doc, reset = true){
    if (reset) S.drafts = {};
    (doc.regions || []).forEach(r => { if (r && r.ai_drafts) { if (reset) S.drafts[r.id] = r.ai_drafts; delete r.ai_drafts; } });
    S.dkey = '';
  }
  // init(): the database doc in; the doc to show out. Offers a newer local draft instead of loading it silently.
  function prepare(d){
    takeDrafts(d);
    const dr = loadDraft(); let use = false;
    try { use = sessionStorage.getItem(USE()) === '1'; sessionStorage.removeItem(USE()); } catch {}
    if (dr && use) { takeDrafts(dr, false); dirty = true; S.unsynced = true; return dr; }
    if (dr) offer();
    return d;
  }
  async function offer(){
    css(); const at = +(localStorage.getItem(TKEY()) || 0);
    let last = null;
    try { const c = await Atlas.client();
      const { data } = await c.from('atlas_revisions').select('at').eq('slide_id', SID).order('at', { ascending: false }).limit(1);
      last = data && data[0] ? Date.parse(data[0].at) : null; } catch {}
    const newer = !last || (at && at > last);
    const when = at ? `from ${hhmm(at)}` : '';
    el('editbar').insertAdjacentHTML('afterend', `<div class="dbOffer" id="dbOffer"><b>You have unsaved edits in this browser ${when}</b>
      <span>${last ? (newer ? `newer than the last database save (${hhmm(last)})` : `older than the last database save (${hhmm(last)})`) : ''}.
      You are looking at the database copy; editing now replaces that draft.</span>
      <button class="btn" id="dbUse">Use my unsaved draft</button><button class="btn" id="dbDrop">Discard draft</button></div>`);
    el('dbUse').onclick = () => { try { sessionStorage.setItem(USE(), '1'); } catch {} location.reload(); };
    el('dbDrop').onclick = () => { ls(EDKEY); ls(TKEY()); el('dbOffer').remove(); };
  }

  // ---- saving: Save / Cmd+S queue a save (debounced); the whole document goes to atlas_save_slide ----
  function touched(){ if (!active()) return; S.unsynced = true; ls(TKEY(), String(Date.now())); }
  function queue(note){
    if (!active()) return;
    if (!S.canSave) { st(signInLink()); return; }
    if (note) S.notes.push(note);
    st('Saving...'); clearTimeout(S.timer); S.timer = setTimeout(() => flush().catch(() => {}), 600);   // the error is shown in #dbSt
  }
  async function flush(){
    clearTimeout(S.timer); S.timer = null;
    if (S.busy) { await S.busy.catch(() => {}); }
    const snap = JSON.stringify(D), note = S.notes.splice(0).join('; ') || null;
    st('Saving...');
    S.busy = Atlas.saveSlide(JSON.parse(snap), note).then(res => {
      if (res) { takeDrafts(res); }
      if (JSON.stringify(D) === snap) { S.unsynced = false; ls(EDKEY); ls(TKEY()); const o = el('dbOffer'); if (o) o.remove(); }
      st(`Saved to database at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`, 'ok');
      if (osd) update();
      return true;
    }, e => { st(`Not saved to the database: ${e.message}. Your edits are still in this browser.`, 'err'); throw e; })
      .finally(() => { S.busy = null; });
    return S.busy;
  }
  function saveNow(note){ if (!active()) return Promise.resolve(false); if (!S.canSave) { st(signInLink()); return Promise.resolve(false); }
    if (note) S.notes.push(note); return flush().catch(() => false); }

  // ---- AI drafts: dashed shapes with an "AI draft" tag; select one to accept or reject ----
  const all = () => (typeof R === 'undefined' ? [] : R.flatMap((r, i) => (S.drafts[r.id] || []).filter(d => d && d.box).map(d => ({ i, d }))));
  const list = () => S.only ? all().filter(x => x.d.id === S.only) : all();   // opened from AI drafts: only that one draft shows
  function svg(){
    if (!active() || !osd) return '';
    const L = list(); tags(L);
    return L.map(({ i, d }) => markerSVG(d, scol(i), !(S.dsel && S.dsel.id === d.id))).join('');
  }
  function tags(L){
    let box = el('dtags');
    if (!box) { box = document.createElement('div'); box.id = 'dtags'; }
    if (box.parentNode !== el('tags').parentNode) el('tags').parentNode.appendChild(box);   // follow #tags into the viewer
    const key = L.map(x => x.d.id).join('|') + '#' + (S.dsel ? S.dsel.id : '');
    if (key !== S.dkey) { S.dkey = key;
      box.innerHTML = L.map(({ i, d }) => `<div class="dtag${S.dsel && S.dsel.id === d.id ? ' on' : ''}" data-id="${d.id}" style="border-color:${scol(i)}"
        title="AI draft from ${esc(d.source || 'a model')}${d.confidence != null ? ', confidence ' + Math.round(d.confidence * 100) + '%' : ''}">AI draft: ${esc(R[i].label)}</div>`).join('');
      box.querySelectorAll('.dtag').forEach(t => t.onclick = e => { e.stopPropagation(); pickDraft(t.dataset.id); }); }
    L.forEach(({ d }) => { const t = box.querySelector(`[data-id="${d.id}"]`), p = labelPos(d); if (t) { t.style.left = p.x + 'px'; t.style.top = p.y + 'px'; } });
  }
  function pickDraft(id){
    const hit = all().find(x => x.d.id === id); closePanel(); if (!hit) return;
    const { i, d } = hit, r = R[i]; S.dsel = d; S.owner = r.id; S.dkey = '';
    const conf = d.confidence != null ? `, confidence ${Math.round(d.confidence * 100)}%` : '';
    el('tags').parentNode.insertAdjacentHTML('beforeend', `<div id="dpanel"><b>AI draft: ${esc(r.label)}</b>
      <div class="note">From ${esc(d.source || 'a model')}${conf}. Students never see drafts.</div>
      ${S.canSave ? '' : `<div class="note">${signInLink()} as an editor to accept or reject it.</div>`}
      <div class="acts">${r.box ? `<button class="btn" data-a="ex">Accept as another example</button>
        <button class="btn" data-a="spot" title="The current spot becomes the last example">Accept as the main spot</button>`
        : '<button class="btn" data-a="spot">Accept as the spot</button>'}
        <button class="btn" data-a="rej">Reject</button><button class="btn" data-a="close">Close</button></div>
      ${S.only ? `<div class="note" style="margin-top:6px">Showing only this draft. <a href="#" data-a="showall">Show all ${all().length} AI drafts</a></div>` : ''}
      <div class="note" style="margin-top:6px">To fix the shape, accept it, then drag its points or redraw it with the pen.</div></div>`);
    el('dpanel').querySelectorAll('[data-a]').forEach(b => { b.disabled = b.dataset.a !== 'close' && !S.canSave;
      b.onclick = e => { e.preventDefault(); ({ ex: () => decide(d, 'accepted', true), spot: () => decide(d, 'accepted', false), rej: () => decide(d, 'rejected'), close: closePanel,
        showall: () => { S.only = null; S.dkey = ''; pickDraft(d.id); } })[b.dataset.a](); }; });
    if (osd) update();
  }
  function closePanel(){ const p = el('dpanel'); if (p) p.remove(); if (S.dsel) { S.dsel = null; S.dkey = ''; if (osd) update(); } }
  async function decide(d, status, asExample){
    try {
      if (S.unsynced || S.timer) { st('Saving your edits first...'); if (!(await saveNow('before an AI draft decision'))) return; }
      st(status === 'rejected' ? 'Rejecting the draft...' : 'Accepting the draft...');
      const res = await Atlas.setDraftStatus(d.id, status, asExample);
      const fresh = JSON.parse(JSON.stringify(res)); takeDrafts(res);
      if (status === 'accepted') {   // take the region as the database now has it (its spot and examples changed there)
        const nr = (fresh.regions || []).find(x => x.id === S.owner), k = nr ? R.findIndex(r => r.id === nr.id) : -1;
        if (k >= 0) { delete nr.ai_drafts; R[k] = nr; markersOn.add(nr.id); saveVis(); }
        refreshAll();
      }
      S.only = null; closePanel(); st(status === 'rejected' ? 'Draft rejected' : 'Draft accepted and saved to the database. Back on the AI drafts page, the next one is waiting.', 'ok');
    } catch (e) { st(`The database refused: ${e.message}`, 'err'); }
  }

  // opened from the AI drafts page (#d=<draft id>): zoom onto that draft, open its structure, show only it, open its panel
  function focus(id, i){
    const hit = all().find(x => x.d.id === id);
    if (!hit) { st('That AI draft was already decided, or is not on this slide', 'err'); if (i >= 0) pick(i); else update(); return; }
    S.only = id; const k = hit.i, [x, y, w, h] = hit.d.box, pad = 1.2;
    sel = k; selEx = 0; detailOpen = true; labelsOn.add(R[k].id); markersOn.add(R[k].id); saveVis(); page = 0; renderPage();
    const vs = document.getElementById('viewSel'); if (vs) vs.value = k;
    if (osd) osd.viewport.fitBounds(osd.viewport.imageToViewportRectangle((x - w*pad)*W, (y - h*pad)*H, w*(1+2*pad)*W, h*(1+2*pad)*H));
    pickDraft(id);
  }

  return { active, start, prepare, touched, queue, saveNow, svg, closePanel, focus, state: S };
})();
