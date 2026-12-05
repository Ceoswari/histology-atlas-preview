// Module step kinds for the module builder (admin/modules.html, #82): the "Add step" chooser, one editor per kind, reading a
// step back from its row, and the same checks as atlas_save_module (supabase/migrations/20261209120000_atlas_module_kinds.sql)
// so most mistakes show on the step before anything is sent. Kinds: reading, slide, image, check. See docs/backend.md.
Admin.steps = (() => {
  const { esc } = Admin;
  const KINDS = {
    reading: ['Reading', 'book-open-text', 'Paragraphs with bold and italic, and a picture if it helps.'],
    slide: ['Slide', 'microscope', 'A slide from the library, a structure to start on, and a note.'],
    image: ['Picture', 'image', 'One picture with a caption and a credit.'],
    check: ['Quick check', 'circle-help', 'One question, multiple choice or identify, with the why.'],
  };
  const EM = String.fromCharCode(8212);
  const GRIP = '<span class="handle" title="Drag to reorder"><i data-lucide="grip-vertical"></i></span>';
  const f = (label, html, cls = '') => `<label class="f${cls ? ' ' + cls : ''}"><span>${label}</span>${html}</label>`;
  const inp = (k, v, ph = '') => `<input type="text" data-k="${k}" value="${esc(v || '')}"${ph ? ` placeholder="${esc(ph)}"` : ''}>`;
  // the four fields every picture has (reading pictures and picture steps); p = key prefix
  const imageFields = (im, p) => `<div class="imgrow">
      ${f('Image address <small>(https://... or images/...)</small>', inp(p + 'url', im.url, 'https://'), 'grow')}
      <button type="button" class="btn sm" disabled title="Uploading comes with the image library (phase 4). Paste an address for now."><i data-lucide="upload"></i>Upload</button></div>
    <div class="two">${f('Caption', inp(p + 'caption', im.caption))}${f('Credit <small>(who made it, and the license)</small>', inp(p + 'credit', im.credit))}</div>
    ${f('Alt text <small>(what the picture shows, for screen readers)</small>', inp(p + 'alt', im.alt))}`;

  function body(st, ctx){
    const d = st.data || {};
    if (st.kind === 'slide') return `<div class="two">${f('Slide', `<select data-k="slide" aria-label="Slide">${ctx.slideOpts(st.slide)}</select>`)}
        ${f('Start on <small>(optional)</small>', `<select data-k="region" aria-label="Structure">${ctx.regionOpts(st.slide, st.region)}</select>`)}</div>
      <textarea data-k="note" rows="2" placeholder="Note for this step (optional)" aria-label="Note">${esc(st.note || '')}</textarea>`;
    if (st.kind === 'reading') return `${f('Heading', inp('title', d.title))}
      <div class="rich"><div class="rtools" role="toolbar" aria-label="Text style"><button type="button" class="btn sm" data-wrap="**" title="Bold (Cmd+B)"><b>B</b></button>
        <button type="button" class="btn sm" data-wrap="*" title="Italic (Cmd+I)"><i>I</i></button><span class="note">A blank line starts a new paragraph. Left empty, students see "To be written by faculty".</span></div>
        <div class="two"><textarea data-k="text" rows="6" aria-label="Reading text">${esc(d.text || '')}</textarea><div class="preview rprev" aria-label="What students read"></div></div></div>
      <details class="imgopt"${(d.image && d.image.url) ? ' open' : ''}><summary>Picture <small>(optional)</small></summary>${imageFields(d.image || {}, 'img.')}</details>`;
    if (st.kind === 'image') return `${imageFields(d, '')}<div class="thumbprev"></div>`;
    if (st.kind === 'check') return `<div class="two">${f('Type', `<select data-k="type"><option value="mcq"${d.type !== 'identify' ? ' selected' : ''}>Multiple choice</option>
        <option value="identify"${d.type === 'identify' ? ' selected' : ''}>Identify</option></select>`)}${f('Answer', inp('answer', d.answer))}</div>
      ${f('Question', `<textarea data-k="prompt" rows="2">${esc(d.prompt || '')}</textarea>`)}
      ${f('Choices <small>(one per line; the answer must be one of them. Identify may have none: students type the answer)</small>', `<textarea data-k="choices" rows="4">${esc((d.choices || []).join('\n'))}</textarea>`)}
      ${f('Why <small>(shown after they answer)</small>', `<textarea data-k="why" rows="2">${esc(d.why || '')}</textarea>`)}`;
    return '';
  }
  function row(st, ctx){
    const k = KINDS[st.kind] ? st.kind : 'slide', K = KINDS[k];
    return `<li data-kind="${k}">${GRIP.replace('class="handle"', `class="handle"${ctx.ed ? '' : ' hidden'}`)}
      <span class="kchip" data-kind="${k}"><i data-lucide="${K[1]}"></i>${K[0]}</span>
      <div class="stepacts"><select class="moveto" data-act="move" data-edit aria-label="Move this step to another position"></select>
        <button class="btn sm icon danger" data-act="rmStep" data-edit title="Remove this step"><i data-lucide="x"></i><span class="sr">Remove this step</span></button></div>
      <div class="sbody">${body({ ...st, kind: k }, ctx)}<p class="msg err stepmsg" hidden></p></div>
      <button class="ins" type="button" data-act="ins" data-edit title="Add a step here"><i data-lucide="plus"></i><span class="sr">Add a step after this one</span></button></li>`;
  }
  // a row back to the document atlas_save_module takes
  function read(li){
    const v = k => { const el = li.querySelector(`[data-k="${k}"]`); return el ? el.value.trim() : ''; };
    const kind = li.dataset.kind;
    if (kind === 'slide') return { kind, slide: v('slide'), region: v('region') || null, note: v('note') || null };
    const img = p => ({ url: v(p + 'url'), caption: v(p + 'caption') || null, credit: v(p + 'credit') || null, alt: v(p + 'alt') || null });
    if (kind === 'reading') { const im = img('img.'); return { kind, data: { title: v('title') || null, text: v('text'), ...(im.url ? { image: im } : {}) } }; }
    if (kind === 'image') return { kind, data: img('') };
    return { kind, data: { type: v('type') || 'mcq', prompt: v('prompt'), answer: v('answer'), why: v('why') || null,
      choices: [...new Set(v('choices').split('\n').map(x => x.trim()).filter(Boolean))] } };
  }
  // the database's rules, as messages for one step (null when fine)
  function problem(st){
    const has = x => JSON.stringify(x == null ? '' : x).includes(EM);
    if (has(st)) return 'No em dashes: use a comma, colon, period or parentheses.';
    const imgOk = im => !im.url ? 'Add the image address.' : !/^(https:\/\/|images\/)[^\s<>"]+$/.test(im.url) ? 'The image address must start with https:// or images/.'
      : !im.credit ? 'An image needs a credit (who made it and its license).' : null;
    if (st.kind === 'slide') return st.slide ? null : 'Pick a slide, or remove the step.';
    if (st.kind === 'reading') return st.data.image ? imgOk(st.data.image) : null;
    if (st.kind === 'image') return imgOk(st.data);
    const d = st.data;
    if (!d.prompt) return 'Write the question.';
    if (!d.answer) return 'Give the answer.';
    if (d.type === 'mcq' && d.choices.length < 2) return 'A multiple choice check needs at least two choices.';
    if (d.choices.length === 1) return 'Give at least two choices, or none for a typed answer.';
    if (d.choices.length && !d.choices.includes(d.answer)) return 'The answer must be one of the choices.';
    return null;
  }
  // live bits inside a row: reading preview, bold/italic buttons, picture preview
  function wire(li, changed){
    const t = li.querySelector('[data-k="text"]'), pv = li.querySelector('.rprev');
    const draw = () => { if (pv) pv.innerHTML = Atlas.richText(t.value) || '<p class="empty">Empty: students see "To be written by faculty".</p>'; };
    if (t) { t.addEventListener('input', draw); draw();
      const wrap = w => { const a = t.selectionStart, b = t.selectionEnd, s = t.value.slice(a, b) || 'text';
        t.setRangeText(w + s + w, a, b, 'select'); t.focus(); draw(); changed(); };
      li.querySelectorAll('[data-wrap]').forEach(b => b.onclick = () => wrap(b.dataset.wrap));
      t.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && /^[bi]$/i.test(e.key)) { e.preventDefault(); wrap(e.key.toLowerCase() === 'b' ? '**' : '*'); } }); }
    const tp = li.querySelector('.thumbprev'), u = li.querySelector('[data-k="url"]');
    const pic = () => { if (!tp) return; const x = u.value.trim();
      tp.innerHTML = /^(https:\/\/|images\/)\S+$/.test(x) ? `<img src="${esc(/^https/.test(x) ? x : '../' + x)}" alt="">` : ''; };
    if (tp && u) { u.addEventListener('change', pic); pic(); }
  }
  // the Moodle-style chooser: a dialog of four tiles; pick(kind) is called with the chosen kind
  function chooser(dlg, pick){
    dlg.querySelector('.tiles').innerHTML = Object.entries(KINDS).map(([k, K]) => `<button type="button" class="tile" data-kind="${k}">
      <span class="tico" aria-hidden="true"><i data-lucide="${K[1]}"></i></span><b>${K[0]}</b><span>${K[2]}</span></button>`).join('');
    dlg.querySelectorAll('.tile').forEach(b => b.onclick = () => { dlg.close(); pick(b.dataset.kind); });
    dlg.querySelector('[data-act="cancel"]').onclick = () => dlg.close();
  }
  return { KINDS, row, read, problem, wire, chooser };
})();
