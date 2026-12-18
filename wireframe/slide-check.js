// Guided faculty check (slide.html?slide=<id>&task=check). One structure at a time, numbered, with a plain task:
// is the marked tissue what the label says, does the line follow its edge, is the "Look for" text right.
// Answers save on the structure as region key "check" ({verdict, issues, note, redrawn, by, at}); the end-of-slide
// questions save on the slide as "review" ({teach, missing, by, at}). Both ride in atlas_*.extra, so no migration.
// Uses slide.html's globals at call time (R, D, sel, selEx, labelsOn, markersOn, pick, exs, startTrace, SDB ...).
window.CHECK = (() => {
  const Q = new URLSearchParams(location.search);
  const on = Q.get('task') === 'check';
  const C = { k: 0, items: [], slides: null, fix: false, issues: new Set(), redrawn: false, msg: '', end: false, ex: 0, words: false };
  // the wording students see, editable right in the check (Dr. Maykovich, Dec 8, 2026)
  const WORDS = [['part_of', 'Part of'], ['identify', 'How to recognize it (the "Look for" text)'], ['function', 'What it does'],
    ['description', 'More about it: what it is and what cells are in it (longer; students open it with a click)'], ['pathology_because', 'This is pathology because... (only for pathology)']];
  const VERD = { ok: 'Looks right', fix: 'Needs a fix', unsure: 'Not sure', found: 'Found and drawn', absent: 'Not on this slide' };
  const ISSUES = [['wrong', 'This is not that structure'], ['edge', 'The line does not follow its edge'],
    ['text', 'The "Look for" text is wrong'], ['better', 'There is a clearer example elsewhere'], ['other', 'Something else']];
  const E = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const clean = v => String(v || '').replace(/\s*\u2014\s*/g, ', ').trim();          // the database refuses em dashes
  const checked = r => !!(r.check && r.check.verdict);
  const who = () => { const p = SDB.state.profile; return p ? (p.display_name || p.username || Atlas.shownName(p.email)) : 'faculty (not signed in)'; };
  const urlFor = id => { const u = new URL(location.href); u.searchParams.set('slide', id); u.searchParams.set('task', 'check'); u.searchParams.delete('mode'); u.hash = ''; return u.toString(); };

  function css(){
    document.head.insertAdjacentHTML('beforeend', `<style id="ckCss">
      body.checking #pager, body.checking .panel-foot, body.checking #editbar, body.checking #tools, body.checking .views,
      body.checking #qOpen, body.checking #ebox, body.checking .slidehead a.btn, body.checking #classicNote, body.checking .dbOffer { display:none !important }
      .ck{font-size:14px;line-height:1.45}
      .ck .where{font-size:12.5px;color:#555;margin:0 0 8px}
      .ck h3{display:flex;align-items:center;gap:10px;margin:4px 0 10px;font-size:18px}
      .ck .num{display:inline-grid;place-items:center;min-width:30px;height:30px;border-radius:15px;background:#1F2B33;color:#fff;font-size:14px}
      .ck .look{background:#F3F6F8;border-left:4px solid #2563c9;padding:8px 10px;margin:0 0 10px}
      .ck ol.qs{margin:0 0 12px 18px;padding:0}.ck ol.qs li{margin:3px 0}
      .ck .verd{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}
      .ck .verd button,.ck .big{font:600 14px system-ui;padding:9px 14px;border-radius:8px;border:2px solid #1F2B33;background:#fff;cursor:pointer}
      .ck .verd button[data-v=ok]{background:#2563c9;border-color:#2563c9;color:#fff}
      .ck .verd button[data-v=fix]{background:#fff4d6;border-color:#c27c0e}
      .ck .verd button.on{outline:3px solid #111;outline-offset:2px}
      .ck .fixbox{border:2px solid #c27c0e;border-radius:8px;padding:10px;margin:0 0 10px;background:#fffaf0}
      .ck .fixbox label.iss{display:flex;gap:6px;align-items:flex-start;margin:3px 0;cursor:pointer}
      .ck .fixtools{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
      .ck textarea{width:100%;min-height:58px;box-sizing:border-box;font:inherit;padding:6px;border:1.5px solid #999;border-radius:6px}
      .ck .navrow{display:flex;justify-content:space-between;gap:6px;margin:8px 0 12px}
      .ck .msg{margin:6px 0;font-weight:600}.ck .msg.err{color:#b3261e}.ck .msg.ok{color:#1d5fb8}
      .ck .exn{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:13px}
      .ck ul.list{list-style:none;margin:6px 0 0;padding:0;border-top:1px solid #ddd}
      .ck ul.list li button{display:flex;width:100%;align-items:center;gap:8px;background:none;border:0;border-bottom:1px solid #eee;padding:5px 2px;font:inherit;text-align:left;cursor:pointer}
      .ck ul.list li button.cur{background:#EEF3FB;font-weight:700}
      .ck ul.list .n{min-width:22px;text-align:right;color:#555}
      .ck ul.list .st{margin-left:auto;font-size:11.5px;padding:1px 7px;border-radius:9px;border:1px solid #bbb;color:#555;white-space:nowrap}
      .ck ul.list .st.ok{background:#2563c9;border-color:#2563c9;color:#fff}.ck ul.list .st.fix{background:#fff4d6;border-color:#c27c0e;color:#7a4b00}
      .ck ul.list .st.unsure{background:#efe7fb;border-color:#7a52c7;color:#4b2d8a}
      .ck .foot{margin-top:14px;font-size:12.5px;color:#555}.ck .foot a{color:inherit}
      .ck .how{font-size:12.5px;color:#444;margin:0 0 10px}
      .ck .words{border:2px solid #2563c9;border-radius:8px;padding:10px;margin:0 0 10px;background:#f5f8fe}
      .ck .words label{display:block;font-weight:600;margin:6px 0 2px}.ck .words textarea{min-height:52px;font-weight:400}
      .ck .words textarea[data-w=description]{min-height:140px}
      .ck .student{font-size:13px;margin:0 0 10px}.ck .student dt{font-weight:700;margin-top:4px}.ck .student dd{margin:0 0 0 0}
      .ck details.more summary{cursor:pointer;font-weight:600}.ck details.more p{white-space:pre-line;margin:4px 0}</style>`);
  }

  // called from init(), before the first renderPage: take over the right-hand panel
  function start(){
    css(); document.body.classList.add('checking');
    renderPage = render;                                               // slide.html calls renderPage by name everywhere
    const st0 = setSt;                                                 // drawing hints go to the hidden edit bar: show them in the card
    setSt = t => { st0(t); if (/too short|needs at least|^Line:|^Draw:/.test(t)) { C.msg = (/too short|needs at least/.test(t) ? '!' : '') + t; render(); } };
    const b = document.getElementById('modeBtn');
    b.textContent = 'Leave the check'; b.title = 'Back to the normal slide page';
    b.onclick = () => { const u = new URL(location.href); u.searchParams.delete('task'); u.hash = ''; location.href = u.toString(); };
  }
  // called once the image is open
  async function begin(hash){
    C.begun = true;
    // every structure: marked ones get checked, unmarked ones become "please find one" asks
    C.items = D.image && D.image.file ? R.map((r, i) => i) : [];
    const m = (hash || '').match(/s=([\w-]+)/), want = m ? C.items.findIndex(i => R[i].id === m[1]) : -1;
    C.k = want >= 0 ? want : Math.max(0, C.items.findIndex(i => !checked(R[i])));
    C.end = C.items.length > 0 && C.items.every(i => checked(R[i])) && want < 0;
    show(); loadSlides();
  }
  async function loadSlides(){
    if (Atlas.backend !== 'supabase') return;
    try {
      const c = await Atlas.client();
      const { data, error } = await c.from('atlas_slides').select('id, title, extra, regions:atlas_regions(key, extra, shapes:atlas_shapes(status))');
      if (error) throw error;
      C.slides = data.map(s => { const P = (s.regions || []).filter(r => (r.shapes || []).some(x => x.status === 'accepted'));
        const A = s.regions || [];
        return { id: s.id, title: s.title, off: !!(s.extra && s.extra.faculty_check === false), n: P.length, left: P.length ? A.filter(r => !(r.extra && r.extra.check && r.extra.check.verdict)).length : 0 }; })
        .filter(s => s.n && !s.off)
        .sort((a, b) => (b.id.includes('aperio') - a.id.includes('aperio')) || a.id.localeCompare(b.id));   // the Aperio scans first
      render();
    } catch (e) { C.slides = null; }
  }
  function syncSlide(){ if (!C.slides) return; const s = C.slides.find(x => x.id === SID); if (s) s.left = C.items.filter(i => !checked(R[i])).length; }

  // show structure C.k alone on the slide, zoomed to it
  function show(){
    C.fix = false; C.issues = new Set(); C.redrawn = false; C.ex = 0; C.finding = false; C.words = false;
    labelsOn.clear(); markersOn.clear();
    if (C.end || !C.items.length) { sel = null; render(); if (osd) { osd.viewport.goHome(); update(); } return; }
    const i = C.items[C.k], c = R[i].check;
    if (c && c.verdict === 'fix') { C.issues = new Set(c.issues || []); }
    if (!exs(R[i]).length) { C.finding = true; sel = i; selEx = 0; renderPage(); if (osd) { osd.viewport.goHome(); update(); } return; }
    pick(i, 0); render();
  }
  function go(k, keep){ if (!keep) C.msg = ''; noteDraft = null; C.end = false; C.k = Math.min(Math.max(k, 0), C.items.length - 1); show(); }
  function next(){
    const after = C.items.findIndex((i, k) => k > C.k && !checked(R[i]));
    const any = C.items.findIndex(i => !checked(R[i]));
    if (after >= 0) go(after, true); else if (any >= 0) go(any, true); else { C.end = true; show(); }
  }

  function render(){
    const b = document.getElementById('pageBody'); if (!b) return;
    if (!C.begun) { b.innerHTML = '<div class="ck"><p class="note">Loading the slide...</p></div>'; return; }
    if (!C.items.length && !C.end) { b.innerHTML = `<div class="ck">${where()}<p>No structure is marked on this slide yet, so there is nothing to check here.</p>${slideNav()}</div>`; wire(b); return; }
    if (C.end) { b.innerHTML = `<div class="ck">${where()}${endHTML()}${listHTML()}</div>`; wire(b); return; }
    if (C.finding) { b.innerHTML = `<div class="ck">${where()}${findHTML()}${listHTML()}${foot()}</div>`; wire(b); return; }
    const i = C.items[C.k], r = R[i], n = exs(r).length, c = r.check || {}, done = C.items.filter(j => checked(R[j])).length;
    const size = spotSize(exs(r)[selEx]);
    b.innerHTML = `<div class="ck">${where()}
      <h3><span class="num">${C.k + 1}</span>${E(r.label)}</h3>
      <p class="how">Structure ${C.k + 1} of ${C.items.length} on this slide (${done} answered). Only this structure is drawn on the slide. Pan and zoom as you like.</p>
      ${n > 1 ? `<div class="exn">Marked in ${n} places. <button class="btn" data-exs="-1" aria-label="Previous place">&lsaquo;</button>Place ${selEx + 1} of ${n}<button class="btn" data-exs="1" aria-label="Next place">&rsaquo;</button></div>` : ''}
      <div class="look"><b>Look for:</b> ${r.identify ? E(r.identify) : '<i>No description written yet.</i>'}${size ? `<div class="note">Size of this mark: ${size}</div>` : ''}</div>
      ${wordsHTML(r)}
      <b>Please check three things:</b>
      <ol class="qs"><li>Is the marked tissue really <b>${E(r.label)}</b>?</li>
        <li>Does the line follow its edge (not loose around it, not cutting into its neighbors)?${n > 1 ? ' Check every place.' : ''}</li>
        <li>Is the text a student reads (above) right? Change any wording with <b>Edit the wording</b>.</li></ol>
      ${c.verdict ? `<p class="note">Answered before: <b>${VERD[c.verdict]}</b>${c.by ? ' by ' + E(c.by) : ''}${c.note ? ', "' + E(c.note) + '"' : ''}. Answering again replaces it.</p>` : ''}
      <div class="verd"><button data-v="ok">All three are right</button><button data-v="fix" class="${C.fix ? 'on' : ''}">Something needs a fix</button><button data-v="unsure">Not sure</button></div>
      ${C.fix ? fixHTML(r) : ''}
      ${C.msg ? `<div class="msg ${C.msg.startsWith('!') ? 'err' : 'ok'}">${E(C.msg.replace(/^!/, ''))}</div>` : ''}
      <div class="navrow"><button class="btn" data-go="-1" ${C.k ? '' : 'disabled'}>&lsaquo; Previous</button><button class="btn" data-go="skip">Skip for now &rsaquo;</button></div>
      ${listHTML()}
      ${foot()}</div>`;
    wire(b);
  }
  // what a student reads for this structure, plus an editor for every field of it
  function wordsHTML(r){
    if (C.words) return `<div class="words"><b>Edit the wording students see for ${E(r.label)}</b>
      ${WORDS.map(([k, t]) => `<label>${t}<textarea data-w="${k}">${E(r[k] || '')}</textarea></label>`).join('')}
      <label style="display:flex;gap:6px;align-items:center;font-weight:600"><input type="checkbox" data-w-path ${r.kind === 'pathology' ? 'checked' : ''}>This structure is pathology (it is labeled as pathology on the slide)</label>
      <div class="navrow" style="justify-content:flex-start"><button class="big" data-words-save>Save wording</button><button class="btn" data-words-cancel>Cancel</button></div></div>`;
    const dl = [['Part of', r.part_of], ['What it does', r.function]].filter(x => x[1]).map(([t, v]) => `<dt>${t}</dt><dd>${E(v)}</dd>`).join('');
    return `<div class="student">${r.kind === 'pathology' ? `<p><b>Labeled as pathology:</b> ${r.pathology_because ? 'this is pathology because ' + E(r.pathology_because) : '<i>no reason written yet</i>'}</p>` : ''}
      ${dl ? `<dl>${dl}</dl>` : ''}
      ${r.description ? `<details class="more"><summary>More about it (students click to open)</summary><p>${E(r.description)}</p></details>` : '<p class="note">No longer "More about it" description yet.</p>'}
      <button class="btn" data-words>Edit the wording</button></div>`;
  }
  async function saveWords(b){
    const r = R[C.items[C.k]], prev = JSON.stringify(r), changed = [];
    b.querySelectorAll('[data-w]').forEach(t => { const k = t.dataset.w, v = clean(t.value);
      if ((r[k] || '') === v) return; changed.push(k); if (v) r[k] = v; else if (['description', 'pathology_because'].includes(k)) delete r[k]; else r[k] = ''; });
    const pc = b.querySelector('[data-w-path]');
    if (pc && pc.checked !== (r.kind === 'pathology')) { changed.push('kind'); if (pc.checked) r.kind = 'pathology'; else delete r.kind; }
    if (!changed.length) { C.words = false; C.msg = 'No wording changed.'; render(); return; }
    C.msg = 'Saving...'; render();
    try { const m = await persist(`Faculty wording: ${r.label} (${changed.join(', ')})`);
      C.words = false; C.msg = m || `Saved the new wording for ${r.label}.`; if (typeof buildTags === 'function') buildTags(); render(); }
    catch (e) { Object.keys(r).forEach(k => delete r[k]); Object.assign(r, JSON.parse(prev)); C.msg = '!Not saved: ' + e.message; render(); }
  }
  const foot = () => `<div class="foot">Answers save to the database as you go. <a href="#" data-full>Open the full editor</a> to change anything else on this slide.</div>`;
  function findHTML(){
    const r = R[C.items[C.k]], c = r.check || {}, done = C.items.filter(j => checked(R[j])).length;
    return `<h3><span class="num">${C.k + 1}</span>${E(r.label)}</h3>
      <p class="how">Structure ${C.k + 1} of ${C.items.length} on this slide (${done} answered).</p>
      <div class="look"><b>Please find one.</b> Claude could not find a clear example of ${E(r.label.toLowerCase())} on this slide, or could not see its border well enough to draw it. If you can find one, draw around it; that example is what the model learns from.
        <div style="margin-top:6px"><b>Look for:</b> ${r.identify ? E(r.identify) : '<i>No description written yet.</i>'}</div></div>
      ${c.verdict ? `<p class="note">Answered before: <b>${VERD[c.verdict] || c.verdict}</b>${c.by ? ' by ' + E(c.by) : ''}. Answering again replaces it.</p>` : ''}
      <div class="fixtools"><button class="btn" data-t="add">Draw around one</button><button class="btn" data-t="paint">Paint it</button><button class="btn" data-t="addline">Draw it as a line</button></div>
      <p class="note" style="margin:0 0 8px">Pan and zoom to find it first. Then drag around it like a marker and let go (a line stays open; double-click to finish).</p>
      <label><b>A note, if it helps</b> (optional)<textarea data-note>${E(noteDraft != null ? noteDraft : '')}</textarea></label>
      ${C.msg ? `<div class="msg ${C.msg.startsWith('!') ? 'err' : 'ok'}">${E(C.msg.replace(/^!/, ''))}</div>` : ''}
      <div class="verd" style="margin-top:8px">${C.redrawn ? '<button data-v="found">Save and go to the next structure</button>' : ''}<button data-v="absent">I can't find one on this slide</button><button data-v="unsure">Not sure</button></div>
      <div class="navrow"><button class="btn" data-go="-1" ${C.k ? '' : 'disabled'}>&lsaquo; Previous</button><button class="btn" data-go="skip">Skip for now &rsaquo;</button></div>`;
  }
  function fixHTML(r){
    return `<div class="fixbox"><b>What is wrong?</b> (tick all that fit)
      ${ISSUES.map(([k, t]) => `<label class="iss"><input type="checkbox" data-iss="${k}" ${C.issues.has(k) ? 'checked' : ''}>${t}</label>`).join('')}
      <div style="margin-top:8px"><b>Fix it yourself, if you can.</b> This is the most useful answer for training: the model learns from your line.</div>
      <div class="fixtools"><button class="btn" data-t="fixpart">Fix part of it</button><button class="btn" data-t="paint">Paint it</button><button class="btn" data-t="redo">Redraw the outline</button><button class="btn" data-t="line">Draw it as a line instead</button><button class="btn" data-t="add">Mark a clearer example</button></div>
      <p class="note" style="margin:0 0 6px">Drag around the structure like a marker and let go. A line (for a thin layer or membrane) stays open; double-click to finish it.${C.redrawn ? ' <b>Your drawing is in.</b>' : ''}</p>
      <label><b>Or tell us in words</b>${r.check && r.check.note ? '' : ' (for example: "this is the mantle zone, the paracortex is lower left")'}
        <textarea data-note>${E(noteDraft != null ? noteDraft : r.check && r.check.verdict === 'fix' ? r.check.note : '')}</textarea></label>
      <button class="big" data-save="fix" style="margin-top:8px">Save and go to the next structure</button>${assignLink(r)}</div>`;
  }
  // #86: editors can hand the fix to someone on the task board (opens the quick-create dialog there, in a new tab)
  function assignLink(r){
    const p = SDB.state.profile; if (!p || !['admin', 'editor'].includes(p.role)) return '';
    const q = new URLSearchParams({ new: '1', link_kind: 'structure', link_slide: SID, link_region: r.id, link_label: `${r.label}, ${D.title}`,
      title: `Fix ${r.label} on ${D.title}`, details: clean(noteDraft || '') });
    return `<p class="note" style="margin:8px 0 0"><a href="../admin/tasks.html?${E(q.toString())}" target="_blank" rel="noopener" data-assign-fix>Assign this fix to someone</a> (opens the task board)</p>`;
  }
  function where(){
    const s = C.slides, k = s ? s.findIndex(x => x.id === SID) : -1, total = s ? s.reduce((a, x) => a + x.left, 0) : null;
    return `<p class="where">${k >= 0 ? `Slide ${k + 1} of ${s.length}: ` : ''}<b>${E(D.title)}</b>${total != null ? `. ${total} structure${total === 1 ? '' : 's'} left to check across ${s.length} slides.` : ''}</p>`;
  }
  function listHTML(){
    return `<b>On this slide</b><ul class="list">${C.items.map((i, k) => { const v = R[i].check && R[i].check.verdict;
      return `<li><button data-k="${k}" class="${!C.end && k === C.k ? 'cur' : ''}"><span class="n">${k + 1}</span>${E(R[i].label)}<span class="st ${v === 'found' ? 'ok' : v === 'absent' ? 'unsure' : v || ''}">${v ? VERD[v] || v : exs(R[i]).length ? 'To check' : 'Find one'}</span></button></li>`; }).join('')}</ul>`;
  }
  function endHTML(){
    const v = D.review || {};
    return `<h3><span class="num">&#10003;</span>Every structure here has an answer</h3>
      <p>Two last questions about the whole section, then on to the next slide.</p>
      <ol class="qs"><li>Is this section good enough to teach normal histology from?
        <div class="verd" style="margin-top:4px">${[['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']].map(([k, t]) => `<button data-teach="${k}" class="${v.teach === k ? 'on' : ''}">${t}</button>`).join('')}</div></li>
        <li>Is anything a student should find on this slide missing from the list? Name it, and where it is if you can.
        <textarea data-missing>${E(v.missing)}</textarea></li></ol>
      ${C.msg ? `<div class="msg ${C.msg.startsWith('!') ? 'err' : 'ok'}">${E(C.msg.replace(/^!/, ''))}</div>` : ''}
      <button class="big" data-review>Save${nextSlide() ? ' and go to the next slide' : ''}</button>${slideNav()}`;
  }
  function nextSlide(){ const s = C.slides; if (!s) return null; const k = s.findIndex(x => x.id === SID);
    return s.slice(k + 1).find(x => x.left) || s.find(x => x.left && x.id !== SID) || null; }
  function slideNav(){ const n = nextSlide();
    return `<div class="navrow">${n ? `<a class="btn" href="${E(urlFor(n.id))}">Next slide: ${E(n.title)} (${n.left} to check) &rsaquo;</a>`
      : C.slides ? '<span class="note">No other slide has structures left to check. Thank you.</span>' : ''}</div>`; }

  function wire(b){
    b.querySelectorAll('[data-v]').forEach(x => x.onclick = () => { const v = x.dataset.v;
      if (v === 'fix') { C.fix = !C.fix; render(); return; } save(v); });
    b.querySelectorAll('[data-iss]').forEach(x => x.onchange = () => { x.checked ? C.issues.add(x.dataset.iss) : C.issues.delete(x.dataset.iss); });
    // #86: the note typed so far goes along as the task's details
    b.querySelectorAll('a[data-assign-fix]').forEach(a => a.onclick = () => { const t = b.querySelector('[data-note]'), u = new URL(a.href);
      u.searchParams.set('details', clean(t ? t.value : '')); a.href = u.toString(); });
    b.querySelectorAll('[data-t]').forEach(x => x.onclick = () => { keepNote(b); const t = x.dataset.t;
      if (t === 'fixpart') { fixPart(); C.msg = 'Erase the wrong part, then draw from one gold end to the other.'; render(); return; }
      if (t === 'paint') { paintPart(); C.msg = 'Paint over the structure. Everything painted becomes its outline.'; render(); return; }
      if (t === 'redo') startTrace(false, false); else if (t === 'line') startTrace(false, true); else startTrace(true, t === 'addline');
      C.msg = /line/.test(t) ? 'Draw the line on the slide now.' : 'Draw on the slide now.'; render(); });
    b.querySelectorAll('[data-save]').forEach(x => x.onclick = () => save('fix'));
    b.querySelectorAll('[data-go]').forEach(x => x.onclick = () => x.dataset.go === 'skip' ? (C.k + 1 < C.items.length ? go(C.k + 1) : next()) : go(C.k - 1));
    b.querySelectorAll('[data-k]').forEach(x => x.onclick = () => go(+x.dataset.k));
    b.querySelectorAll('[data-exs]').forEach(x => x.onclick = () => { const n = exs(R[sel]).length; pick(sel, (selEx + +x.dataset.exs + n) % n); render(); });
    b.querySelectorAll('[data-full]').forEach(x => x.onclick = e => { e.preventDefault(); const u = new URL(location.href); u.searchParams.delete('task'); u.searchParams.set('mode', 'edit'); location.href = u.toString(); });
    b.querySelectorAll('[data-teach]').forEach(x => x.onclick = () => { D.review = Object.assign({}, D.review, { teach: x.dataset.teach }); render(); });
    const rv = b.querySelector('[data-review]'); if (rv) rv.onclick = saveReview;
    b.querySelectorAll('[data-words]').forEach(x => x.onclick = () => { keepNote(b); C.words = true; C.msg = ''; render(); });
    b.querySelectorAll('[data-words-cancel]').forEach(x => x.onclick = () => { C.words = false; render(); });
    b.querySelectorAll('[data-words-save]').forEach(x => x.onclick = () => saveWords(b));
  }
  let noteDraft = null;
  const keepNote = b => { const t = b.querySelector('[data-note]'); if (t) noteDraft = t.value; };

  async function persist(note){
    if (!SDB.active()) { markDirty(); return 'Saved in this browser (files mode: download the slide file to share).'; }
    const ok = await SDB.saveNow(note);
    if (!ok) { const st = document.getElementById('dbSt'); throw new Error(st ? st.textContent : 'not saved'); }
    return null;
  }
  async function save(verdict){
    const i = C.items[C.k], r = R[i], t = document.querySelector('.ck [data-note]');
    const note = clean(t ? t.value : noteDraft || ''); noteDraft = null;
    if (verdict === 'fix' && !C.issues.size && !note && !C.redrawn) { C.msg = '!Tick what is wrong, redraw it, or write a few words, then save.'; render(); return; }
    const prev = r.check;
    r.check = Object.assign({ verdict, by: clean(who()), at: new Date().toISOString() },
      verdict === 'fix' ? { issues: [...C.issues], redrawn: C.redrawn } : {}, verdict === 'found' ? { redrawn: true } : {}, note && verdict !== 'ok' ? { note } : {});
    C.msg = 'Saving...'; render();
    try { const m = await persist(`Faculty check: ${r.label}, ${VERD[verdict].toLowerCase()}`);
      syncSlide(); C.msg = m || `Saved: ${r.label}, ${VERD[verdict].toLowerCase()}.`; next(); }
    catch (e) { r.check = prev; C.msg = '!Not saved: ' + e.message; render(); }
  }
  async function saveReview(){
    const t = document.querySelector('.ck [data-missing]');
    D.review = Object.assign({}, D.review, { missing: clean(t ? t.value : ''), by: clean(who()), at: new Date().toISOString() });
    C.msg = 'Saving...'; render();
    try { const m = await persist('Faculty check: whole-section questions');
      const n = nextSlide(); if (n && !m) { location.href = urlFor(n.id); return; }
      C.msg = m || 'Saved. Thank you.'; render(); }
    catch (e) { C.msg = '!Not saved: ' + e.message; render(); }
  }
  // the pen finished (open: true for a line, false for an outline) or was cancelled (null)
  function traced(open){
    if (open === null) { C.msg = 'Drawing cancelled.'; render(); return; }
    C.redrawn = true;
    if (!C.finding) { C.fix = true; if (!C.issues.size) C.issues.add('edge'); }
    C.msg = `Your ${open ? 'line' : 'outline'} is in. Add a note if it helps, then save.`;
    labelsOn.clear(); markersOn.clear(); labelsOn.add(R[sel].id); markersOn.add(R[sel].id); update(); render();
  }

  return { on, start, begin, traced, state: C };
})();
