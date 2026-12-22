// Quiz editor (admin/quizzes.html, #82 phase 3). Edits one slide's quiz list and saves the whole slide with
// atlas_save_slide, so the database runs the validator rules and writes a revision. Each item keeps the keys it
// already had (and their order); a hidden item carries "visible": false in the slide document.
Admin.quizzes = (() => {
  const { $, esc, icons, ok, say, inline } = Admin;
  // 'click' is not a stored type: it is an Identify item with "ask": "click" (students click on the structure on the slide;
  // Thirth, Dec 17, 2026). "example" (1 = the first) picks which drawn example an Identify item shows; none = a random one.
  const TYPES = [['identify', 'Identify: name the outlined structure'], ['click', 'Identify: click on the structure'], ['mcq', 'Multiple choice'], ['function', 'Function']];
  const NAME_IT = 'Name the outlined structure.';
  const uiType = q => q.type === 'identify' && q.ask === 'click' ? 'click' : q.type;
  const exCount = id => { const r = doc && (doc.regions || []).find(x => x.id === id); return r ? [r.box, ...(r.examples || []).map(e => e && e.box)].filter(Boolean).length : 0; };
  const exampleOpts = (id, cur) => { const n = exCount(id); return `<option value="">A random example</option>`
    + Array.from({ length: n }, (_, i) => `<option value="${i + 1}"${+cur === i + 1 ? ' selected' : ''}>Example ${i + 1} of ${n}</option>`).join(''); };
  let G = null, ED = false, kit = null, slideId = '', doc = null, sortItems = null;
  // Thirth, Dec 17, 2026: students also get an automatic "name it" or "click on it" question for every structure
  // drawn on a slide that has an image, unless a shown written Identify question already covers it (wireframe/quiz.html,
  // build). The editor counts and lists those too, so its numbers match what students get.
  // Faculty control (Thirth, Dec 17, 2026): the slide's "auto_quiz": false turns automatic questions off; "auto_quiz_skip"
  // lists structures left out. Both live on the slide (extra keys, no schema change) and wireframe/quiz.html honors them.
  const autoCandidates = (d, quiz) => { if (!d || !d.image || !d.image.file) return [];
    const covered = new Set((quiz || []).filter(q => q && q.visible !== false && q.type === 'identify' && q.region).map(q => q.region));
    return (d.regions || []).filter(r => r && r.box && !covered.has(r.id)); };
  const autoOn = d => !d || d.auto_quiz !== false;
  const skipped = d => new Set((d && Array.isArray(d.auto_quiz_skip) ? d.auto_quiz_skip : []));
  const autoRegions = (d, quiz) => autoOn(d) ? autoCandidates(d, quiz).filter(r => !skipped(d).has(r.id)) : [];
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  function summary(){
    if (!doc) return;
    const quiz = readItems(), shown = quiz.filter(q => q.visible !== false).length, hid = quiz.length - shown, auto = autoRegions(doc, quiz);
    if (!$('quizSum')) $('items').insertAdjacentHTML('beforebegin', '<div id="quizSum" class="quizsum"></div>');
    if (!$('autoList')) $('addItem').insertAdjacentHTML('afterend', '<details id="autoList" class="autolist"></details>');
    $('quizSum').innerHTML = `<b>Students get ${plural(shown + auto.length, 'question')}</b> on this slide: ${shown} written${hid ? ` (${hid} hidden, not counted)` : ''} + ${auto.length} automatic.`;
    const img = !!(doc.image && doc.image.file), a = $('autoList'), keep = a.open, on = autoOn(doc), skip = skipped(doc), cands = autoCandidates(doc, quiz);
    a.hidden = !img;
    a.innerHTML = `<summary>Automatic questions (${auto.length}${on ? '' : ', turned off'}): name the outlined structure, or click on it</summary>
      <label class="vis autosw" title="Students get automatic questions on this slide only when it is on"><input type="checkbox" role="switch" data-auto="all"${on ? ' checked' : ''}${ED ? '' : ' disabled'}>
        <span>Automatic questions on this slide</span><span class="onoff" aria-hidden="true"></span></label>
      <p class="note">One for every drawn structure no shown Identify question above covers, on a random example, asked as "name it" or "click on it" at random.
      Untick a structure to leave it out. <b>Edit</b> turns it into a written question you can change; that replaces the automatic one.</p>
      ${cands.length ? `<ul class="autoitems${on ? '' : ' off'}">${cands.map(r => `<li><label><input type="checkbox" data-auto-r="${esc(r.id)}"${skip.has(r.id) ? '' : ' checked'}${on && ED ? '' : ' disabled'}>
        <span>${esc(r.label || r.id)}</span></label>${ED ? `<button class="btn sm" type="button" data-auto-edit="${esc(r.id)}" title="Make this a written question you can edit"><i data-lucide="pencil"></i>Edit</button>` : ''}</li>`).join('')}</ul>`
        : '<p class="note">None: every drawn structure has a written Identify question.</p>'}`;
    a.open = keep;
    const sw = a.querySelector('[data-auto="all"]');
    if (sw) sw.onchange = () => { if (sw.checked) delete doc.auto_quiz; else doc.auto_quiz = false; kit.set(true); summary(); };
    a.querySelectorAll('[data-auto-r]').forEach(cb => cb.onchange = () => { const S = skipped(doc); cb.checked ? S.delete(cb.dataset.autoR) : S.add(cb.dataset.autoR);
      if (S.size) doc.auto_quiz_skip = [...S]; else delete doc.auto_quiz_skip; kit.set(true); summary(); });
    a.querySelectorAll('[data-auto-edit]').forEach(b => b.onclick = () => editAuto(b.dataset.autoEdit));
    icons();
  }
  // an automatic question becomes a written one, filled in with what students get now; it then replaces the automatic one
  function editAuto(id){
    const r = (doc.regions || []).find(x => x.id === id); if (!r) return;
    const n = $('noItems'); if (n) n.remove();
    const q = { type: 'identify', region: r.id, prompt: NAME_IT, answer: r.label || r.id, why: r.identify ? `How to recognize it: ${r.identify}` : '' };
    $('items').insertAdjacentHTML('beforeend', itemCard(q, $('items').querySelectorAll('.qitem').length).replace(/data-i="\d+"/, 'data-i="new"'));
    const card = $('items').lastElementChild;
    card.querySelector('[data-act="rm"]').onclick = () => { card.remove(); kit.set(true); summary(); };
    wireCard(card); $('focusBtn').disabled = false; icons(); kit.set(true); summary();
    card.classList.add('flash'); card.scrollIntoView({ block: 'center', behavior: 'smooth' }); card.querySelector('[data-k="prompt"]').focus();
  }
  const strip = d => { (d.regions || []).forEach(r => { if (r && typeof r === 'object') delete r.ai_drafts; }); return d; };

  const regionOpts = sel => {
    const rs = (doc.regions || []).filter(r => r && r.id);
    const missing = sel && !rs.some(r => r.id === sel) ? `<option value="${esc(sel)}" selected>${esc(sel)} (not on this slide)</option>` : '';
    return '<option value="">(no structure)</option>' + missing + rs.map(r => `<option value="${esc(r.id)}"${r.id === sel ? ' selected' : ''}>${esc(r.label || r.id)}</option>`).join('');
  };
  function itemCard(q, i){
    const hidden = q.visible === false, mcq = q.type === 'mcq', ut = uiType(q), ident = ut === 'identify' || ut === 'click';
    return `<div class="qitem${hidden ? ' off' : ''}" data-i="${i}">
      <header><span class="handle" title="Drag to reorder"${ED ? '' : ' hidden'}><i data-lucide="grip-vertical"></i></span><b class="grow">Question ${i + 1}</b>
        <label class="vis" title="Students see this item only when it is on"><input type="checkbox" role="switch" data-k="visible" aria-label="Shown to students"${hidden ? '' : ' checked'}><span>Shown to students</span><span class="onoff" aria-hidden="true"></span></label>
        <button class="btn sm danger" data-act="rm" data-edit><i data-lucide="trash-2"></i>Delete</button></header>
      <div class="three">
        <label class="f"><span>Type</span><select data-k="type">${TYPES.map(([v, l]) => `<option value="${v}"${v === ut ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="f"><span>Structure</span><select data-k="region">${regionOpts(q.region)}</select></label>
        <label class="f"><span>Answer</span><input type="text" data-k="answer" value="${esc(q.answer)}"></label>
      </div>
      <label class="f${ident ? '' : ' hidden'}" data-exrow><span>Which example on the slide</span><select data-k="example">${exampleOpts(q.region, q.example)}</select></label>
      <label class="f"><span>Prompt</span><textarea data-k="prompt" rows="2">${esc(q.prompt)}</textarea></label>
      <label class="f${mcq ? '' : ' hidden'}" data-mcq><span>Choices (one per line; the answer must be one of them)</span>
        <textarea data-k="choices" rows="4">${esc(Array.isArray(q.choices) ? q.choices.join('\n') : '')}</textarea></label>
      <label class="f"><span>Why (shown after the answer)</span><textarea data-k="why" rows="2">${esc(q.why)}</textarea></label></div>`;
  }
  function wireCard(card){
    const ty = card.querySelector('[data-k="type"]'), rg = card.querySelector('[data-k="region"]'), exr = card.querySelector('[data-exrow]');
    ty.addEventListener('change', () => { card.querySelector('[data-mcq]').classList.toggle('hidden', ty.value !== 'mcq'); exr.classList.toggle('hidden', !['identify', 'click'].includes(ty.value));
      // a ready-made prompt follows the type, so a click question never says "name the outlined structure"; written ones stay
      const pr = card.querySelector('[data-k="prompt"]'), r = (doc.regions || []).find(x => x.id === rg.value), click = `Click on the ${((r && r.label) || 'structure').toLowerCase()}.`;
      if (ty.value === 'click' && pr.value.trim() === NAME_IT) pr.value = click; else if (ty.value === 'identify' && pr.value.trim() === click) pr.value = NAME_IT; });
    rg.addEventListener('change', () => { exr.querySelector('select').innerHTML = exampleOpts(rg.value, ''); });
  }
  function render(){
    const quiz = doc.quiz || [];
    $('items').innerHTML = quiz.length ? quiz.map(itemCard).join('') : '<div class="empty-state" id="noItems"><b>No quiz items yet</b><p>Add the first question below. It is tied to this slide and its structures.</p></div>';
    $('focusBtn').disabled = !quiz.length;
    $('items').querySelectorAll('.qitem').forEach(card => {
      card.querySelector('[data-act="rm"]').onclick = () => { card.remove(); kit.set(true); summary(); };
      wireCard(card);
      card.querySelector('[data-k="visible"]').addEventListener('change', e => card.classList.toggle('off', !e.target.checked));
    });
    if (sortItems) sortItems.destroy();
    sortItems = ED && window.Sortable ? new Sortable($('items'), { handle: '.handle', animation: 120, draggable: '.qitem', onEnd: () => kit.set(true) }) : null;
    if (!ED) Admin.readOnly($('fields'));
    summary(); icons();
  }
  // the edited list, built on each item's original object so unknown keys and key order survive
  function readItems(){
    const orig = doc.quiz || [];
    return [...$('items').querySelectorAll('.qitem')].map(card => {
      const i = card.dataset.i, q = i === 'new' ? {} : JSON.parse(JSON.stringify(orig[+i]));
      const v = k => card.querySelector(`[data-k="${k}"]`);
      const put = (k, val) => { if (val === '' || val == null) { if (k in q) q[k] = k === 'region' ? null : ''; } else q[k] = val; };
      const ut = v('type').value; q.type = ut === 'click' ? 'identify' : ut;
      if (ut === 'click') q.ask = 'click'; else delete q.ask;
      const exv = v('example') && v('example').value; if (q.type === 'identify' && exv) q.example = +exv; else delete q.example;
      put('region', v('region').value); put('prompt', v('prompt').value.trim()); put('answer', v('answer').value.trim());
      if (q.type === 'mcq') q.choices = v('choices').value.split('\n').map(x => x.trim()).filter(Boolean); else delete q.choices;
      put('why', v('why').value.trim());
      if (v('visible').checked) delete q.visible; else q.visible = false;
      return q;
    });
  }
  async function open(id){
    if (!kit.confirmLeave()) { $('slide').value = slideId; return; }
    slideId = id; kit.set(false); inline($('saveMsg'), '');
    if (!id) { $('fields').classList.add('hidden'); $('pickHint').classList.remove('hidden'); $('focusBtn').disabled = true; $('slideLink').classList.add('hidden'); return; }
    try {
      doc = strip(ok(await G.c.rpc('atlas_get_slide', { p_id: id })));
      if (!doc) throw new Error('not found');
      Admin.showsOn([['Quiz page for this slide', `quiz.html?slide=${encodeURIComponent(id)}`], ['module and block quizzes', 'quiz.html?system=heme-onc']],
        `quiz.html?slide=${encodeURIComponent(id)}`);
      $('preview').href = `../wireframe/quiz.html?slide=${encodeURIComponent(id)}&backend=supabase`; $('preview').classList.remove('hidden');
      $('pickHint').classList.add('hidden'); $('fields').classList.remove('hidden'); render();
      $('slideLink').href = 'slide.html?id=' + encodeURIComponent(id); $('slideLink').classList.remove('hidden');
      history.replaceState(null, '', '?slide=' + encodeURIComponent(id));
    } catch (e) { say('Could not open the slide: ' + e.message, 'err'); }
  }
  async function save(){
    const quiz = readItems();
    const bad = quiz.findIndex(q => q.type === 'mcq' && (q.choices.length < 2 || !q.choices.includes(q.answer)));
    if (bad >= 0) { inline($('saveMsg'), `Item ${bad + 1}: multiple choice needs at least two choices, and the answer must be one of them.`); return; }
    const d = JSON.parse(JSON.stringify(doc)); d.quiz = quiz;
    inline($('saveMsg'), 'Saving...', '');
    try {
      doc = strip(await Atlas.saveSlide(d, 'quiz edit in admin'));
      kit.set(false); render(); inline($('saveMsg'), `Saved ${quiz.length} quiz ${quiz.length === 1 ? 'item' : 'items'}.`, 'ok');
    } catch (e) { inline($('saveMsg'), e.message); }   // the database's own message
  }

  // ---- focus: one question at a time, the way students meet it, built from what is in the form now ----
  function focusMode(){
    let L = [], at = 0, shown = false;
    const T = Object.fromEntries(TYPES);
    const label = id => { const r = (doc.regions || []).find(x => x.id === id); return r ? r.label || r.id : ''; };
    function draw(){
      const q = L[at]; shown = false;
      $('fHead').textContent = `Question ${at + 1}`; $('fPos').textContent = `${at + 1} of ${L.length}${q.visible === false ? ', hidden from students' : ''}`;
      const choices = q.type === 'mcq' ? q.choices || [] : [];
      $('fBody').innerHTML = `<span class="eyebrow">${esc(T[q.type] || q.type)}${q.region ? ' · ' + esc(label(q.region)) : ''}</span>
        <p class="stem">${esc(q.prompt || (uiType(q) === 'click' ? `Click on the ${(label(q.region) || 'structure').toLowerCase()}.` : q.type === 'identify' ? NAME_IT : 'No prompt written yet.'))}</p>
        ${choices.length ? choices.map(c => `<div class="choice" data-c="${esc(c)}">${esc(c)}</div>`).join('') : `<p class="note">${uiType(q) === 'click' ? 'Students click on it on the slide.' : 'Students pick the structure name.'}</p>`}
        <div id="fAns" hidden><p><b>Answer:</b> ${esc(q.answer || 'not set')}</p>${q.why ? `<div class="why">${esc(q.why)}</div>` : ''}</div>`;
      $('fPrev').disabled = at === 0; $('fNext').disabled = at === L.length - 1; $('fReveal').textContent = 'Show the answer';
    }
    const reveal = () => { const q = L[at]; shown = !shown; $('fAns').hidden = !shown; $('fReveal').textContent = shown ? 'Hide the answer' : 'Show the answer';
      $('fBody').querySelectorAll('.choice').forEach(c => c.classList.toggle('right', shown && c.dataset.c === q.answer)); };
    const close = () => { $('focus').classList.add('hidden'); $('focusBtn').focus(); };
    $('focusBtn').onclick = () => { L = readItems(); if (!L.length) return; at = 0; draw(); $('focus').classList.remove('hidden'); $('fNext').focus(); icons(); };
    $('fPrev').onclick = () => { if (at > 0) { at--; draw(); } };
    $('fNext').onclick = () => { if (at < L.length - 1) { at++; draw(); } };
    $('fReveal').onclick = reveal; $('fClose').onclick = close;
    $('focus').addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') $('fNext').click(); if (e.key === 'ArrowLeft') $('fPrev').click(); });
    $('focus').addEventListener('click', e => { if (e.target === $('focus')) close(); });
  }

  async function start(){
    G = await Admin.gate(); if (!G) return;
    ED = Admin.canEdit(G.profile);
    $('app').classList.remove('hidden'); $('preview').classList.add('hidden');
    if (!ED) say(Admin.ROLE_NOTE.reviewer, 'warn');
    kit = Admin.editKit({ save, button: $('save'), editable: ED });
    $('items').addEventListener('input', () => kit.set(true));
    $('items').addEventListener('change', () => { kit.set(true); summary(); });
    $('addItem').onclick = () => {
      const n = $('noItems'); if (n) n.remove();
      $('items').insertAdjacentHTML('beforeend', itemCard({ type: 'identify' }, $('items').querySelectorAll('.qitem').length).replace(/data-i="\d+"/, 'data-i="new"'));
      const card = $('items').lastElementChild;
      card.querySelector('[data-act="rm"]').onclick = () => { card.remove(); kit.set(true); summary(); };
      wireCard(card);
      $('focusBtn').disabled = false; icons(); kit.set(true); summary();
    };
    focusMode();
    if (!ED) Admin.readOnly($('fields'));
    try {
      const [systems, slides] = await Promise.all([G.c.from('atlas_systems').select('id, title, sort').order('sort').then(ok),
        G.c.from('atlas_slides').select('id, system_id, title, visible, image_id, extra, quiz:atlas_quiz_items(type, region_key, visible), regions:atlas_regions(key, extra, shapes:atlas_shapes(sort, status))').order('id').then(ok)]);
      // what students get on each slide: shown written items + automatic ones (a drawn structure no shown Identify item covers)
      const counts = s => { const W = (s.quiz || []).filter(q => q.visible !== false), cov = new Set(W.filter(q => q.type === 'identify' && q.region_key).map(q => q.region_key));
        const drawn = g => (g.shapes || []).some(x => x.sort === 0 && x.status === 'accepted') || !!(g.extra && g.extra.box);   // a box in the slide's own shape, or kept in extra
        const ex = s.extra || {}, skip = new Set(Array.isArray(ex.auto_quiz_skip) ? ex.auto_quiz_skip : []);
        const A = s.image_id && ex.auto_quiz !== false ? (s.regions || []).filter(g => drawn(g) && !cov.has(g.key) && !skip.has(g.key)).length : 0;
        return `${plural(W.length + A, 'question')}: ${W.length} written + ${A} automatic`; };
      const only = new URLSearchParams(location.search).get('system');   // quizzes.html?system=<id>: that system's slides (from the nav)
      if (only) Admin.showsOn([['Quiz page', `quiz.html?system=${only}`]], `quiz.html?system=${only}`);
      $('slide').innerHTML = '<option value="">Pick a slide</option>' + systems.filter(y => !only || y.id === only || !systems.some(z => z.id === only)).map(y => {
        const L = slides.filter(s => s.system_id === y.id);
        return L.length ? `<optgroup label="${esc(y.title)}">${L.map(s => `<option value="${esc(s.id)}">${esc(s.title || s.id)} (${counts(s)}${s.visible ? '' : ', hidden'})</option>`).join('')}</optgroup>` : '';
      }).join('');
      $('slide').disabled = false;
      $('slide').onchange = () => open($('slide').value);
      const want = new URLSearchParams(location.search).get('slide');
      const item = +new URLSearchParams(location.search).get('item') || 0;   // #86: a task's link names one question (1 = first)
      if (want) { $('slide').value = want; await open(want); const s = slides.find(x => x.id === want); if (s) Admin.setSystem(s.system_id);
        if (item) { const el = $('items').querySelectorAll('.qitem')[item - 1];
          if (el) { el.classList.add('flash'); el.scrollIntoView({ block: 'center' }); } else say(`This slide has no question ${item} any more.`, 'warn'); } }
    } catch (e) { say('Could not load the slides: ' + e.message, 'err'); }
    icons();
  }
  return { start };
})();
