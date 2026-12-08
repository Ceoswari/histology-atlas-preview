// In-place editing of each step kind on the rendered student module (#132, admin/module-edit.html). module-edit.js calls
// decorate(st, i, root, ctx) after the student renderer draws a step; this file turns that step's own markup into editors:
// titles become editable lines, rich text becomes the TipTap editor (admin/rich-editor.js), a quick check gets editable
// choices, a picture a popover. Guided slide sections go to module-edit-terms.js. The rules the database applies on publish
// (atlas__module_step) show in the Publish checklist; nothing here blocks a draft save.
Admin.meKinds = (() => {
  const { esc, icons } = Admin;
  const KINDS = {
    reading: ['Reading', 'book-open-text', 'Rich text with headings, colors, boxes and pictures the text wraps around.'],
    guided: ['Guided slide', 'locate-fixed', 'A short text beside a zoomable slide. Hovering a linked term points at it on the slide.'],
    slide: ['Slide', 'microscope', 'A slide from the library, a structure to start on, and a note.'],
    image: ['Picture', 'image', 'One picture with a caption and a credit.'],
    check: ['Quick check', 'circle-help', 'One question, multiple choice or identify, with the why.'],
    review: ['Review', 'list-checks', 'Every linked term of the module, Highlight all, a hide-the-labels self-test and the quiz.'],
  };
  const LABEL = { intro: 'Start', quiz: 'Quiz', reading: 'Reading', guided: 'Guided', slide: 'Slide', image: 'Picture', check: 'Check', review: 'Review', missing: 'Slide' };
  const label = k => LABEL[k] || k;
  const EM = String.fromCharCode(8212);
  const noEm = v => String(v == null ? '' : v).split(EM).join(', ').split(' ,').join(',');   // the database refuses em dashes; a comma is what it suggests
  // the plain name of a step (outline, checklist); name() is the same, escaped
  function plain(st, byId){
    if (!st) return '';
    if (st.kind === 'intro') return 'What this covers';
    if (st.kind === 'quiz') return 'Quiz';
    const d = st.data || {}, s = st.slide && byId && byId[st.slide];
    if (st.kind === 'reading') return d.title || 'Reading';
    if (st.kind === 'image') return d.caption || 'Picture';
    if (st.kind === 'check') return d.prompt ? (d.prompt.length > 48 ? d.prompt.slice(0, 46) + '...' : d.prompt) : 'Quick check';
    if (st.kind === 'review') return d.title || 'Review';
    if (st.kind === 'guided') return d.title || (s ? s.title : 'Guided slide (no slide yet)');
    return s ? s.title : st.slide ? st.slide : 'Slide (not picked yet)';
  }
  const name = (st, byId) => esc(plain(st, byId));
  // a new step of a kind; a new guided section starts on the slide and view of the guided section before it
  function blank(kind, steps, after){
    if (kind === 'check') return { kind, data: { type: 'mcq', prompt: '', answer: '', choices: ['', ''] } };
    if (kind === 'review') return { kind, data: { title: 'Review', highlight: true, selftest: true, quiz: true } };
    if (kind === 'guided') { const prev = steps.slice(0, after).reverse().find(s => s.kind === 'guided' && s.slide);
      return { kind, slide: prev ? prev.slide : null, data: { title: null, html: null, view: prev && prev.data ? prev.data.view || null : null, terms: [] } }; }
    if (kind === 'slide') return { kind, slide: null };
    if (kind === 'image') return { kind, data: { url: '', caption: null, credit: null, alt: null } };
    return { kind, data: { title: null, html: null } };
  }
  // pictures in rich text (or a picture step) without a credit: these hold the publish
  function credits(st){
    const d = st.data || {}, R = window.AtlasRich;
    let n = 0;
    if (R && (st.kind === 'reading' || st.kind === 'guided' || st.kind === 'review')) n += R.missingCredits(d.html || '').length;
    if (R && st.kind === 'check') n += R.missingCredits(d.why_html || '').length;
    if (st.kind === 'image' && d.url && !d.credit) n++;
    if (st.kind === 'reading' && d.image && d.image.url && !d.image.credit) n++;
    return n;
  }

  // ---- small editing pieces ----
  // a title or a one-line field edited where it stands; Enter ends it; set(value) on every change
  function line(el, value, ph, set, ctx){
    if (!el) return;
    el.textContent = value || ''; el.dataset.ph = ph; el.classList.add('me-line');
    if (!ctx.ed) return;
    el.contentEditable = 'plaintext-only'; if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
    el.spellcheck = true; el.setAttribute('role', 'textbox'); el.setAttribute('aria-label', ph);
    el.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } };
    el.oninput = () => { const v = noEm(el.textContent.replace(/\s+/g, ' ').trim()); set(v || null); ctx.changed(); };
    el.onblur = () => { if (el.textContent.includes(EM)) el.textContent = noEm(el.textContent); };
  }
  // a rich text editor mounted in place of host's content; onChange(html or null); extra: more RichEditor.mount options
  function rich(host, html, tools, lbl, ph, onChange, ctx, extra){
    let api = null;
    host.innerHTML = '<p class="note">Loading the editor...</p>'; host.classList.add('me-rich');
    return RichEditor.mount(host, { ...(extra || {}), html: html || '', tools, label: lbl, placeholder: ph, readOnly: !ctx.ed, upload: ctx.upload, media: ctx.media,
      onChange: () => { const h = api && api.getHTML(); onChange(h && !(window.AtlasRich && AtlasRich.isEmpty(h)) ? h : null); ctx.changed(); } })
      .then(a => { api = a; host._rt = a; return a; })
      .catch(e => { host.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; });
  }
  const btn = (act, icon, text, cls = '') => `<button type="button" class="btn sm ${cls}" data-me="${act}"><i data-lucide="${icon}"></i>${text}</button>`;

  // ---- the slide picker: search by name, real thumbnails (Admin.thumb), hidden slides marked; resolves with an id or null ----
  function pickSlide(ctx, current){
    let dlg = document.getElementById('mePickSlide');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'mePickSlide'; dlg.className = 'me-slides'; dlg.setAttribute('aria-labelledby', 'mePickT');
      dlg.innerHTML = `<header><b id="mePickT">Pick a slide</b><button class="btn sm" type="button" data-act="cancel">Cancel</button></header>
        <input type="search" class="me-find" placeholder="Search slides by name" aria-label="Search slides"><ul class="me-slist" role="list"></ul>`;
      document.querySelector('main').append(dlg); }
    const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const ul = dlg.querySelector('ul'), find = dlg.querySelector('.me-find');
    ul.innerHTML = ctx.slides.map(s => `<li><button type="button" data-s="${esc(s.id)}"${s.id === current ? ' aria-current="true"' : ''}>${Admin.thumb(s)}
      <span><b>${esc(s.title || s.id)}</b>${s.visible === false ? '<em class="me-hid">Hidden from students</em>' : ''}<small>${esc(s.id)}</small></span></button></li>`).join('')
      || '<li class="empty">No slides in this block yet.</li>';
    find.value = ''; find.oninput = () => { const q = norm(find.value).trim(); ul.querySelectorAll('li').forEach(li => { li.hidden = !!q && !norm(li.textContent).includes(q); }); };
    icons(); dlg.showModal(); find.focus();
    return new Promise(res => {
      ul.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { dlg.close(); res(b.dataset.s); });
      dlg.querySelector('[data-act="cancel"]').onclick = () => { dlg.close(); res(null); };
      dlg.oncancel = () => res(null);
    });
  }

  // ---- a floating panel beside an element, outside the student view (so a redraw does not close it) ----
  function popover(anchor, html, ctx){
    close(); const stage = document.getElementById('stage'), p = document.createElement('div');
    p.className = 'me-pop'; p.setAttribute('role', 'dialog'); p.innerHTML = html; stage.append(p);
    const a = anchor.getBoundingClientRect(), s = stage.getBoundingClientRect();
    p.style.top = Math.max(0, a.bottom - s.top + 8) + 'px'; p.style.left = Math.max(0, Math.min(a.left - s.left, s.width - p.offsetWidth - 8)) + 'px';
    p.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    setTimeout(() => document.addEventListener('mousedown', outside), 0);
    if (!ctx.ed) Admin.readOnly(p);
    icons(); return p;
  }
  function outside(e){ const p = document.querySelector('.me-pop'); if (p && !p.contains(e.target) && !e.target.closest('dialog, .me-keep')) close(); }
  function close(){ document.querySelectorAll('.me-pop').forEach(p => p.remove()); document.removeEventListener('mousedown', outside); }
  // a picture's fields (picture steps and a reading's picture); im is edited in place, redraw() shows the change
  const PLACES = [['', 'Default'], ['center', 'Centered'], ['left', 'Wrap left (text beside it)'], ['right', 'Wrap right (text beside it)'], ['full', 'Full width']];
  const WIDTHS = [['', 'Default'], ['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['25', '25%'], ['40', '40%'], ['60', '60%'], ['80', '80%'], ['100', '100%']];
  function pictureFields(anchor, im, ctx, redraw, remove){
    const sel = (k, opts) => `<select data-k="${k}">${opts.map(([v, l]) => `<option value="${v}"${String(im[k] || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
    const inp = (k, ph = '') => `<input type="text" data-k="${k}" value="${esc(im[k] || '')}" placeholder="${esc(ph)}">`;
    const p = popover(anchor, `<header><b>Picture</b><button type="button" class="btn sm" data-x="close">Done</button></header>
      <label class="f"><span>Address <small>(https://... or images/...)</small></span>${inp('url', 'https://')}</label>
      <p class="row">${btn('upload', 'upload', 'Upload')}${btn('media', 'images', 'Pictures in this module')}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden></p>
      <label class="f"><span>Caption</span>${inp('caption')}</label>
      <label class="f"><span>Credit <small>(who made it, and the license; needed before publishing)</small></span>${inp('credit')}</label>
      <div class="two"><label class="f"><span>Placement</span>${sel('place', PLACES)}</label><label class="f"><span>Width</span>${sel('width', WIDTHS)}</label></div>
      <label class="f"><span>Alt text <small>(what it shows, for screen readers)</small></span>${inp('alt')}</label>
      ${remove ? btn('remove', 'trash-2', 'Remove the picture', 'danger') : ''}<p class="msg" data-x="msg"></p>`, ctx);
    let t = 0; const later = () => { clearTimeout(t); t = setTimeout(redraw, 350); };
    const set = (k, v) => { if (v) im[k] = noEm(v); else if (k === 'url') im[k] = ''; else delete im[k]; ctx.changed(); later(); };
    p.querySelectorAll('[data-k]').forEach(el => { el.oninput = el.onchange = () => set(el.dataset.k, el.value.trim()); });
    p.querySelector('[data-x="close"]').onclick = () => { close(); redraw(); };
    const fi = p.querySelector('input[type="file"]'), msg = p.querySelector('[data-x="msg"]');
    p.querySelector('[data-me="upload"]').onclick = () => fi.click();
    fi.onchange = async () => { const f = fi.files[0]; fi.value = ''; if (!f) return; msg.className = 'msg'; msg.textContent = `Uploading ${f.name}...`;
      try { const url = await ctx.upload(f); p.querySelector('[data-k="url"]').value = url; set('url', url); msg.className = 'msg ok'; msg.textContent = 'Uploaded. Add the credit.'; }
      catch (e) { msg.className = 'msg err'; msg.textContent = 'Could not upload: ' + e.message; } };
    p.querySelector('[data-me="media"]').onclick = () => { ctx.pictureTarget = url => { ctx.pictureTarget = null; p.querySelector('[data-k="url"]').value = url; set('url', url); }; ctx.media(); };
    if (remove) p.querySelector('[data-me="remove"]').onclick = () => { close(); remove(); };
    return p;
  }

  // ---- each kind, on the student markup ----
  function decorate(st, i, root, ctx){
    close();
    root.classList.toggle('me-ro', !ctx.ed);
    const k = st.kind;
    if (k === 'intro') return intro(root, ctx);
    if (k === 'quiz') return quiz(root, ctx);
    const step = ctx.step(i); if (!step) return;
    if (k === 'reading') return reading(root, step, ctx);
    if (k === 'image') return image(root, step, ctx);
    if (k === 'check') return check(root, step, ctx);
    if (k === 'slide') return slide(root, step, ctx);
    if (k === 'review') return review(root, step, ctx);
    if (k === 'guided') return Admin.meTerms.decorate(root, step, i, ctx);
    if (k === 'missing') return missing(root, step, ctx);
  }
  function intro(root, ctx){
    const d = ctx.doc, box = root.querySelector('.box'); if (!box) return;
    line(box.querySelector('h2'), d.title, 'Module title', v => { d.title = v || ''; }, ctx);
    const host = box.querySelector('.mr-intro'); if (!host) return;
    rich(host, d.intro_html || (d.intro ? Atlas.paragraphs(d.intro) : ''), 'full', 'Module intro', 'What this module covers and what to look for. Left empty, students see the standard intro.',
      h => { d.intro_html = h; if (h) d.intro = null; }, ctx);
  }
  function quiz(root, ctx){
    const box = root.querySelector('.box'); if (!box) return;
    const ids = [...new Set(ctx.doc.steps.filter(s => (s.kind === 'slide' || s.kind === 'guided') && s.slide).map(s => s.slide))];
    box.insertAdjacentHTML('beforeend', `<div class="me-panel"><p><b>The quiz is built from the quiz items of this module's slides.</b> Edit them per slide:</p>
      <p class="row">${ids.map(s => `<a class="btn sm" href="quizzes.html?slide=${encodeURIComponent(s)}" target="_blank" rel="noopener"><i data-lucide="list-checks"></i>${esc((ctx.slides.find(x => x.id === s) || {}).title || s)}</a>`).join('')
        || '<span class="note">No slides in this module yet.</span>'}</p></div>`);
  }
  function reading(root, step, ctx){
    const d = step.data || (step.data = {}), art = root.querySelector('article.reading'); if (!art) return;
    const h2 = art.querySelector('h2');
    line(h2, d.title, 'Reading title (optional)', v => { d.title = v; }, ctx);
    [...art.children].forEach(c => { if (c !== h2 && !c.classList.contains('kindtag')) c.remove(); });
    const host = document.createElement('div'); art.append(host);
    rich(host, d.html || (String(d.text || '').trim() ? AtlasRich.fromText(d.text) : ''), 'full', 'Reading text',
      'Write the reading. Paste or drop pictures straight into the text. Left empty, students see "To be written by faculty".',
      h => { d.html = h; if (h) delete d.text; else d.text = ''; }, ctx);
    const im = d.image && d.image.url ? d.image : null;
    art.insertAdjacentHTML('beforeend', `<div class="me-panel">${im ? `<span class="note">Picture beside the text: ${esc(im.caption || im.url)}</span>` : ''}
      ${ctx.ed ? btn('pic', 'image', im ? 'Edit the picture' : 'Add a picture beside the text') : ''}</div>`);
    const b = art.querySelector('[data-me="pic"]');
    if (b) b.onclick = () => { if (!d.image) d.image = { url: '' };
      pictureFields(b, d.image, ctx, () => ctx.restructure(), () => { delete d.image; ctx.changed(); ctx.restructure(); }); };
  }
  function image(root, step, ctx){
    const d = step.data || (step.data = { url: '' }), box = root.querySelector('.box'); if (!box) return;
    box.insertAdjacentHTML('beforeend', `<div class="me-panel">${!d.url ? '<span class="note">No picture yet.</span>' : !d.credit ? '<span class="me-dot bad"></span><span class="note">Needs a credit before publishing.</span>' : ''}
      ${ctx.ed ? btn('pic', 'image', d.url ? 'Edit the picture' : 'Add the picture', d.url ? '' : 'primary') : ''}</div>`);
    const open = a => pictureFields(a, d, ctx, () => ctx.restructure());
    const b = box.querySelector('[data-me="pic"]'); if (b) b.onclick = () => open(b);
    const fig = box.querySelector('figure'); if (fig && ctx.ed) { fig.classList.add('me-click'); fig.title = 'Click to edit the picture'; fig.onclick = () => open(fig); }
  }
  function slide(root, step, ctx){
    const h2 = root.querySelector('.stepbody h2'); if (!h2) return;
    const col = h2.parentElement, s = ctx.byId[step.slide];
    // the renderer's "Start with" and note sit right under the title; the panel below edits them instead
    let n = h2.nextElementSibling;
    while (n && ((n.tagName === 'P' && /^Start with:/.test(n.textContent)) || n.classList.contains('why'))) { const x = n.nextElementSibling; n.remove(); n = x; }
    const regs = s ? (s.regions || []) : [];
    h2.insertAdjacentHTML('afterend', `<div class="me-panel me-form">${ctx.ed ? btn('slide', 'microscope', 'Change slide') : ''}
      <label class="f"><span>Start with <small>(optional)</small></span><select data-k="region"><option value="">(no structure)</option>${regs.map(r => `<option value="${esc(r.id)}"${r.id === step.region ? ' selected' : ''}>${esc(r.label || r.id)}</option>`).join('')}</select></label>
      <label class="f"><span>Note for this step <small>(optional)</small></span><textarea data-k="note" rows="2">${esc(step.note || '')}</textarea></label></div>`);
    const pnl = h2.nextElementSibling;
    pnl.querySelector('[data-k="region"]').onchange = e => { step.region = e.target.value || null; ctx.changed(); };
    pnl.querySelector('[data-k="note"]').oninput = e => { step.note = noEm(e.target.value).trim() || null; ctx.changed(); };
    const b = pnl.querySelector('[data-me="slide"]');
    if (b) b.onclick = async () => { const id = await pickSlide(ctx, step.slide); if (id && id !== step.slide) { step.slide = id; step.region = null; ctx.restructure(); } };
    if (!ctx.ed) Admin.readOnly(pnl);
  }
  function missing(root, step, ctx){
    const box = root.querySelector('.box'); if (!box) return;
    box.insertAdjacentHTML('beforeend', ctx.ed ? `<div class="me-panel">${btn('slide', 'microscope', 'Pick a slide', 'primary')}</div>` : '');
    const b = box.querySelector('[data-me="slide"]');
    if (b) b.onclick = async () => { const id = await pickSlide(ctx, step.slide); if (id) { step.slide = id; ctx.restructure(); } };
  }
  function review(root, step, ctx){
    const d = step.data || (step.data = {}), col = root.querySelector('.gs-col'); if (!col) return;
    line(col.querySelector('h2'), d.title, 'Review title', v => { d.title = v; }, ctx);
    const host = col.querySelector('.mr-rintro');
    if (host) rich(host, d.html || '', 'compact', 'Review intro', 'A short intro before the review (optional).', h => { d.html = h; }, ctx);
    const sw = (k, l) => `<label class="chk"><input type="checkbox" data-k="${k}"${d[k] === false ? '' : ' checked'}> ${l}</label>`;
    col.querySelector('h2').insertAdjacentHTML('afterend', `<fieldset class="me-panel me-switches"><legend>Tools students get</legend>
      ${sw('highlight', 'Highlight all')}${sw('selftest', 'Hide labels self-test')}${sw('quiz', 'Link to the quiz')}</fieldset>`);
    col.querySelectorAll('.me-switches input').forEach(c => c.onchange = () => { d[c.dataset.k] = c.checked; ctx.changed(); ctx.restructure(); });
    if (!ctx.ed) Admin.readOnly(col.querySelector('.me-switches'));
  }
  // a quick check: the student card with editable question and choices; click a circle to mark the right answer
  function check(root, step, ctx){
    const d = step.data || (step.data = { type: 'mcq', prompt: '', answer: '', choices: [] }), card = root.querySelector('.check'); if (!card) return;
    if (!Array.isArray(d.choices)) d.choices = [];
    const typed = d.type === 'identify' && !d.choices.length;
    card.innerHTML = `<div class="me-seg" role="group" aria-label="Kind of check">
        <button type="button" data-type="mcq" aria-pressed="${d.type !== 'identify'}">Multiple choice</button><button type="button" data-type="identify" aria-pressed="${d.type === 'identify'}">Identify</button></div>
      <p class="qprompt"></p>
      <ul class="me-choices">${d.choices.map((c, n) => `<li class="${c && c === d.answer ? 'right' : ''}" data-n="${n}">
        <button type="button" class="me-radio" aria-label="Mark as the right answer" aria-pressed="${!!c && c === d.answer}"></button><span class="me-choice"></span>
        ${c && c === d.answer ? '<small class="me-ok">Right answer</small>' : ''}<button type="button" class="me-x" aria-label="Remove this choice">&times;</button></li>`).join('')}</ul>
      ${ctx.ed ? '<button type="button" class="btn sm quiet" data-me="addc"><i data-lucide="plus"></i>Add choice</button>' : ''}
      ${d.type === 'identify' ? `<label class="f me-ans"><span>Answer${typed ? ' <small>(students type it; no choices needed)</small>' : ' <small>(or mark one of the choices)</small>'}</span><input type="text" data-k="answer" value="${esc(d.answer || '')}"></label>` : ''}
      <p class="note">${d.type === 'identify' ? 'Identify: students name it. With choices they pick one; with none they type it.' : 'Students get the choices shuffled.'}</p>
      <div class="me-why"><span class="kindtag">Why (shown after they answer)</span><div class="me-whyhost"></div></div>`;
    line(card.querySelector('.qprompt'), d.prompt, 'The question', v => { d.prompt = v || ''; }, ctx);
    card.querySelectorAll('.me-choices li').forEach(li => { const n = +li.dataset.n, sp = li.querySelector('.me-choice');
      line(sp, d.choices[n], `Choice ${n + 1}`, v => { const was = d.choices[n]; d.choices[n] = v || ''; if (was && was === d.answer) d.answer = d.choices[n]; }, ctx);
      li.querySelector('.me-radio').onclick = () => { if (!ctx.ed || !d.choices[n]) return; d.answer = d.choices[n]; ctx.changed(); check(root, step, ctx); icons(); };
      li.querySelector('.me-x').onclick = () => { if (!ctx.ed) return; if (d.choices[n] === d.answer) d.answer = ''; d.choices.splice(n, 1); ctx.changed(); check(root, step, ctx); icons(); }; });
    card.querySelectorAll('[data-type]').forEach(b => b.onclick = () => { if (!ctx.ed || d.type === b.dataset.type) return; d.type = b.dataset.type;
      if (d.type === 'mcq' && d.choices.length < 2) while (d.choices.length < 2) d.choices.push(''); ctx.changed(); check(root, step, ctx); icons(); });
    const add = card.querySelector('[data-me="addc"]');
    if (add) add.onclick = () => { d.choices.push(''); ctx.changed(); check(root, step, ctx); icons(); const l = card.querySelectorAll('.me-choice'); if (l.length) l[l.length - 1].focus(); };
    const ans = card.querySelector('[data-k="answer"]'); if (ans) ans.oninput = () => { d.answer = noEm(ans.value).trim(); ctx.changed(); };
    rich(card.querySelector('.me-whyhost'), d.why_html || (d.why ? Atlas.paragraphs(d.why) : ''), 'compact', 'Why', 'Why this is the answer',
      h => { if (h) { d.why_html = h; d.why = AtlasRich.toParagraphs(h) || null; } else { delete d.why_html; d.why = null; } }, ctx);
    if (!ctx.ed) { Admin.readOnly(card); card.querySelectorAll('.me-x, .me-radio').forEach(b => { b.disabled = true; }); }
  }
  return { KINDS, label, name, plain, blank, credits, decorate, pickSlide, popover, close, line, rich, noEm };
})();
