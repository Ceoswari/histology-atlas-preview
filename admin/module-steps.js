// Module step kinds for the module builder (admin/modules.html, #82, #105): the "Add step" chooser, one editor per kind, reading a
// step back from its row, and the same checks as atlas_save_module (supabase/migrations/20261209120000_atlas_module_kinds.sql and
// 20261210120000_atlas_rich_media.sql) so most mistakes show on the step before anything is sent. Kinds: reading, slide, image,
// check. Readings and check explanations use the rich editor (rich-editor.js); see docs/backend.md, "Rich module text".
// #116: guided slide sections (text with linked terms beside a slide; editor in guided-editor.js) and the review section.
Admin.steps = (() => {
  const { esc } = Admin;
  const KINDS = {
    reading: ['Reading', 'book-open-text', 'Rich text with headings, colors, boxes and pictures the text wraps around.'],
    slide: ['Slide', 'microscope', 'A slide from the library, a structure to start on, and a note.'],
    image: ['Picture', 'image', 'One picture with a caption and a credit.'],
    check: ['Quick check', 'circle-help', 'One question, multiple choice or identify, with the why.'],
    guided: ['Guided slide', 'locate-fixed', 'A short text beside a zoomable slide. Hovering a linked term points at it on the slide.'],
    review: ['Review', 'list-checks', 'Every linked term of the module, Highlight all, a hide-the-labels self-test and the quiz.'],
  };
  const EM = String.fromCharCode(8212), EM_ENT = /&(mdash|#8212|#x2014);/i;
  const GRIP = '<span class="handle" title="Drag to reorder"><i data-lucide="grip-vertical"></i></span>';
  const f = (label, html, cls = '') => `<label class="f${cls ? ' ' + cls : ''}"><span>${label}</span>${html}</label>`;
  const inp = (k, v, ph = '') => `<input type="text" data-k="${k}" value="${esc(v || '')}"${ph ? ` placeholder="${esc(ph)}"` : ''}>`;
  const sel = (k, v, opts, label) => `<select data-k="${k}" aria-label="${label}">${opts.map(([x, l]) => `<option value="${x}"${String(v || '') === x ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  const PLACES = [['', 'Default'], ['center', 'Centered'], ['left', 'Wrap left (text beside it)'], ['right', 'Wrap right (text beside it)'], ['full', 'Full width']];
  const WIDTHS = [['', 'Default'], ['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['25', '25%'], ['40', '40%'], ['60', '60%'], ['80', '80%'], ['100', '100%']];
  // the fields every picture has (reading pictures and picture steps); p = key prefix
  const imageFields = (im, p) => `<div class="imgrow">
      ${f('Image address <small>(https://... or images/...)</small>', inp(p + 'url', im.url, 'https://'), 'grow')}
      <button type="button" class="btn sm" data-act="upload" data-edit title="Upload a picture (stored for this module)"><i data-lucide="upload"></i>Upload</button>
      <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden data-upload="${p}url"></div>
    <div class="two">${f('Caption', inp(p + 'caption', im.caption))}${f('Credit <small>(who made it, and the license)</small>', inp(p + 'credit', im.credit))}</div>
    <div class="two">${f('Placement', sel(p + 'place', im.place, PLACES, 'Placement'))}${f('Width', sel(p + 'width', im.width, WIDTHS, 'Width'))}</div>
    ${f('Alt text <small>(what the picture shows, for screen readers)</small>', inp(p + 'alt', im.alt))}`;
  // a rich editor's mount point; the editor itself starts in wire(). data-html keeps the starting HTML until it has loaded
  const richBox = (key, html, tools, label) => `<div class="rtmount" data-rich="${key}" data-tools="${tools}" data-label="${esc(label)}" data-html="${esc(html || '')}"><p class="note">Loading the editor...</p></div>`;

  function body(st, ctx){
    const d = st.data || {};
    if (st.kind === 'slide') return `<div class="two">${f('Slide', `<select data-k="slide" aria-label="Slide">${ctx.slideOpts(st.slide)}</select>`)}
        ${f('Start on <small>(optional)</small>', `<select data-k="region" aria-label="Structure">${ctx.regionOpts(st.slide, st.region)}</select>`)}</div>
      <textarea data-k="note" rows="2" placeholder="Note for this step (optional)" aria-label="Note">${esc(st.note || '')}</textarea>`;
    if (st.kind === 'reading') {
      const legacy = !d.html && String(d.text || '').trim(), html = d.html || (legacy ? AtlasRich.fromText(d.text) : '');
      return `${f('Heading', inp('title', d.title))}
      <div class="f"><span class="lbl">Text <small>Left empty, students see "To be written by faculty".</small></span>${richBox('html', html, 'full', 'Reading text')}
        ${legacy ? '<p class="note">This reading was plain text. It opens here as rich text and is stored that way when you save.</p>' : ''}</div>
      <details class="imgopt"${(d.image && d.image.url) ? ' open' : ''}><summary>Picture beside or under the text <small>(optional; you can also put pictures inside the text)</small></summary>${imageFields(d.image || {}, 'img.')}</details>`;
    }
    if (st.kind === 'image') return `${imageFields(d, '')}<div class="thumbprev"></div>`;
    if (st.kind === 'guided') return Admin.guided.body(st, ctx, { f, inp, richBox });
    if (st.kind === 'review') return `${f('Heading', inp('title', d.title, 'Review'))}
      <div class="f"><span class="lbl">Intro <small>(optional)</small></span>${richBox('html', d.html || '', 'compact', 'Review intro')}</div>
      <fieldset class="ge-tools"><legend>Tools students get</legend>${[['highlight', 'Highlight all: every term on the slide at once, with its name'],
        ['selftest', 'Hide labels self-test: click a numbered shape, name it, reveal'], ['quiz', 'Link to the quiz']]
        .map(([k, l]) => `<label class="chk"><input type="checkbox" data-k="${k}"${d[k] === false ? '' : ' checked'}> ${l}</label>`).join('')}</fieldset>`;
    if (st.kind === 'check') return `<div class="two">${f('Type', `<select data-k="type"><option value="mcq"${d.type !== 'identify' ? ' selected' : ''}>Multiple choice</option>
        <option value="identify"${d.type === 'identify' ? ' selected' : ''}>Identify</option></select>`)}${f('Answer', inp('answer', d.answer))}</div>
      ${f('Question', `<textarea data-k="prompt" rows="2">${esc(d.prompt || '')}</textarea>`)}
      ${f('Choices <small>(one per line; the answer must be one of them. Identify may have none: students type the answer)</small>', `<textarea data-k="choices" rows="4">${esc((d.choices || []).join('\n'))}</textarea>`)}
      <div class="f"><span class="lbl">Why <small>(shown after they answer)</small></span>${richBox('why_html', d.why_html || (d.why ? Atlas.paragraphs(d.why) : ''), 'compact', 'Why')}</div>`;
    return '';
  }
  function row(st, ctx){
    const k = KINDS[st.kind] ? st.kind : 'slide', K = KINDS[k];
    return `<li data-kind="${k}">${GRIP.replace('class="handle"', `class="handle"${ctx.ed ? '' : ' hidden'}`)}
      <span class="kchip" data-kind="${k}"><i data-lucide="${K[1]}"></i>${K[0]}</span>
      <div class="stepacts"><select class="moveto" data-act="move" data-edit aria-label="Move this step to another position"></select>
        <button class="btn sm icon assign" data-act="assignStep" data-edit type="button" title="Assign a task about this step"><i data-lucide="clipboard-plus"></i><span class="sr">Assign a task about this step</span></button>
        <button class="btn sm icon danger" data-act="rmStep" data-edit title="Remove this step"><i data-lucide="x"></i><span class="sr">Remove this step</span></button></div>
      <div class="sbody">${body({ ...st, kind: k }, ctx)}<p class="msg err stepmsg" hidden></p><p class="msg warn stepwarn" hidden></p></div>
      <button class="ins" type="button" data-act="ins" data-edit title="Add a step here"><i data-lucide="plus"></i><span class="sr">Add a step after this one</span></button></li>`;
  }
  // a rich editor's HTML (its starting HTML while it is still loading, or if it could not load)
  const richOf = (li, k) => { const el = li.querySelector(`[data-rich="${k}"]`); if (!el) return ''; return el._rt ? el._rt.getHTML() : el.dataset.html || ''; };
  // a row back to the document atlas_save_module takes
  function read(li){
    const v = k => { const el = li.querySelector(`[data-k="${k}"]`); return el ? el.value.trim() : ''; };
    const kind = li.dataset.kind;
    if (kind === 'slide') return { kind, slide: v('slide'), region: v('region') || null, note: v('note') || null };
    const img = p => { const o = { url: v(p + 'url'), caption: v(p + 'caption') || null, credit: v(p + 'credit') || null, alt: v(p + 'alt') || null };
      if (v(p + 'place')) o.place = v(p + 'place'); if (v(p + 'width')) o.width = v(p + 'width'); return o; };
    if (kind === 'reading') { const im = img('img.'), html = richOf(li, 'html');
      return { kind, data: { title: v('title') || null, ...(AtlasRich.isEmpty(html) ? { text: '' } : { html }), ...(im.url ? { image: im } : {}) } }; }
    if (kind === 'image') return { kind, data: img('') };
    if (kind === 'guided') return Admin.guided.read(li, v, richOf(li, 'html'));
    if (kind === 'review') { const html = richOf(li, 'html'), c = k => { const el = li.querySelector(`[data-k="${k}"]`); return !el || el.checked; };
      return { kind, data: { title: v('title') || null, html: AtlasRich.isEmpty(html) ? null : html, highlight: c('highlight'), selftest: c('selftest'), quiz: c('quiz') } }; }
    const why = richOf(li, 'why_html'), hasWhy = !AtlasRich.isEmpty(why);
    return { kind, data: { type: v('type') || 'mcq', prompt: v('prompt'), answer: v('answer'), why: hasWhy ? AtlasRich.toParagraphs(why) || null : null,
      ...(hasWhy ? { why_html: why } : {}), choices: [...new Set(v('choices').split('\n').map(x => x.trim()).filter(Boolean))] } };
  }
  // the database's rules, as messages for one step (null when fine)
  function problem(st, ctx){
    const has = x => JSON.stringify(x == null ? '' : x).includes(EM);
    if (has(st) || EM_ENT.test(JSON.stringify(st))) return 'No em dashes: use a comma, colon, period or parentheses.';
    const big = h => h && h.length > AtlasRich.MAX ? 'This text is too long to save (at most 100000 characters of HTML). Split it into two readings.' : null;
    const imgOk = im => !im.url ? 'Add the image address.' : !/^(https:\/\/|images\/)[^\s<>"]+$/.test(im.url) ? 'The image address must start with https:// or images/.'
      : !im.credit ? 'An image needs a credit (who made it and its license).' : null;
    if (st.kind === 'slide') return st.slide ? null : 'Pick a slide, or remove the step.';
    if (st.kind === 'reading') return big(st.data.html) || (st.data.image ? imgOk(st.data.image) : null);
    if (st.kind === 'image') return imgOk(st.data);
    if (st.kind === 'guided') return Admin.guided.problem(st, ctx) || big(st.data.html);
    if (st.kind === 'review') return big(st.data.html);
    const d = st.data;
    if (!d.prompt) return 'Write the question.';
    if (!d.answer) return 'Give the answer.';
    if (d.type === 'mcq' && d.choices.length < 2) return 'A multiple choice check needs at least two choices.';
    if (d.choices.length === 1) return 'Give at least two choices, or none for a typed answer.';
    if (d.choices.length && !d.choices.includes(d.answer)) return 'The answer must be one of the choices.';
    return big(d.why_html);
  }
  // what does not stop a save but must be fixed before students see it: pictures in the text without a credit
  function warning(st){
    const n = st.kind === 'reading' || st.kind === 'guided' || st.kind === 'review' ? AtlasRich.missingCredits(st.data.html).length : st.kind === 'check' ? AtlasRich.missingCredits(st.data.why_html).length : 0;
    return n ? `${n === 1 ? 'A picture' : n + ' pictures'} in the text ${n === 1 ? 'needs' : 'need'} a credit before this module is shown to students. Click the picture to add it.` : null;
  }
  // live bits inside a row: the rich editors, the upload buttons, the picture preview
  function wire(li, changed, ctx = {}){
    li.querySelectorAll('[data-rich]').forEach(el => { if (el._rt || el._mounting) return; el._mounting = true;
      const g = li.dataset.kind === 'guided' && el.dataset.rich === 'html';
      RichEditor.mount(el, { html: el.dataset.html, tools: el.dataset.tools, label: el.dataset.label, readOnly: !ctx.ed,
        ...(g ? Admin.guided.editorHooks(li) : {}),
        placeholder: g ? 'One or two short paragraphs. Select words, then Link to structure.' : li.dataset.kind === 'review' ? 'A short intro before the review (optional).' : el.dataset.rich === 'html' ? 'Write the reading. Paste or drop pictures straight into the text.' : 'Why this is the answer',
        onChange: () => { changed(); if (li._gRefresh) li._gRefresh(); if (ctx.onRich) ctx.onRich(li); }, upload: ctx.upload, media: ctx.media })
        .then(api => { el._rt = api; if (ctx.onRich) ctx.onRich(li); })
        .catch(e => { el.innerHTML = `<p class="msg err">${esc(e.message)}</p>`; }); });
    li.querySelectorAll('[data-act="upload"]').forEach(b => { const fi = b.parentElement.querySelector('input[type="file"]'), u = li.querySelector(`[data-k="${fi.dataset.upload}"]`);
      b.onclick = () => fi.click();
      fi.onchange = async () => { const file = fi.files[0]; fi.value = ''; if (!file) return; const m = li.querySelector('.stepmsg');
        b.disabled = true; m.hidden = false; m.className = 'msg stepmsg'; m.textContent = `Uploading ${file.name}...`;
        try { u.value = await ctx.upload(file); u.dispatchEvent(new Event('input', { bubbles: true })); u.dispatchEvent(new Event('change', { bubbles: true }));
          m.className = 'msg ok stepmsg'; m.textContent = 'Uploaded. Add the credit.'; }
        catch (e) { m.className = 'msg err stepmsg'; m.textContent = 'Could not upload: ' + e.message; }
        finally { b.disabled = false; } }; });
    const tp = li.querySelector('.thumbprev'), u = li.querySelector('[data-k="url"]');
    const pic = () => { if (!tp) return; const x = u.value.trim();
      tp.innerHTML = /^(https:\/\/|images\/)\S+$/.test(x) ? `<img src="${esc(/^https/.test(x) ? x : '../' + x)}" alt="">` : ''; };
    if (tp && u) { u.addEventListener('change', pic); pic(); }
    if (li.dataset.kind === 'guided') Admin.guided.wire(li, changed, ctx);
  }
  // the Moodle-style chooser: a dialog of six tiles; pick(kind) is called with the chosen kind
  function chooser(dlg, pick){
    dlg.querySelector('.tiles').innerHTML = Object.entries(KINDS).map(([k, K]) => `<button type="button" class="tile" data-kind="${k}">
      <span class="tico" aria-hidden="true"><i data-lucide="${K[1]}"></i></span><b>${K[0]}</b><span>${K[2]}</span></button>`).join('');
    dlg.querySelectorAll('.tile').forEach(b => b.onclick = () => { dlg.close(); pick(b.dataset.kind); });
    dlg.querySelector('[data-act="cancel"]').onclick = () => dlg.close();
  }
  return { KINDS, row, read, problem, warning, wire, chooser };
})();
