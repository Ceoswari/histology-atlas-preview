// Rich text editor for the module builder (#105): reading steps, module intros and check explanations. TipTap 3 (MIT,
// ProseMirror underneath) loaded as ES modules from esm.sh, every package pinned to one version so they share one ProseMirror.
// Why TipTap and not Quill: docs/backend.md, "Rich module text". The HTML it writes is what wireframe/rich-html.js keeps after
// sanitizing, and wireframe/rich-content.css styles both this editor and the student page (both wear .rt).
// RichEditor.mount(el, opts) -> Promise<{ getHTML, setHTML, focus, insertImage, destroy, editor }>
//   opts: { html, tools: 'full' | 'compact' | 'guided', label, placeholder, readOnly, onChange(html), upload(file) -> Promise<url>, media(),
//           onLinkTerm({ text, id, from, to }), onTermClick(id, el) }
// #116: 'guided' is the full set plus "Link to structure" for guided slide sections. A linked term is the mark 'term', stored as
// <span class="rt-term" data-term="<id>">; what it points at lives in the step's data.terms (admin/module-edit-terms.js, #132).
window.RichEditor = (() => {
  const V = '3.35.1', PKGS = ['@tiptap/core', '@tiptap/starter-kit', '@tiptap/extension-text-style', '@tiptap/extension-highlight',
    '@tiptap/extension-text-align', '@tiptap/extension-list'];
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const SRC = /^(https:\/\/|images\/)[^\s<>"']+$/;
  const shown = src => /^images\//.test(src) ? '../' + src : src;
  let libP = null, active = null;
  const load = () => libP || (libP = Promise.all(PKGS.map(p => import(`https://esm.sh/${p}@${V}`))).then(build)
    .catch(e => { libP = null; throw new Error('The text editor could not load (' + (e.message || e) + '). Check the connection and reload.'); }));

  // our own nodes and marks on top of the starter kit
  function build([core, kit, ts, hl, ta, li]){
    const { Node, Mark, mergeAttributes } = core;
    const Size = Mark.create({ name: 'fsize',
      addAttributes: () => ({ size: { default: null, parseHTML: el => ((el.className || '').match(/rt-size-(sm|lg|xl)/) || [])[1] || null,
        renderHTML: a => a.size ? { class: 'rt-size-' + a.size } : {} } }),
      parseHTML: () => [{ tag: 'span', getAttrs: el => /rt-size-(sm|lg|xl)/.test(el.className || '') ? {} : false, consuming: false }],
      renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0] });
    const Callout = Node.create({ name: 'callout', group: 'block', content: 'block+', defining: true,
      addAttributes: () => ({ kind: { default: 'note', parseHTML: el => el.getAttribute('data-kind') || 'note', renderHTML: a => ({ 'data-kind': a.kind }) } }),
      parseHTML: () => [{ tag: 'aside.rt-callout' }],
      renderHTML: ({ HTMLAttributes }) => ['aside', mergeAttributes(HTMLAttributes, { class: 'rt-callout' }), 0] });
    const Column = Node.create({ name: 'column', content: 'block+', isolating: true,
      parseHTML: () => [{ tag: 'div.rt-col' }], renderHTML: () => ['div', { class: 'rt-col' }, 0] });
    const Columns = Node.create({ name: 'columns', group: 'block', content: 'column column', defining: true,
      parseHTML: () => [{ tag: 'div.rt-cols' }], renderHTML: () => ['div', { class: 'rt-cols' }, 0] });
    const figAttrs = el => { const img = el.tagName === 'IMG' ? el : el.querySelector('img'), t = s => ((el.querySelector(s) || {}).textContent || '').trim();
      return { src: img ? img.getAttribute('src') || '' : '', alt: img ? img.getAttribute('alt') || '' : '', caption: t('.rt-caption'), credit: t('.rt-credit'),
        place: el.getAttribute('data-place') || 'center', w: el.getAttribute('data-w') || 'm' }; };
    const Figure = Node.create({ name: 'figure', group: 'block', atom: true, draggable: true, selectable: true,
      addAttributes: () => Object.fromEntries(['src', 'alt', 'caption', 'credit', 'place', 'w'].map(k => [k, { default: k === 'place' ? 'center' : k === 'w' ? 'm' : '', rendered: false }])),
      parseHTML: () => [{ tag: 'figure.rt-fig', getAttrs: figAttrs },
        { tag: 'img[src]', getAttrs: el => SRC.test(el.getAttribute('src') || '') ? figAttrs(el) : false }],
      renderHTML: ({ node }) => figSpec(node.attrs),
      addNodeView: () => ({ node }) => figView(node) });
    // a linked term in a guided slide section (#116): only the id is in the text; its target is in the step's data.terms
    const Term = Mark.create({ name: 'term', inclusive: false, priority: 1001,
      addAttributes: () => ({ id: { default: null, parseHTML: el => el.getAttribute('data-term'), renderHTML: a => a.id ? { 'data-term': a.id, class: 'rt-term' } : {} } }),
      parseHTML: () => [{ tag: 'span[data-term]', getAttrs: el => /^[a-z0-9][a-z0-9-]{0,39}$/.test(el.getAttribute('data-term') || '') ? {} : false, consuming: false }],
      renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0] });
    return { core, Editor: core.Editor, exts: [kit.StarterKit.configure({ heading: { levels: [2, 3] }, code: false, codeBlock: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https' } }),
      ts.TextStyle, ts.Color, hl.Highlight.configure({ multicolor: true }), ta.TextAlign.configure({ types: ['heading', 'paragraph'] }),
      li.TaskList, li.TaskItem.configure({ nested: false }), Size, Callout, Column, Columns, Figure, Term] };
  }
  // a picture as stored: <figure class="rt-fig rt-place-left rt-w-m" data-place data-w [style=width:N%]><img><figcaption>
  function figSpec(a){
    const pct = /^\d+$/.test(a.w), cap = [];
    if (a.caption) cap.push(['span', { class: 'rt-caption' }, a.caption]);
    if (a.credit) cap.push(['span', { class: 'rt-credit' }, a.credit]);
    return ['figure', { class: `rt-fig rt-place-${a.place} rt-w-${pct ? 'pct' : a.w}`, 'data-place': a.place, 'data-w': a.w,
      style: pct && a.place !== 'full' ? `width: ${a.w}%` : null }, ['img', { src: a.src, alt: a.alt }], ...(cap.length ? [['figcaption', {}, ...cap]] : [])];
  }
  // the same picture inside the editor (images/ paths shown from admin/, a mark when the credit is missing)
  function figView(node){
    const dom = document.createElement('figure');
    const paint = n => { const a = n.attrs, pct = /^\d+$/.test(a.w);
      dom.className = `rt-fig rt-place-${a.place} rt-w-${pct ? 'pct' : a.w}${a.credit ? '' : ' rt-nocredit'}`;
      dom.dataset.place = a.place; dom.dataset.w = a.w; dom.style.width = pct && a.place !== 'full' ? a.w + '%' : '';
      dom.innerHTML = `<img src="${esc(shown(a.src))}" alt="${esc(a.alt)}" draggable="false"><figcaption>${a.caption ? `<span class="rt-caption">${esc(a.caption)}</span>` : ''}
        ${a.credit ? `<span class="rt-credit">${esc(a.credit)}</span>` : '<span class="rt-credit-missing">Credit missing: click the picture to add one</span>'}</figcaption>`; };
    paint(node);
    return { dom, update: n => { if (n.type !== node.type) return false; node = n; paint(n); return true; },
      selectNode: () => dom.classList.add('is-sel'), deselectNode: () => dom.classList.remove('is-sel'), ignoreMutation: () => true };
  }

  // ---- the toolbar: design-token colors plus a custom one; the boxes match rich-content.css ----
  const INK = [['Ink', '#1F1D1A'], ['Muted', '#5E584F'], ['Teal', '#1F4E5F'], ['Green', '#2F6B3B'], ['Indigo', '#31488C'], ['Amber', '#7A4F00'], ['Terracotta', '#A23B2A']];
  const WASH = [['Teal', '#D8EEEB'], ['Blue', '#E2E7F6'], ['Amber', '#F7E8C8'], ['Green', '#E2EFE3'], ['Olive', '#E8ECD2'], ['Rose', '#F6E3DF']];
  const BOXES = [['quote', 'Quote'], ['note', 'Note'], ['key', 'Key point'], ['clinical', 'Clinical tie-in'], ['lookalike', 'Look-alike']];
  const btn = (act, icon, title, extra = '') => `<button type="button" class="rtb" data-rt="${act}" title="${title}" aria-label="${title}"${extra}><i data-lucide="${icon}"></i></button>`;
  const sep = '<span class="rtsep" aria-hidden="true"></span>';
  function toolbarHtml(full, guided){
    return `<div class="rt-tools" role="toolbar" aria-label="Text formatting">
      <select class="rtsel" data-rt="block" aria-label="Paragraph style" title="Paragraph style"><option value="p">Paragraph</option><option value="2">Heading</option><option value="3">Subheading</option></select>
      ${sep}${btn('bold', 'bold', 'Bold (Cmd+B)')}${btn('italic', 'italic', 'Italic (Cmd+I)')}${btn('underline', 'underline', 'Underline (Cmd+U)')}${btn('strike', 'strikethrough', 'Strikethrough')}
      ${sep}${btn('color', 'baseline', 'Text color', ' aria-haspopup="true"')}${btn('highlight', 'highlighter', 'Highlight', ' aria-haspopup="true"')}
      <select class="rtsel" data-rt="size" aria-label="Text size" title="Text size"><option value="sm">Small</option><option value="" selected>Normal</option><option value="lg">Large</option><option value="xl">Huge</option></select>
      ${sep}${btn('bulletList', 'list', 'Bulleted list')}${btn('orderedList', 'list-ordered', 'Numbered list')}${btn('taskList', 'list-checks', 'Checklist')}
      ${full ? `${sep}${btn('left', 'align-left', 'Align left')}${btn('center', 'align-center', 'Center')}${btn('right', 'align-right', 'Align right')}` : ''}
      ${sep}${btn('link', 'link', 'Link (Cmd+K)', ' aria-haspopup="true"')}
      ${guided ? `<button type="button" class="rtb rt-termbtn" data-rt="term" title="Link the selected words to a structure or an arrow on the slide" aria-haspopup="dialog"><i data-lucide="locate-fixed"></i><span>Link to structure</span></button>` : ''}
      ${full ? `<select class="rtsel" data-rt="box" aria-label="Box" title="Quote or callout box"><option value="">Box...</option>${BOXES.map(b => `<option value="${b[0]}">${b[1]}</option>`).join('')}<option value="none">No box</option></select>
        ${btn('columns', 'columns-2', 'Two columns')}${btn('hr', 'minus', 'Divider line')}${btn('image', 'image-plus', 'Insert a picture', ' aria-haspopup="true"')}` : ''}
      ${sep}${btn('clear', 'remove-formatting', 'Clear formatting')}${btn('undo', 'undo-2', 'Undo (Cmd+Z)')}${btn('redo', 'redo-2', 'Redo (Shift+Cmd+Z)')}</div>`;
  }
  // a small popover under a toolbar button; closes on Escape, outside click or after an action
  function popover(wrap, anchor, html, wire){
    closePop(wrap);
    const p = document.createElement('div'); p.className = 'rt-pop'; p.innerHTML = html; wrap.append(p);
    const a = anchor.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    p.style.left = Math.max(0, Math.min(a.left - w.left, w.width - p.offsetWidth - 4)) + 'px'; p.style.top = (a.bottom - w.top + 6) + 'px';
    const off = e => { if (!p.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) closePop(wrap); };
    setTimeout(() => document.addEventListener('mousedown', off), 0);
    p.addEventListener('keydown', e => { if (e.key === 'Escape') { closePop(wrap); anchor.focus(); } });
    wrap._pop = { p, off }; wire(p); if (window.lucide) lucide.createIcons();
    const f = p.querySelector('input, button'); if (f) f.focus();
    return p;
  }
  function closePop(wrap){ const x = wrap._pop; if (!x) return; document.removeEventListener('mousedown', x.off); x.p.remove(); wrap._pop = null; }
  const swatches = (list, kind) => `<div class="rt-sw" role="group" aria-label="${kind === 'color' ? 'Text color' : 'Highlight'}">
      <button type="button" class="rt-swb none" data-c="" title="${kind === 'color' ? 'Default color' : 'No highlight'}"><span></span></button>
      ${list.map(([n, c]) => `<button type="button" class="rt-swb" data-c="${c}" title="${n}" aria-label="${n}"><span style="background:${c}"></span></button>`).join('')}</div>
    <label class="rt-custom">Custom <input type="color" value="${kind === 'color' ? '#1F4E5F' : '#F7E8C8'}" aria-label="Custom color"></label>`;

  // ---- one editor ----
  async function mount(host, opts = {}){
    const L = await load(), full = opts.tools !== 'compact';
    const guided = opts.tools === 'guided';
    host.classList.add('rt-wrap'); host.innerHTML = (opts.readOnly ? '' : toolbarHtml(full, guided)) + '<div class="rt-area"></div><p class="rt-status" aria-live="polite"></p>';
    if (opts.placeholder) host.style.setProperty('--ph', JSON.stringify(opts.placeholder));
    host.dataset.tools = full ? 'full' : 'compact';
    const area = host.querySelector('.rt-area'), status = host.querySelector('.rt-status');
    const say = (t, kind) => { status.textContent = t || ''; status.className = 'rt-status' + (kind ? ' ' + kind : ''); };
    let quiet = false, live = false;   // live: changes made while the editor starts up are not edits
    const ed = new L.Editor({ element: area, extensions: L.exts, content: opts.html || '', editable: !opts.readOnly,
      editorProps: { attributes: { class: 'rt', role: 'textbox', 'aria-multiline': 'true', 'aria-label': opts.label || 'Text' },
        handlePaste: (view, e) => files(e.clipboardData) ? (e.preventDefault(), upload(files(e.clipboardData), null), true) : false,
        handleDrop: (view, e, slice, moved) => { const f = !moved && files(e.dataTransfer); if (!f) return false;
          e.preventDefault(); const at = view.posAtCoords({ left: e.clientX, top: e.clientY }); upload(f, at ? at.pos : null); return true; } },
      onUpdate: () => { empty(); if (live && !quiet && opts.onChange) opts.onChange(api.getHTML()); },
      onSelectionUpdate: () => { sync(); figBar(); }, onTransaction: () => sync(),
      onFocus: () => { active = api; host.classList.add('is-focus'); }, onBlur: () => host.classList.remove('is-focus') });
    const files = dt => { const l = dt ? [...(dt.files || [])].filter(f => /^image\//.test(f.type)) : []; return l.length ? l : null; };
    const empty = () => host.classList.toggle('rt-empty', ed.isEmpty);
    const C = () => ed.chain().focus();
    // a picture: upload each file (opts.upload does the downscale and storage), then insert it and open its toolbar
    async function upload(list, pos){
      if (!opts.upload) { say('Uploading is not available here. Use a picture address instead.', 'err'); return; }
      for (const f of list) {
        say(`Uploading ${f.name}...`);
        try { const url = await opts.upload(f); insertImage({ src: url, alt: '', caption: '', credit: '' }, pos); say(`Uploaded ${f.name}. Add a credit before publishing.`, 'ok'); }
        catch (e) { say('Could not upload: ' + (e.message || e), 'err'); }
      }
    }
    function insertImage(a, pos){
      const node = { type: 'figure', attrs: { place: 'center', w: 'm', alt: '', caption: '', credit: '', ...a } };
      if (pos == null && ed.state.selection.node) pos = ed.state.selection.to;   // a picture is selected: add after it, never over it
      const ch = ed.chain().focus(); (pos == null ? ch.insertContent(node) : ch.insertContentAt(pos, node)).run();
      const at = ed.state.selection.from; let fp = null;   // the figure just before the cursor
      ed.state.doc.nodesBetween(Math.max(0, at - 2), at, (n, p) => { if (n.type.name === 'figure') fp = p; });
      if (fp != null) ed.chain().setNodeSelection(fp).run();
      figBar();
    }
    // toolbar actions
    const A = {
      bold: () => C().toggleBold().run(), italic: () => C().toggleItalic().run(), underline: () => C().toggleUnderline().run(), strike: () => C().toggleStrike().run(),
      bulletList: () => C().toggleBulletList().run(), orderedList: () => C().toggleOrderedList().run(), taskList: () => C().toggleTaskList().run(),
      left: () => C().setTextAlign('left').run(), center: () => C().setTextAlign('center').run(), right: () => C().setTextAlign('right').run(),
      hr: () => C().setHorizontalRule().run(), clear: () => C().unsetAllMarks().clearNodes().run(),
      undo: () => C().undo().run(), redo: () => C().redo().run(),
      term: () => { const { from, to, empty } = ed.state.selection, id = termAt();
        if (empty && !id) { say('Select the words to link first.', 'err'); return; } say('');
        const r = id ? termRange(id) : { from, to };
        if (opts.onLinkTerm) opts.onLinkTerm({ id, from: r.from, to: r.to, text: ed.state.doc.textBetween(r.from, r.to, ' ').trim() }); },
      columns: () => { if (ed.isActive('columns')) return unColumns();
        C().insertContent({ type: 'columns', content: [0, 1].map(() => ({ type: 'column', content: [{ type: 'paragraph' }] })) }).run(); },
      color: b => popover(host, b, swatches(INK, 'color'), p => colorWire(p, c => c ? C().setColor(c).run() : C().unsetColor().run())),
      highlight: b => popover(host, b, swatches(WASH, 'hl'), p => colorWire(p, c => c ? C().setHighlight({ color: c }).run() : C().unsetHighlight().run())),
      link: b => popover(host, b, `<form class="rt-form"><label>Link address <input type="text" value="${esc(ed.getAttributes('link').href || '')}" placeholder="https://"></label>
          <div class="rt-row"><button class="btn sm primary" type="submit">Apply</button><button class="btn sm" type="button" data-x="unlink">Remove link</button></div></form>`, p => {
        p.querySelector('form').onsubmit = e => { e.preventDefault(); const v = p.querySelector('input').value.trim(); closePop(host);
          if (!v) C().extendMarkRange('link').unsetLink().run(); else C().extendMarkRange('link').setLink({ href: /^(https?:|mailto:|#)|\.html/.test(v) ? v : 'https://' + v }).run(); };
        p.querySelector('[data-x="unlink"]').onclick = () => { closePop(host); C().extendMarkRange('link').unsetLink().run(); }; }),
      image: b => popover(host, b, `<div class="rt-form"><div class="rt-row"><button class="btn sm primary" type="button" data-x="file"><i data-lucide="upload"></i>Upload</button>
          ${opts.media ? '<button class="btn sm" type="button" data-x="media"><i data-lucide="images"></i>Media</button>' : ''}<input type="file" accept="image/*" hidden multiple></div>
          <form class="rt-row"><input type="text" placeholder="or paste an address: https://... or images/..." aria-label="Picture address"><button class="btn sm" type="submit">Insert</button></form>
          <p class="rt-hint">You can also paste or drop a picture into the text.</p></div>`, p => {
        const fi = p.querySelector('input[type="file"]');
        p.querySelector('[data-x="file"]').onclick = () => fi.click();
        fi.onchange = () => { const l = [...fi.files]; closePop(host); if (l.length) upload(l, null); };
        if (opts.media) p.querySelector('[data-x="media"]').onclick = () => { closePop(host); active = api; opts.media(); };
        p.querySelector('form').onsubmit = e => { e.preventDefault(); const v = p.querySelector('form input').value.trim();
          if (!SRC.test(v)) { say('A picture address starts with https:// or images/.', 'err'); return; }
          closePop(host); say(''); insertImage({ src: v }); }; }),
    };
    function colorWire(p, set){
      p.querySelectorAll('.rt-swb').forEach(b => b.onclick = () => { closePop(host); set(b.dataset.c); });
      const ci = p.querySelector('input[type="color"]'); ci.onchange = () => { closePop(host); set(ci.value); };
    }
    function unColumns(){
      const $f = ed.state.selection.$from;
      for (let d = $f.depth; d > 0; d--) { const n = $f.node(d); if (n.type.name !== 'columns') continue;
        const pos = $f.before(d), inner = []; n.forEach(col => col.forEach(b => inner.push(b)));
        ed.view.dispatch(ed.state.tr.replaceWith(pos, pos + n.nodeSize, inner)); ed.commands.focus(); return; }
    }
    const SEL = {
      block: v => v === 'p' ? C().setParagraph().run() : C().setHeading({ level: +v }).run(),
      size: v => v ? C().setMark('fsize', { size: v }).run() : C().unsetMark('fsize').run(),
      box: v => { if (!v) return;
        if (v === 'none') { if (ed.isActive('callout')) C().lift('callout').run(); if (ed.isActive('blockquote')) C().unsetBlockquote().run(); }
        else if (v === 'quote') { if (ed.isActive('callout')) C().lift('callout').run(); C().setBlockquote().run(); }
        else if (ed.isActive('callout')) C().updateAttributes('callout', { kind: v }).run();
        else { if (ed.isActive('blockquote')) C().unsetBlockquote().run(); C().wrapIn('callout', { kind: v }).run(); } },
    };
    host.querySelectorAll('[data-rt]').forEach(b => { if (b.tagName === 'SELECT') b.onchange = () => { SEL[b.dataset.rt](b.value); sync(); };
      else { b.onmousedown = e => e.preventDefault(); b.onclick = () => A[b.dataset.rt](b); } });
    area.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && host.querySelector('[data-rt="link"]')) { e.preventDefault(); A.link(host.querySelector('[data-rt="link"]')); } });
    // pressed buttons and select values follow the cursor
    function sync(){
      if (opts.readOnly) return;
      const on = (k, v) => { const b = host.querySelector(`.rt-tools [data-rt="${k}"]`); if (b) { b.classList.toggle('on', !!v); b.setAttribute('aria-pressed', v ? 'true' : 'false'); } };
      ['bold', 'italic', 'underline', 'strike', 'bulletList', 'orderedList', 'taskList', 'columns', 'link'].forEach(k => on(k, ed.isActive(k)));
      ['left', 'center', 'right'].forEach(k => on(k, ed.isActive({ textAlign: k })));
      const s = k => host.querySelector(`.rt-tools [data-rt="${k}"]`);
      if (s('block')) s('block').value = ed.isActive('heading', { level: 2 }) ? '2' : ed.isActive('heading', { level: 3 }) ? '3' : 'p';
      if (s('size')) s('size').value = ed.getAttributes('fsize').size || '';
      if (s('box')) s('box').value = ed.isActive('callout') ? ed.getAttributes('callout').kind : ed.isActive('blockquote') ? 'quote' : '';
      if (s('undo')) { s('undo').disabled = !ed.can().undo(); s('redo').disabled = !ed.can().redo(); }
    }
    // ---- the picture toolbar: placement, width, caption, credit, alt; opens when a picture is clicked ----
    const bar = document.createElement('div'); bar.className = 'rt-figbar'; bar.hidden = true; host.append(bar);
    bar.innerHTML = `<div class="rt-row"><span class="seg" role="group" aria-label="Placement">${[['left', 'Left', 'Wrap left: the text runs beside it'], ['center', 'Center', 'Centered, text above and below'],
        ['right', 'Right', 'Wrap right: the text runs beside it'], ['full', 'Full', 'Full width']]
        .map(([k, l, t]) => `<button type="button" data-place="${k}" title="${t}">${l}</button>`).join('')}</span>
      <span class="seg" role="group" aria-label="Width">${['s', 'm', 'l'].map(k => `<button type="button" data-w="${k}">${k.toUpperCase()}</button>`).join('')}</span>
      <label class="rt-range">Width <input type="range" min="15" max="100" step="5" data-k="pct" aria-label="Width in percent"><output></output></label>
      <button type="button" class="btn sm icon danger" data-x="rm" title="Remove picture"><i data-lucide="trash-2"></i><span class="sr">Remove picture</span></button></div>
      <div class="rt-row"><label>Caption <input type="text" data-k="caption"></label><label>Credit <b class="req">required</b> <input type="text" data-k="credit" placeholder="Who made it, and the license"></label></div>
      <div class="rt-row"><label class="grow">Alt text <input type="text" data-k="alt" placeholder="What the picture shows, for screen readers"></label></div>`;
    const node = () => bar._pos == null ? null : ed.state.doc.nodeAt(bar._pos);
    function setAttrs(patch){ const n = node(); if (!n || n.type.name !== 'figure') return;
      const pos = bar._pos; ed.chain().command(({ tr }) => { tr.setNodeMarkup(pos, undefined, { ...n.attrs, ...patch }); return true; }).setNodeSelection(pos).run(); paintBar(); }
    function paintBar(){
      const n = node(); if (!n) return; const a = n.attrs, pct = /^\d+$/.test(a.w) ? +a.w : { s: 34, m: 50, l: 75 }[a.w] || 50;
      bar.querySelectorAll('[data-place]').forEach(b => b.classList.toggle('on', b.dataset.place === a.place));
      bar.querySelectorAll('[data-w]').forEach(b => { b.classList.toggle('on', b.dataset.w === a.w); b.disabled = a.place === 'full'; });
      const r = bar.querySelector('[data-k="pct"]'); r.value = pct; r.disabled = a.place === 'full'; bar.querySelector('output').textContent = a.place === 'full' ? '100%' : pct + '%';
      ['caption', 'credit', 'alt'].forEach(k => { const i = bar.querySelector(`[data-k="${k}"]`); if (document.activeElement !== i) i.value = a[k] || ''; });
      bar.querySelector('[data-k="credit"]').classList.toggle('missing', !a.credit);
      const d = ed.view.nodeDOM(bar._pos); if (!d) return;
      const fr = d.getBoundingClientRect(), hr = host.getBoundingClientRect();
      bar.style.top = (fr.bottom - hr.top + 6) + 'px'; bar.style.left = Math.max(0, Math.min(fr.left - hr.left, hr.width - bar.offsetWidth)) + 'px';
    }
    function figBar(){
      const s = ed.state.selection;
      if (s.node && s.node.type.name === 'figure' && !opts.readOnly) { bar._pos = s.from; bar.hidden = false; paintBar(); if (window.lucide) lucide.createIcons(); }
      else if (!bar.contains(document.activeElement)) { bar.hidden = true; bar._pos = null; }
    }
    bar.querySelectorAll('[data-place]').forEach(b => b.onclick = () => setAttrs({ place: b.dataset.place }));
    bar.querySelectorAll('[data-w]').forEach(b => b.onclick = () => setAttrs({ w: b.dataset.w }));
    bar.querySelector('[data-k="pct"]').oninput = e => setAttrs({ w: String(e.target.value) });
    ['caption', 'credit', 'alt'].forEach(k => bar.querySelector(`[data-k="${k}"]`).oninput = e => setAttrs({ [k]: e.target.value.trim() }));
    bar.querySelector('[data-x="rm"]').onclick = () => { const pos = bar._pos; bar.hidden = true; bar._pos = null;
      if (pos != null) ed.chain().focus().setNodeSelection(pos).deleteSelection().run(); };
    bar.addEventListener('keydown', e => { if (e.key === 'Escape') { bar.hidden = true; ed.commands.focus(); } });
    document.addEventListener('mousedown', e => { if (!bar.hidden && !host.contains(e.target)) { bar.hidden = true; bar._pos = null; } });

    // ---- linked terms (#116) ----
    function termAt(){ const m = ed.state.selection.$from.marks().concat(ed.state.selection.$to.marks()).find(x => x.type.name === 'term'); return m ? m.attrs.id : null; }
    function termRange(id){ let from = null, to = null;
      ed.state.doc.descendants((n, pos) => { if (n.isText && n.marks.some(m => m.type.name === 'term' && m.attrs.id === id)) { if (from == null) from = pos; to = pos + n.nodeSize; } });
      return from == null ? null : { from, to }; }
    function linkTerm(id, from, to){ ed.chain().focus().setTextSelection({ from, to }).setMark('term', { id }).run(); }
    function unlinkTerm(id){ const r = termRange(id); if (r) ed.chain().focus().setTextSelection(r).unsetMark('term').run(); }
    function termIds(){ const s = new Set(); ed.state.doc.descendants(n => { n.marks.forEach(m => { if (m.type.name === 'term' && m.attrs.id) s.add(m.attrs.id); }); }); return [...s]; }
    area.addEventListener('click', e => { const t = e.target.closest('span.rt-term[data-term]'); if (t && opts.onTermClick && !opts.readOnly) opts.onTermClick(t.dataset.term, t); });
    const api = { editor: ed, host, insertImage, say, linkTerm, unlinkTerm, termIds, termRange,
      getHTML: () => { const h = ed.getHTML().replace(/(<p><\/p>)+$/, ''); return h === '<p></p>' ? '' : h; },
      setHTML: html => { quiet = true; ed.chain().setMeta('addToHistory', false).setContent(html || '', { emitUpdate: false }).run(); quiet = false; empty(); },
      focus: () => ed.commands.focus(), destroy: () => { closePop(host); ed.destroy(); } };
    empty(); sync(); if (window.lucide) lucide.createIcons(); setTimeout(() => { live = true; }, 0);
    return api;
  }
  return { mount, load, get active(){ return active; }, set active(v){ active = v; }, VERSION: V };
})();
