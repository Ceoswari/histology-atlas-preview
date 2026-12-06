// Photo mode (#41): the Save button opens a panel to pick what goes into the PNG (labels, outlines, shading,
// ruler, scale bar, credit, caption), with a live preview. Students only: the editor and check view keep the plain Save.
// Loaded by slide.html; uses its globals at call time (R, D, SID, osd, rA, rB, mpp, exs, scol, markerSVG, labelsOn,
// markersOn, declutter, umPerScreen, ruleTxt, magNow, esc, $). Defaults reproduce the old Save exactly.
window.Photo = (() => {
  const GK = 'histo-photo', SK = () => 'histo-photo-sel-' + SID;
  const DEF = { labels: true, scale: true, ruler: true, credit: true, outlines: false, fill: false, caption: false, captionText: '' };
  let dlg = null, opt = null, pickL = new Set(), pickO = new Set(), snap = null, out = null, k = 1, ticket = 0;
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  function remember(){ try { localStorage.setItem(GK, JSON.stringify(opt));
    localStorage.setItem(SK(), JSON.stringify({ labels: [...pickL], outlines: [...pickO] })); } catch {} }
  const placedIds = () => R.filter(r => exs(r).length).map(r => r.id);
  // what is on the slide right now: the labels and markers the student has switched on
  function matchSlide(){ const ids = placedIds(), hide = $('osd').classList.contains('hide-labels');
    pickL = new Set(hide ? [] : ids.filter(id => labelsOn.has(id))); pickO = new Set(ids.filter(id => markersOn.has(id))); }
  function loadChoices(){ opt = Object.assign({}, DEF, read(GK) || {});
    const s = read(SK()); if (s && Array.isArray(s.labels)) { const ids = new Set(placedIds());
      pickL = new Set(s.labels.filter(id => ids.has(id))); pickO = new Set((s.outlines || []).filter(id => ids.has(id))); } else matchSlide(); }

  // the slide's own label boxes, switched on for the chosen structures only, so the photo matches what the viewer draws
  function withTags(ids, fn){ const T = [...document.querySelectorAll('.tag')], was = T.map(t => t.classList.contains('on'));
    T.forEach(t => t.classList.toggle('on', ids.has(R[t.dataset.i].id))); declutter();
    try { return fn(T.filter(t => getComputedStyle(t).display !== 'none')); }
    finally { T.forEach((t, n) => t.classList.toggle('on', was[n])); declutter(); } }

  // outlines and shading for the chosen structures, drawn from the same SVG the viewer uses
  function shapesSVG(){ const cw = $('osd').clientWidth, ch = $('osd').clientHeight; let h = '';
    R.forEach((r, i) => { if (!pickO.has(r.id)) return; exs(r).forEach(ex => { const m = Style.mk(i, ex, false, { fill: false }), st = Style.of(i) || {};   // #37: the faculty style
      if (opt.fill) { const g = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${m}</svg>`, 'image/svg+xml').querySelector('g');
        const f = g && g.firstElementChild;   // first shape = the closed outline (arrows and open lines are never shaded)
        if (f && /^(ellipse|rect)$/.test(f.tagName) || f && f.tagName === 'path' && f.getAttribute('fill-rule')) {
          const c = f.cloneNode(); c.setAttribute('fill', st.fill || scol(i)); c.setAttribute('fill-opacity', st.fill ? (st.fill_opacity == null ? 0.25 : st.fill_opacity) : 0.3); c.setAttribute('stroke', 'none'); h += c.outerHTML; } }
      if (opt.outlines) h += opt.fill ? m : Style.mk(i, ex, false); }); });   // shading off: outlines as the viewer draws them, faculty fill included
    return h && `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}" viewBox="0 0 ${cw} ${ch}"><g fill="none" stroke="#000" stroke-width="2.5">${h}</g></svg>`; }

  async function render(){
    const my = ++ticket, c = document.createElement('canvas'); c.width = snap.width; c.height = snap.height;
    const x = c.getContext('2d'); x.drawImage(snap, 0, 0);
    if ((opt.outlines || opt.fill) && pickO.size) { const s = shapesSVG();
      if (s) { const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
        try { await img.decode(); x.drawImage(img, 0, 0, c.width, c.height); } catch {} } }
    if (my !== ticket) return null;   // a newer choice already started its own picture
    if (opt.scale) { const u = umPerScreen(), nice = [1,2,5,10,20,50,100,200,500,1000,2000], len = nice.find(n => n/u >= 70) || 2000, bw = len/u*k;
      x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(10*k, c.height - 40*k, bw + 20*k, 30*k);
      x.fillStyle = '#000'; x.fillRect(20*k, c.height - 34*k, bw, 6*k);
      x.font = `${12*k}px system-ui`; x.fillText(len >= 1000 ? (len/1000) + ' mm' : len + ' µm', 20*k, c.height - 15*k); }
    x.font = `${12*k}px system-ui`;
    if (opt.labels && pickL.size) withTags(pickL, T => T.forEach(t => {
      const b = t.getBoundingClientRect(), o = $('osd').getBoundingClientRect(), bx = (b.left - o.left)*k, by = (b.top - o.top)*k, bw = b.width*k, bh = b.height*k;
      const lc = Style.label(+t.dataset.i);   // #37: faculty label colors (white and black by default)
      x.fillStyle = lc.bg; x.fillRect(bx, by, bw, bh); x.fillStyle = t.style.getPropertyValue('--tc') || '#222'; x.fillRect(bx, by, 4*k, bh);
      x.fillStyle = lc.text; x.fillText(t.textContent, bx + 9*k, by + bh*0.72); }));
    if (opt.ruler && rA) { const a = osd.viewport.imageToViewerElementCoordinates(rA), b = osd.viewport.imageToViewerElementCoordinates(rB), t = ruleTxt(Math.hypot(rB.x-rA.x, rB.y-rA.y) * mpp);
      [['#fff', 5], ['#000', 2]].forEach(([s, w]) => { x.strokeStyle = s; x.lineWidth = w*k; x.beginPath(); x.moveTo(a.x*k, a.y*k); x.lineTo(b.x*k, b.y*k); x.stroke(); });
      x.font = `bold ${12*k}px system-ui`; const tw = x.measureText(t).width, mx = ((a.x+b.x)/2 + 10)*k, my2 = ((a.y+b.y)/2 - 10)*k;
      x.fillStyle = '#fff'; x.fillRect(mx, my2 - 14*k, tw + 12*k, 20*k); x.fillStyle = '#000'; x.fillText(t, mx + 6*k, my2 + k); }
    if (opt.credit) { x.font = `${10*k}px system-ui`; x.fillStyle = 'rgba(255,255,255,.9)'; const cr = $('credit').textContent, cw = x.measureText(cr).width;
      x.fillRect(c.width - cw - 16*k, c.height - 20*k, cw + 12*k, 16*k); x.fillStyle = '#000'; x.fillText(cr, c.width - cw - 10*k, c.height - 8*k); }
    const cap = (opt.captionText || D.title || '').trim();
    if (opt.caption && cap) { x.font = `600 ${16*k}px system-ui`; const tw = x.measureText(cap).width;
      x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(10*k, 10*k, tw + 20*k, 28*k); x.fillStyle = '#000'; x.fillText(cap, 20*k, 30*k); }
    return c;
  }
  const fileName = () => `${SID}-${Math.round(magNow())}x.png`;

  // ---- the panel ----
  const cb = (key, text, extra = '') => `<label class="ph-row"><input type="checkbox" data-o="${key}"${extra}> ${text}</label>`;
  function treeRows(parent, depth){ return R.filter(r => (r.parent || null) === parent).map(r => { const on = exs(r).length > 0;
    return `<div class="ph-s" style="--d:${depth}"><span class="ph-n${on ? '' : ' off'}">${esc(r.label)}</span>`
      + (on ? `<input type="checkbox" data-l="${esc(r.id)}" aria-label="Label: ${esc(r.label)}"><input type="checkbox" data-m="${esc(r.id)}" aria-label="Outline: ${esc(r.label)}">` : '<span class="ph-na">not placed</span>')
      + `</div>` + treeRows(r.id, depth + 1); }).join(''); }
  function build(){
    dlg = document.createElement('dialog'); dlg.id = 'photoDlg'; dlg.className = 'photo'; dlg.setAttribute('aria-labelledby', 'photoTtl');
    dlg.innerHTML = `<div class="ph-head"><h2 id="photoTtl">Save a picture</h2><button class="btn" data-act="close" aria-label="Close">Close</button></div>
      <div class="ph-body"><div class="ph-prev"><canvas id="photoPrev" aria-label="Preview of the picture"></canvas><p class="ph-size" id="photoSize"></p></div>
      <div class="ph-opts"><fieldset><legend>On the picture</legend>
        ${cb('labels', 'Labels')}${cb('outlines', 'Outlines')}${cb('fill', 'Shade inside outlines')}
        ${cb('ruler', 'Ruler measurement')}<p class="ph-hint" id="photoRulerHint" hidden>Measure with the ruler (R) first.</p>
        ${cb('scale', 'Scale bar')}${cb('credit', 'Image credit')}${cb('caption', 'Caption')}
        <input type="text" id="photoCap" aria-label="Caption text" placeholder="${esc(D.title || '')}"></fieldset>
        <fieldset><legend>Structures</legend><div class="ph-acts">
          <span>Labels</span><button class="btn" data-act="lall">All</button><button class="btn" data-act="lnone">None</button>
          <span>Outlines</span><button class="btn" data-act="oall">All</button><button class="btn" data-act="onone">None</button>
          <button class="btn" data-act="match" title="Use the labels and markers switched on in the viewer">Match the slide</button></div>
          <div class="ph-colh"><span></span><span>Label</span><span>Outline</span></div><div class="ph-tree">${treeRows(null, 0)}</div></fieldset></div></div>
      <div class="ph-foot"><span class="ph-st" id="photoSt" role="status" aria-live="polite"></span>
        <button class="btn" data-act="copy" id="photoCopy" hidden>Copy to clipboard</button><button class="btn primary" data-act="save" id="photoSave">Save PNG</button></div>`;
    document.body.append(dlg);
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) dlg.querySelector('#photoCopy').hidden = false;
    dlg.addEventListener('change', fromControls); dlg.addEventListener('input', e => { if (e.target.id === 'photoCap') fromControls(); });
    dlg.addEventListener('click', e => { if (e.target === dlg) { const b = dlg.getBoundingClientRect();   // a click on the backdrop, outside the panel
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) return close(); }
      const a = e.target.closest('[data-act]'); if (!a) return; const ids = placedIds();
      ({ close, save: savePNG, copy: copyPNG, match: () => { matchSlide(); syncControls(); fromControls(); },
         lall: () => { pickL = new Set(ids); opt.labels = true; syncControls(); fromControls(); }, lnone: () => { pickL.clear(); syncControls(); fromControls(); },
         oall: () => { pickO = new Set(ids); if (!opt.fill) opt.outlines = true; syncControls(); fromControls(); }, onone: () => { pickO.clear(); syncControls(); fromControls(); } })[a.dataset.act](); });
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  }
  function syncControls(){
    dlg.querySelectorAll('[data-o]').forEach(i => i.checked = !!opt[i.dataset.o]);
    dlg.querySelectorAll('[data-l]').forEach(i => i.checked = pickL.has(i.dataset.l));
    dlg.querySelectorAll('[data-m]').forEach(i => i.checked = pickO.has(i.dataset.m));
    const r = dlg.querySelector('[data-o="ruler"]'); r.disabled = !rA; $('photoRulerHint').hidden = !!rA;
    $('photoCap').value = opt.captionText || ''; $('photoCap').disabled = !opt.caption;
  }
  function fromControls(){
    dlg.querySelectorAll('[data-o]').forEach(i => { if (!i.disabled) opt[i.dataset.o] = i.checked; });
    pickL = new Set([...dlg.querySelectorAll('[data-l]')].filter(i => i.checked).map(i => i.dataset.l));
    pickO = new Set([...dlg.querySelectorAll('[data-m]')].filter(i => i.checked).map(i => i.dataset.m));
    opt.captionText = $('photoCap').value; $('photoCap').disabled = !opt.caption;
    remember(); refresh();
  }
  async function refresh(){ const c = await render(); if (!c) return; out = c; const p = $('photoPrev');
    p.width = c.width; p.height = c.height; p.getContext('2d').drawImage(c, 0, 0);
    $('photoSize').textContent = `${c.width} x ${c.height} px`; }
  const blob = () => new Promise(res => out.toBlob(res, 'image/png'));
  async function savePNG(){ if (!out) return; const u = URL.createObjectURL(await blob()), a = document.createElement('a');
    a.download = fileName(); a.href = u; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); $('photoSt').textContent = 'Saved ' + fileName(); }
  async function copyPNG(){ try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })]); $('photoSt').textContent = 'Copied to the clipboard'; }
    catch { $('photoSt').textContent = 'This browser would not copy the picture. Use Save PNG instead.'; } }
  const focusables = () => [...dlg.querySelectorAll('button,input')].filter(e => !e.disabled && !e.hidden && e.offsetParent !== null);
  // while the panel is open the viewer's shortcut keys stay quiet; Tab cycles inside the panel and Esc closes it
  window.addEventListener('keydown', e => { if (!dlg || !dlg.open) return; e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return; const f = focusables(), n = f.indexOf(document.activeElement);
    if (e.shiftKey && n <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && n === f.length - 1) { e.preventDefault(); f[0].focus(); } }, true);
  function close(){ if (dlg && dlg.open) dlg.close(); const s = $('save'); if (s) s.focus(); }

  // called by slide.html's Save button; returns true when the panel took over
  function open(){ if (!osd) return true;
    const src = osd.drawer.canvas; snap = document.createElement('canvas'); snap.width = src.width; snap.height = src.height;
    snap.getContext('2d').drawImage(src, 0, 0); k = src.width / $('osd').clientWidth;
    if (!dlg) build(); loadChoices(); syncControls(); $('photoSt').textContent = ''; dlg.showModal();
    dlg.querySelector('[data-o="labels"]').focus(); refresh(); return true; }

  return { open, close, render, get canvas(){ return out; } };
})();
