// The module builder's live student preview and its Media drawer (#105). The preview is wireframe/module.html?preview=1 in an
// iframe: the same page, renderer (wireframe/module-render.js) and CSS students get. The builder hands it the module as it is
// being edited; it answers with the step a student is on. The pane is resizable (drag the divider, or arrow keys on it),
// can be hidden, and shows a desktop or a phone width (scaled to fit). Size, width and hidden are remembered in this browser.
Admin.preview = (() => {
  const { $ } = Admin, KEY = 'atlas-builder-preview';
  let get = null, onStep = null, ready = false, timer = null, count = 1, step = 0, st = { w: 420, off: false, narrow: false };
  try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { /* fine */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* fine */ } };
  const frame = () => $('pvFrame');
  // o: { get() -> { doc, step } or null, onStep(i) }
  function init(o){
    get = o.get; onStep = o.onStep;
    window.addEventListener('message', e => {
      if (e.origin !== location.origin || !e.data || e.source !== frame().contentWindow) return;
      if (e.data.type === 'atlas-preview-ready') { ready = true; send(); }
      if (e.data.type === 'atlas-preview-step') { step = e.data.step; count = e.data.count; label(); if (onStep) onStep(step); }
    });
    frame().src = '../wireframe/module.html?preview=1&backend=supabase';
    $('pvPrev').onclick = () => go(step - 1); $('pvNext').onclick = () => go(step + 1);
    $('pvDesk').onclick = () => width(false); $('pvNarrow').onclick = () => width(true);
    $('pvHide').onclick = () => collapse(true); $('pvShow').onclick = () => collapse(false);
    divider(); apply(); new ResizeObserver(fit).observe($('pvStage'));
  }
  const label = () => { $('pvStep').textContent = `Step ${step + 1} of ${count}`; $('pvPrev').disabled = step <= 0; $('pvNext').disabled = step >= count - 1; };
  // the module as it is now, soon (typing) or at once (picking a step)
  function update(now){ clearTimeout(timer); timer = setTimeout(send, now ? 0 : 150); }
  function send(){
    if (!ready || !get) return;
    const x = get(); $('pvEmpty').classList.toggle('hidden', !!x); $('pvBox').classList.toggle('hidden', !x);
    $('pvHidden').classList.toggle('hidden', !x || x.doc.visible === true);
    if (x) { step = x.step; frame().contentWindow.postMessage({ type: 'atlas-preview', module: x.doc, step: x.step }, location.origin); }
  }
  function go(i){ i = Math.max(0, Math.min(count - 1, i)); if (onStep) onStep(i, true); update(true); }
  function width(narrow){ st.narrow = narrow; keep(); apply(); }
  function collapse(off){ st.off = off; keep(); apply(); (off ? $('pvShow') : $('pvHide')).focus(); if (!off) update(true); }
  function apply(){
    const ed = $('ed'); ed.style.setProperty('--pvw', st.w + 'px'); ed.classList.toggle('pv-off', !!st.off);
    $('pvShow').classList.toggle('hidden', !st.off);
    $('pvDesk').setAttribute('aria-pressed', String(!st.narrow)); $('pvNarrow').setAttribute('aria-pressed', String(!!st.narrow));
    $('pvBox').classList.toggle('narrow', !!st.narrow); $('pvDiv').setAttribute('aria-valuenow', st.w); fit();
  }
  // the student page at its real width (desktop at least 820 px, phone 390 px), scaled down to fit the pane
  function fit(){
    const stage = $('pvStage'), box = $('pvBox'), f = frame(); if (!stage || !stage.clientWidth) return;
    const W = st.narrow ? 390 : Math.max(820, stage.clientWidth), avail = stage.clientWidth - (st.narrow ? 28 : 0), H = stage.clientHeight - (st.narrow ? 28 : 0);
    const s = Math.min(1, avail / W);
    box.style.width = W * s + 'px'; box.style.height = H + 'px';
    f.style.width = W + 'px'; f.style.height = H / s + 'px'; f.style.transform = `scale(${s})`; box.dataset.scale = s.toFixed(3);
  }
  function divider(){
    const d = $('pvDiv'), ed = $('ed');
    const set = w => { st.w = Math.round(Math.max(320, Math.min(900, w))); apply(); };
    d.addEventListener('pointerdown', e => { e.preventDefault(); d.setPointerCapture(e.pointerId); ed.classList.add('dragging');
      const x0 = e.clientX, w0 = st.w;
      const move = ev => set(w0 + x0 - ev.clientX), up = () => { ed.classList.remove('dragging'); d.removeEventListener('pointermove', move); d.removeEventListener('pointerup', up); keep(); };
      d.addEventListener('pointermove', move); d.addEventListener('pointerup', up); });
    d.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); set(st.w + (e.key === 'ArrowLeft' ? 24 : -24)); keep(); } });
  }
  return { init, update, get state(){ return { ...st, step, count, ready }; } };
})();

// Media drawer: this module's uploaded pictures (bucket atlas-media, modules/<module id>/), to reuse one or upload more.
Admin.media = (() => {
  const { $, esc } = Admin;
  let ctx = null;
  // c: { prefix, insert(url), upload(file) -> Promise<url>, ed }
  async function open(c){
    ctx = c; const dlg = $('media');
    dlg.querySelector('[data-act="close"]').onclick = () => dlg.close();
    $('mediaUp').disabled = !c.ed || !c.prefix; $('mediaUp').onclick = () => $('mediaFile').click();
    $('mediaFile').onchange = async () => { const l = [...$('mediaFile').files]; $('mediaFile').value = '';
      for (const f of l) { Admin.inline($('mediaMsg'), `Uploading ${f.name}...`, ''); try { await ctx.upload(f); Admin.inline($('mediaMsg'), `Uploaded ${f.name}.`, 'ok'); }
        catch (e) { Admin.inline($('mediaMsg'), 'Could not upload: ' + e.message); } }
      list(); };
    if (!dlg.open) dlg.showModal();
    await list();
  }
  async function list(){
    const ul = $('mediaList');
    if (!ctx.prefix) { ul.innerHTML = '<li class="empty">Save this module once, then its pictures can be uploaded and listed here.</li>'; return; }
    ul.innerHTML = '<li class="empty">Loading...</li>';
    try {
      const l = await Atlas.listMedia(ctx.prefix);
      ul.innerHTML = l.length ? l.map(m => `<li><button type="button" data-url="${esc(m.url)}" title="Insert ${esc(m.name)}"><img src="${esc(m.url)}" alt="" loading="lazy">
        <span>${esc(m.name)}</span></button></li>`).join('') : '<li class="empty">No pictures uploaded for this module yet.</li>';
      ul.querySelectorAll('button[data-url]').forEach(b => b.onclick = () => { $('media').close(); ctx.insert(b.dataset.url); });
    } catch (e) { ul.innerHTML = `<li class="empty">Could not list the pictures: ${esc(e.message)}</li>`; }
  }
  return { open };
})();
