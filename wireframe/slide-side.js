// The student's side panel on the slide page (Thirth and Caleb, Dec 22, 2026, #182): three tabs, each with the whole panel.
//   Structures: the tree of the slide's structures (studentTree in slide.html), which also opens full screen
//   Write-up: the picked structure, or the slide's summary
//   Pathology: the list of diseases, and the one picked with its picture; a back arrow returns to the list
// Editors keep the tree and the form together (renderSplit in slide.html). Uses slide.html's globals.
window.Side = (() => {
  const KEY = 'histo-side', keep = {}; let view = 'tree', last = null, lastSel = null, disease = null, full = null;
  try { view = localStorage.getItem(KEY) === 'read' ? 'read' : 'tree'; } catch (e) { /* not remembered */ }
  const show = v => { view = v; page = 0; try { localStorage.setItem(KEY, v); } catch (e) { /* not remembered */ } };
  const each = (host, s, f) => host.querySelectorAll(s).forEach(f);

  // ---- Structures: the tree, in the panel or full screen ----
  function tree(host){
    const old = host.querySelector('.vtwrap'), at = old && [old.scrollLeft, old.scrollTop], n = placed().length;
    const tool = (attr, title, icon, text = '') => `<button type="button" class="btn" ${attr} title="${title}"${text ? '' : ` aria-label="${title}"`}>${icon ? `<i data-lucide="${icon}"></i>` : ''}${text}</button>`;
    host.innerHTML = `<div class="tpane"><div class="tvbar">${full ? '' : tool('data-full', 'Open the tree full screen', 'maximize-2', 'Full screen')}
        <span class="zm">${tool('data-tz="-1"', 'Smaller', 'minus')}${tool('data-tz="0"', 'Fit the tree to the space (drag to move it, pinch or Ctrl and scroll to zoom)', '', '<span data-zv>Fit</span>')}${tool('data-tz="1"', 'Bigger', 'plus')}</span>
        ${n ? tool('data-all="show"', 'Outline every structure on the slide', 'eye') + tool('data-all="hide"', 'Hide every outline', 'eye-off') : ''}</div><div class="vtwrap">${studentTree()}</div></div>`;
    const w = host.querySelector('.vtwrap'); icons(); applyTreeZoom(); wireTreeCanvas(w);
    if (at) { w.scrollLeft = at[0]; w.scrollTop = at[1]; } else recenterTree();
    if (fitRO) fitRO.disconnect(); fitRO = new ResizeObserver(() => { if (!tz) applyTreeZoom(); }); fitRO.observe(w);
    // a click outlines a structure, finds it and opens its write-up; a click on one that is outlined switches it off (Thirth, Dec 17, 2026)
    each(host, '.nd.item[data-i]', x => { x.tabIndex = 0; x.setAttribute('role', 'button');
      x.onclick = e => { if (e.target.closest('[data-tog]')) return; const i = +x.dataset.i, id = R[i].id;
        if (markersOn.has(id)) { markersOn.delete(id); labelsOn.delete(id); saveVis(); update(); renderPage(); return; }
        show('read'); lastSel = null; pick(i, nearestSpot(i), false); };
      x.onkeydown = e => { if (e.target === x && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); x.click(); } }; });
    each(host, '[data-tog]', x => x.onclick = e => { e.stopPropagation(); const id = x.dataset.tog; collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id);
      try { localStorage.setItem(CKEY, JSON.stringify([...collapsed])); } catch (err) { /* not remembered */ } renderPage(); });
    const light = (x, v) => { x.onmouseenter = () => { hoverI = v; drawOutline(); }; x.onmouseleave = () => { hoverI = null; drawOutline(); }; };
    each(host, '[data-row]', x => light(x, +x.dataset.row));
    each(host, '[data-grp]', x => light(x, x.dataset.grp ? x.dataset.grp.split(',').map(Number) : null));
    each(host, '[data-all]', x => x.onclick = () => setVis('both', placed(), x.dataset.all === 'show'));
    each(host, '[data-full]', x => x.onclick = open);
    each(host, '[data-tz]', x => { const d = +x.dataset.tz; x.onclick = () => { if (d) return treeZoomAt(treeK() * (d > 0 ? 1.2 : 1 / 1.2));
      tz = 0; try { localStorage.removeItem('histo-tz-' + SID); } catch (e) { /* not remembered */ } applyTreeZoom(); recenterTree(); }; });
  }
  function open(){
    if (full) return; const el = document.createElement('div'), was = tz;
    el.className = 'tf'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Structure tree');
    el.innerHTML = '<div class="tf-body"></div><button type="button" class="btn tf-x"><i data-lucide="minimize-2"></i>Exit full screen</button>';
    // the slide's own shortcuts wait while the tree covers it; Tab stays inside
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
      if (e.key === 'Tab') { const F = [...el.querySelectorAll('button, [tabindex="0"]')].filter(x => x.offsetParent), a = F.indexOf(document.activeElement), n = e.shiftKey ? a - 1 : a + 1;
        if (a < 0 || n < 0 || n >= F.length) { e.preventDefault(); F[n < 0 && a >= 0 ? F.length - 1 : 0].focus(); } }
      if (!el.contains(e.target) || !(e.key === 'Enter' || e.key === ' ')) e.stopPropagation(); };
    document.body.append(el); addEventListener('keydown', key, true); full = { el, key, was, host: el.querySelector('.tf-body') }; tz = 0;
    el.querySelector('.tf-x').onclick = () => close(); $('pageBody').innerHTML = ''; renderPage(); el.querySelector('.tf-x').focus();
  }
  function close(draw = true){
    if (!full) return; const { el, key, was } = full; full = null; removeEventListener('keydown', key, true); el.remove();
    tz = was; try { was ? localStorage.setItem('histo-tz-' + SID, was) : localStorage.removeItem('histo-tz-' + SID); } catch (e) { /* not remembered */ }
    hoverI = null; if (draw) { renderPage(); const b = document.querySelector('[data-full]'); if (b) b.focus(); }
  }

  // ---- Pathology ----
  const src = p => p.image && (p.image.picture || p.image.file) ? '../images/' + (p.image.picture || p.image.file) : '', marked = k => k >= 0 && exs(R[k]).length > 0;
  const diseases = () => `<ul class="pa">${(D.pathology || []).map((p, i) => `<li><button type="button" data-p="${i}">${src(p) ? `<img src="${esc(src(p))}" alt="" loading="lazy">` : '<span class="pa-none"></span>'}<span>${esc(p.title)}</span></button></li>`).join('')}</ul>`;
  function one(){
    const p = D.pathology[disease], im = p.image || {}, k = R.findIndex(r => r.id === p.compare_to), s = src(p);
    return `<button type="button" class="sb-back" data-back><i data-lucide="arrow-left"></i>All pathology</button><h3 class="pa-h">${esc(p.title)}</h3>${s ? `<a class="pa-pic" href="${esc(s)}" target="_blank" rel="noopener" title="Open the full picture"><img src="${esc(s)}" alt="${esc(p.title)}"></a>
        <p class="pa-credit">${esc(im.credit || im.source || '')}${im.license && !String(im.credit || '').includes(im.license) ? ', ' + esc(im.license) : ''}. ${[im.license_url && ['License', im.license_url], im.url && ['Source', im.url]].filter(Boolean).map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`).join(', ')}</p>` : '<p class="empty">No picture for this one yet.</p>'}
      <h4>What to look for</h4><p>${text(p.key_features, 'Write-up goes here.')}</p>${marked(k) ? `<h4>Compare with normal</h4><p><button type="button" class="btn" data-normal="${k}">Find ${esc(R[k].label.toLowerCase())} on this slide</button></p>` : ''}`;
  }
  function openDisease(i){ disease = i; page = 1; renderPage(); }
  // the normal structure it changes: outlined and found on the slide, while the disease stays in the panel
  function normal(k){ const [x, y, w, h] = exs(R[k])[nearestSpot(k) || 0].box; markersOn.add(R[k].id); saveVis(); fitCapped(x, y, w, h, .6); update(); }

  function render(){
    splitting = true; const b = $('pageBody'), P = D.pathology || [], O = D.stains || [];
    if (last) keep[last] = b.scrollTop;
    if (sel !== lastSel) { if (sel != null) show('read'); keep.read = 0; } lastSel = sel;   // whatever opened a structure, its write-up gets the panel
    const now = page === 1 ? 'path' : page === 2 ? 'stain' : view, key = now === 'path' && disease != null ? 'path' + disease : now;
    if (full && now !== 'tree') close(false);
    b.classList.remove('split', 'tree-min'); b.classList.add('side'); b.classList.toggle('side-tree', now === 'tree');
    if (now === 'tree') tree(full ? full.host : b);
    else {
      b.innerHTML = now !== 'path' ? infoHTML() : disease == null ? diseases() : one();
      if (key !== last && now === 'path' && disease != null) keep[key] = 0;
      b.scrollTop = keep[key] || 0;
      each(b, '[data-lab]', x => x.onclick = () => setVis('labels', [x.dataset.lab], !labelsOn.has(x.dataset.lab)));
      each(b, '[data-mkr]', x => x.onclick = () => setVis('markers', [x.dataset.mkr], !markersOn.has(x.dataset.mkr)));
      each(b, '[data-ex]', x => x.onclick = () => stepEx(+x.dataset.ex));
      each(b, '[data-p]', x => x.onclick = () => openDisease(+x.dataset.p));
      each(b, '[data-normal]', x => x.onclick = () => normal(+x.dataset.normal));
      each(b, '[data-back]', x => x.onclick = () => { const i = disease; disease = null; renderPage(); const y = b.querySelector(`[data-p="${i}"]`); if (y) y.focus(); });
      each(b, '[data-tree]', x => x.onclick = () => { show('tree'); renderPage(); });
      each(b, '[data-close]', x => x.onclick = () => { sel = null; pin = null; $('viewSel').value = -1; renderPage(); update(); });
    }
    last = now === 'tree' ? null : key;
    const tabs = [['tree', 'Structures'], ['read', 'Write-up'], ...(P.length ? [['path', `Pathology (${P.length})`]] : []), ...(O.length ? [['stain', `Other stains (${O.length})`]] : [])];
    $('pager').setAttribute('role', 'tablist');
    $('pager').innerHTML = tabs.map(([k, t]) => `<button type="button" role="tab" aria-selected="${k === now}" class="${k === now ? 'on' : ''}" data-side="${k}">${esc(t)}</button>`).join('');
    each($('pager'), '[data-side]', x => x.onclick = () => { const k = x.dataset.side; if (k === 'path') { page = 1; disease = null; } else if (k === 'stain') page = 2; else show(k); renderPage(); });
    icons();
  }
  return { render, show, openDisease };
})();
