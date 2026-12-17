// Arrange (faculty, Thirth, Dec 17, 2026): the student tree itself, with draggable pills. Underneath, the tree is kept as one
// flat list of rows (section names and structures with a depth), the model sortable-tree libraries such as dnd-kit use;
// a drop becomes a move in that list. A structure's own structures move with it; a section moves with everything in it.
// Writes region.parent and region.group, then reorders the regions, so the tree students see follows the arranger exactly.
// Loaded by slide.html; uses its globals at call time (R, sel, scol, exs, esc, effGroup, pick, nearestSpot, addStructure,
// deleteStructure, markDirty, edited, refreshAll, update, renderPage, drawOutline, hoverI, icons).
window.Arrange = (() => {
  const IND = 20;                 // one level of nesting, in pixels
  let pending = [], clickT = 0;               // new sections with nothing in them yet (kept until used; students never see an empty one)
  const low = s => String(s || '').trim().toLowerCase();

  function rows(){
    const G = R.map(r => effGroup(r)), out = [], seen = new Set(), secs = [];
    G.forEach(g => { if (g && !secs.some(s => low(s) === low(g))) secs.push(g); });
    pending = pending.filter(p => !secs.some(s => low(s) === low(p))); secs.push(...pending);
    const gk = k => low(G[k]);
    const kids = i => R.map((r, k) => k).filter(k => R[k].parent === R[i].id && k !== i && gk(k) === gk(i));
    const tops = key => R.map((r, k) => k).filter(k => { if (gk(k) !== key) return false; const p = R.findIndex(x => x.id === R[k].parent); return p < 0 || p === k || gk(p) !== key; });
    const walk = (i, d) => { if (seen.has(i)) return; seen.add(i); out.push({ t: 's', i, d }); kids(i).forEach(k => walk(k, d + 1)); };
    tops('').forEach(k => walk(k, 0));
    secs.forEach(s => { out.push({ t: 'g', name: s, d: 0 }); tops(low(s)).forEach(k => walk(k, 1)); });
    R.forEach((r, k) => { if (!seen.has(k)) walk(k, G[k] ? 1 : 0); });   // anything a broken parent loop left out
    return out;
  }
  // the end (exclusive) of row k's block: a structure takes its deeper rows, a section takes everything up to the next section
  function blockEnd(L, k){ let e = k + 1;
    if (L[k].t === 'g') { while (e < L.length && L[e].t !== 'g') e++; }
    else while (e < L.length && L[e].t === 's' && L[e].d > L[k].d) e++;
    return e; }

  // write the list back into the regions: parent from the depth, group from the section above, order from the list
  function apply(L, movedLabel){
    const selId = sel != null && R[sel] ? R[sel].id : null, before = new Map(R.map(r => [r.id, (r.parent || '') + '|' + (r.group || '')]));
    let sec = ''; const stack = [], order = [], empty = [];
    L.forEach((row, k) => {
      if (row.t === 'g') { sec = row.name; stack.length = 0; if (!L[k + 1] || L[k + 1].t === 'g') empty.push(row.name); return; }
      const r = R[row.i], base = sec ? 1 : 0, rd = Math.max(0, Math.min(row.d - base, stack.length));
      const par = rd > 0 ? stack[rd - 1] : null;
      if (par) r.parent = par.id; else delete r.parent;
      if (sec) r.group = sec; else delete r.group;
      stack.length = rd; stack.push(r); order.push(r); });
    R.forEach(r => { if (!order.includes(r)) order.push(r); });
    R.splice(0, R.length, ...order); pending = empty;
    sel = selId ? R.findIndex(r => r.id === selId) : null; if (sel < 0) sel = null;
    R.forEach(r => { if (before.get(r.id) !== (r.parent || '') + '|' + (r.group || '')) edited.add(r.id); });
    markDirty(); refreshAll(); update();
    if (movedLabel && typeof setSt === 'function') setSt(`Moved "${movedLabel}". Students see the tree in this order.`);
  }

  // ---- the arranger IS the tree (Thirth, Dec 17, 2026): the same top-down tree students see. Dragging is live: the pill
  // lifts and follows the pointer, and the tree rearranges around it as you move, the other pills sliding to their new places
  // (FLIP animation: measure, re-lay out, animate from the old place to the new). Over a pill's top or bottom edge = before or
  // after it; over its middle = inside it; over a section = into that section; over the slide name = out of every section.
  // Sections move sideways among each other.
  const keyOf = x => x.t === 'g' ? 'g:' + low(x.name) : 's:' + R[x.i].id;
  function treeInner(L, ph){
    ph = ph || new Set();
    const secIdx = L.map((x, q) => q).filter(q => L[q].t === 'g'), first = secIdx.length ? secIdx[0] : L.length;
    const acts = (k, it) => it.t === 'g'
      ? `<span class="a-acts"><button data-sadd="${k}" title="Add a structure to this section"><i data-lucide="plus"></i></button><button data-sren="${k}" title="Rename this section"><i data-lucide="pencil"></i></button><button data-sdel="${k}" title="Remove this section (its structures stay)"><i data-lucide="x"></i></button></span>`
      : `<span class="a-acts"><button data-aadd="${it.i}" title="Add a structure inside this one"><i data-lucide="plus"></i></button><button data-aren="${it.i}" title="Rename"><i data-lucide="pencil"></i></button><button data-adel="${it.i}" title="Delete this structure"><i data-lucide="trash-2"></i></button></span>`;
    const pill = k => { const it = L[k], key = keyOf(it), p = ph.has(key) ? ' ph' : '';
      if (it.t === 'g') { const n = blockEnd(L, k) - k - 1;
        return `<div class="nd grp a-node${p}" data-k="${k}" data-key="${esc(key)}" title="Drag sideways to reorder sections. Drop structures here to put them in this section.">${esc(it.name)}<span class="n">${n}</span>${acts(k, it)}</div>`; }
      const r = R[it.i], off = !exs(r).length;
      return `<div class="nd item a-node${it.i === sel ? ' sel' : ''}${off ? ' off' : ''}${p}" data-k="${k}" data-key="${esc(key)}" data-row="${it.i}" style="--tc:${scol(it.i)}" title="${off ? 'Not drawn on the slide yet. ' : ''}Drag to move. Hold it over the middle of another to put it inside.">`
        + `<span class="chip" style="--tc:${scol(it.i)}"></span><span class="lbl" data-rn>${esc(r.label)}</span>${edited.has(r.id) ? '<span class="edm" title="Edited in this browser">&#10003;</span>' : ''}${acts(k, it)}</div>`; };
    const sub = (s, e) => { const out = []; let q = s; while (q < e) { const be = Math.min(blockEnd(L, q), e); const kids = sub(q + 1, be);
      out.push(`<li>${pill(q)}${kids.length ? `<ul class="stack">${kids.join('')}</ul>` : ''}</li>`); q = be; } return out; };
    const loose = sub(0, first), secs = secIdx.map(s => { const kids = sub(s + 1, blockEnd(L, s));
      return `<li>${pill(s)}<ul class="stack">${kids.length ? kids.join('') : `<li><div class="a-empty a-node" data-k="${s}" data-key="${esc(keyOf(L[s]))}#in" data-into="1">Drop structures here</div></li>`}</ul></li>`; });
    const body = [...loose, ...secs], useCols = secIdx.length > 0;
    const root = esc((D.title || 'Slide').split(/[,(]/)[0].trim());
    return `<ul><li${useCols ? '' : ' class="lst"'}><div class="nd root a-node" data-k="-1" data-key="root" title="Drop a structure here to take it out of every section">${root}</div>`
      + (body.length ? `<ul class="${useCols ? 'cols' : 'stack'}">${body.join('')}</ul>` : '') + `</li></ul>`;
  }
  function html(){
    return `<div class="arr-tools"><button class="btn" data-ar="sec" title="Add a section name, such as Organization, Structures or Cells"><i data-lucide="heading"></i>Section</button>`
      + `<button class="btn" data-ar="str" title="Add a structure"><i data-lucide="plus"></i>Structure</button><span class="arr-hint">Drag a pill to move it. Hold it over the middle of another to put it inside. Double-click to rename.</span></div>`
      + `<div class="vtwrap arrwrap"><div class="vt arrtree" id="vt">${treeInner(rows())}</div></div>`;
  }

  function rename(el, cur, done){
    const box = document.createElement('input'); box.value = cur; box.className = 'arr-rename'; box.setAttribute('aria-label', 'New name');
    box.size = Math.max(6, cur.length); el.replaceWith(box); box.focus(); box.select(); let closed = false;
    const fin = keep => { if (closed) return; closed = true; const v = box.value.trim(); if (keep && v && v !== cur) done(v); else renderPage(); };
    box.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); fin(true); } if (e.key === 'Escape') { e.preventDefault(); fin(false); } };
    box.onblur = () => fin(true); box.onpointerdown = e => e.stopPropagation(); box.onclick = e => e.stopPropagation();
  }
  const renameStruct = (el, i) => rename(el, R[i].label, v => { const old = R[i].label; R[i].label = v; edited.add(R[i].id); markDirty(); refreshAll(); setSt(`Renamed "${old}" to "${v}"`); });
  const renameSection = (el, name) => rename(el, name, v => { R.forEach(r => { if (low(r.group) === low(name)) { r.group = v; edited.add(r.id); } });
    pending = pending.map(p => low(p) === low(name) ? v : p); markDirty(); refreshAll(); setSt(`Renamed the section "${name}" to "${v}"`); });

  // where a drop lands, worked out on the list without the dragged block (rest)
  function moveTo(L, k, tg){
    const end = blockEnd(L, k), it = L[k];
    if (tg.k >= k && tg.k < end) return null;                                   // into itself
    const restIdx = L.map((x, q) => q).filter(q => q < k || q >= end), rest = restIdx.map(q => L[q]), rt = restIdx.indexOf(tg.k);
    const firstSec = rest.findIndex(x => x.t === 'g');
    let pos, depth = 0;
    if (it.t === 'g') { if (tg.k < 0 || L[tg.k].t !== 'g') return null; pos = tg.z === 'before' ? rt : blockEnd(rest, rt); }
    else if (tg.k < 0) { pos = firstSec < 0 ? rest.length : firstSec; depth = 0; }
    else if (L[tg.k].t === 'g') { pos = rt + 1; depth = 1; }
    else if (tg.z === 'in') { pos = blockEnd(rest, rt); depth = rest[rt].d + 1; }
    else if (tg.z === 'before') { pos = rt; depth = rest[rt].d; }
    else { pos = blockEnd(rest, rt); depth = rest[rt].d; }
    const shift = it.t === 's' ? depth - it.d : 0, moved = L.slice(k, end).map(x => x.t === 's' ? { t: 's', i: x.i, d: x.d + shift } : x);
    const out = [...rest.slice(0, pos), ...moved, ...rest.slice(pos)];
    return out.every((x, q) => x === L[q] || (x.t === 's' && L[q].t === 's' && x.i === L[q].i && x.d === L[q].d)) ? null : out;
  }

  function wire(b){
    const vt = b.querySelector('.arrtree'); if (!vt) return;
    const L = rows(), wrap = b.querySelector('.arrwrap'), idx = new Map(L.map((x, q) => [keyOf(x), q]));
    b.querySelector('[data-ar="sec"]').onclick = () => { const n = (prompt('Section name (for example Organization, Structures or Cells):') || '').trim(); if (!n) return;
      if (!rows().some(r => r.t === 'g' && low(r.name) === low(n))) pending.push(n); renderPage(); setSt(`Added the section "${n}". Drag structures into it.`); };
    b.querySelector('[data-ar="str"]').onclick = () => addStructure();
    vt.querySelectorAll('[data-sadd]').forEach(x => x.onclick = e => { e.stopPropagation(); const name = L[+x.dataset.sadd].name, n0 = R.length; addStructure();
      if (R.length > n0) { R[R.length - 1].group = name; markDirty(); refreshAll(); } });
    vt.querySelectorAll('[data-sren]').forEach(x => x.onclick = e => { e.stopPropagation(); const nd = x.closest('.a-node'); const t = document.createElement('span'); nd.firstChild.replaceWith(t); renameSection(t, L[+x.dataset.sren].name); });
    vt.querySelectorAll('[data-sdel]').forEach(x => x.onclick = e => { e.stopPropagation(); const name = L[+x.dataset.sdel].name;
      if (!confirm(`Remove the section "${name}"? Its structures stay; they just move out of the section.`)) return;
      R.forEach(r => { if (low(r.group) === low(name)) { delete r.group; edited.add(r.id); } }); pending = pending.filter(p => low(p) !== low(name)); markDirty(); refreshAll(); });
    vt.querySelectorAll('[data-aadd]').forEach(x => x.onclick = e => { e.stopPropagation(); addStructure(R[+x.dataset.aadd].id); });
    vt.querySelectorAll('[data-aren]').forEach(x => x.onclick = e => { e.stopPropagation(); renameStruct(x.closest('.a-node').querySelector('[data-rn]'), +x.dataset.aren); });
    vt.querySelectorAll('[data-adel]').forEach(x => x.onclick = e => { e.stopPropagation(); sel = +x.dataset.adel; deleteStructure(); });
    vt.querySelectorAll('.a-node').forEach(nd => { const k = +nd.dataset.k;
      nd.ondblclick = e => { clearTimeout(clickT); if (e.target.closest('button') || k < 0 || nd.dataset.into) return;
        if (L[k].t === 'g') { const t = document.createElement('span'); nd.firstChild.replaceWith(t); renameSection(t, L[k].name); } else renameStruct(nd.querySelector('[data-rn]'), L[k].i); };
      nd.onmouseenter = () => { if (drag || k < 0 || nd.dataset.into) return; hoverI = L[k].t === 's' ? L[k].i : L.slice(k + 1, blockEnd(L, k)).map(x => x.i).filter(i => exs(R[i]).length); drawOutline(); };
      nd.onmouseleave = () => { if (drag) return; hoverI = null; drawOutline(); };
      if (k >= 0 && !nd.dataset.into) nd.onpointerdown = e => { if (e.button !== 0 || e.target.closest('button, input')) return; e.stopPropagation(); start(e, k, nd); }; });

    let drag = null;
    const K = () => +(vt.style.zoom || 1);
    // measure every pill where the layout puts it (no transforms), for hit tests and as the "last" of FLIP
    function measure(){ const out = new Map(); vt.querySelectorAll('.a-node').forEach(n => { const t = n.style.transform; n.style.transform = 'none';
      out.set(n, n.getBoundingClientRect()); n.style.transform = t; }); return out; }
    // draw the tree for rows Lp, the moving block as placeholders, and slide every pill from where it was to where it is now
    function relayout(Lp){
      const before = new Map(); vt.querySelectorAll('.a-node').forEach(n => before.set(n.dataset.key, n.getBoundingClientRect()));
      vt.innerHTML = treeInner(Lp, drag.block); icons();
      const after = measure(), k = K(); drag.rects = [];
      after.forEach((a, n) => { drag.rects.push({ n, key: n.dataset.key, a, ph: n.classList.contains('ph') });
        const b0 = before.get(n.dataset.key);
        if (!b0) { n.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' }); return; }
        const dx = (b0.left - a.left) / k, dy = (b0.top - a.top) / k; if (Math.abs(dx) < .5 && Math.abs(dy) < .5) return;
        n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }); });
      vt.querySelectorAll('ul').forEach(u => u.animate([{ opacity: .35 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' }));   // branch lines fade into their new shape
      drag.sx = wrap.scrollLeft; drag.sy = wrap.scrollTop; drag.rx = drag.cx; drag.ry = drag.cy;
    }
    function start(e, k, nd){
      drag = { k, nd, x0: e.clientX, y0: e.clientY, cx: e.clientX, cy: e.clientY, live: false, tgKey: '', out: null };
      const move = ev => { if (!drag) return; drag.cx = ev.clientX; drag.cy = ev.clientY;
        if (!drag.live) { if (Math.hypot(drag.cx - drag.x0, drag.cy - drag.y0) < 5) return; begin(); }
        follow(); target(); };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('keydown', esc1, true);
        if (!drag) return; const d = drag; cancelAnimationFrame(d.raf); finish(d, false); };
      const esc1 = ev => { if (ev.key === 'Escape' && drag) { ev.preventDefault(); ev.stopPropagation(); const d = drag; cancelAnimationFrame(d.raf); finish(d, true); } };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('keydown', esc1, true);
    }
    function begin(){
      drag.live = true; hoverI = null; drawOutline(); document.body.classList.add('arr-dragging');
      const it = L[drag.k], end = blockEnd(L, drag.k), r = drag.nd.getBoundingClientRect(), k = K();
      drag.block = new Set(L.slice(drag.k, end).map(keyOf)); drag.key = keyOf(it);
      const f = drag.nd.cloneNode(true); f.querySelectorAll('.a-acts').forEach(x => x.remove()); f.classList.add('arr-float'); f.classList.remove('sel');
      const n = end - drag.k - 1; if (n) f.insertAdjacentHTML('beforeend', `<span class="arr-badge">+${n}</span>`);
      f.style.width = (r.width / k) + 'px'; drag.ox = drag.x0 - r.left; drag.oy = drag.y0 - r.top; drag.k0 = k;
      document.body.append(f); drag.float = f; follow();
      f.animate([{ transform: `scale(${k})` }, { transform: `scale(${k * 1.06}) rotate(-2deg)` }], { duration: 140, easing: 'ease-out', fill: 'forwards' });
      relayout(L);                                                              // the picked-up pill leaves a soft placeholder behind
      const tick = () => { if (!drag) return; const wr = wrap.getBoundingClientRect(), E = 30;   // scroll the tree near its edges
        if (drag.cy < wr.top + E) wrap.scrollTop -= 8; else if (drag.cy > wr.bottom - E) wrap.scrollTop += 8;
        if (drag.cx < wr.left + E) wrap.scrollLeft -= 8; else if (drag.cx > wr.right - E) wrap.scrollLeft += 8;
        drag.raf = requestAnimationFrame(tick); };
      drag.raf = requestAnimationFrame(tick);
    }
    function follow(){ if (!drag || !drag.float) return; drag.float.style.left = (drag.cx - drag.ox) + 'px'; drag.float.style.top = (drag.cy - drag.oy) + 'px'; }
    function target(){
      if (!drag || !drag.live || !drag.rects) return;
      if (Math.hypot(drag.cx - drag.rx, drag.cy - drag.ry) < 8) return;          // let the last move settle before choosing again
      const sdx = wrap.scrollLeft - drag.sx, sdy = wrap.scrollTop - drag.sy, it = L[drag.k];
      let best = null, bd = 40;
      drag.rects.forEach(o => { if (o.ph) return; const a = { left: o.a.left - sdx, right: o.a.right - sdx, top: o.a.top - sdy, bottom: o.a.bottom - sdy, height: o.a.height, width: o.a.width };
        const dx = Math.max(a.left - drag.cx, 0, drag.cx - a.right), dy = Math.max(a.top - drag.cy, 0, drag.cy - a.bottom), d = Math.hypot(dx, dy);
        if (d < bd) { bd = d; best = { o, a }; } });
      if (!best) return;                                                         // over empty space or the placeholder: stay put
      const key = best.o.key, base = key.replace(/#in$/, ''), q = key === 'root' ? -1 : idx.get(base); if (q === undefined) return;
      let tg;
      if (it.t === 'g') { if (q < 0 || L[q].t !== 'g') return; tg = { k: q, z: drag.cx < best.a.left + best.a.width / 2 ? 'before' : 'after' }; }
      else if (q < 0 || key.endsWith('#in') || L[q].t === 'g') tg = { k: q, z: 'in' };
      else { const f = (drag.cy - best.a.top) / best.a.height; tg = { k: q, z: f < .3 ? 'before' : f > .7 ? 'after' : 'in' }; }
      const tk = tg.k + ':' + tg.z; if (tk === drag.tgKey) return;
      const out = moveTo(L, drag.k, tg); if (out === null && !(tg.k >= 0 && (tg.k < drag.k || tg.k >= blockEnd(L, drag.k)))) return;   // into itself: ignore
      drag.tgKey = tk; drag.out = out; relayout(out || L);
    }
    function finish(d, cancel){
      drag = d;
      if (!d.live) { drag = null; const it = L[d.k]; clearTimeout(clickT); if (it.t === 's' && it.i !== sel) clickT = setTimeout(() => pick(it.i, nearestSpot(it.i)), 230); return; }   // a click: open it below
      const out = cancel ? null : d.out;
      if (cancel && d.out) relayout(L);
      const ph = vt.querySelector('.a-node.ph[data-key="' + CSS.escape(d.key) + '"]'), f = d.float;
      const done = () => { f.remove(); document.body.classList.remove('arr-dragging'); drag = null;
        if (out) apply(out, L[d.k].t === 'g' ? L[d.k].name : R[L[d.k].i].label); else renderPage(); };
      if (!ph) return done();
      const r = ph.getBoundingClientRect();                                      // settle into the spot it will take
      const a = f.animate([{ left: f.style.left, top: f.style.top, transform: `scale(${d.k0 * 1.06}) rotate(-2deg)` }, { left: r.left + 'px', top: r.top + 'px', transform: `scale(${d.k0})` }],
        { duration: 170, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
      a.onfinish = done;
    }
  }

  document.head.insertAdjacentHTML('beforeend', `<style>
    .arr-tools{display:flex;gap:6px;align-items:center;padding:0 14px 4px;flex-wrap:wrap}
    .arr-hint{font:12px/1.3 var(--sans,system-ui);color:var(--ink-muted,#666)}
    .arrtree .a-node{cursor:grab;user-select:none;position:relative;will-change:transform}
    .arrtree .nd.root.a-node{cursor:default}
    .arrtree .a-acts{position:absolute;left:calc(100% - 4px);top:50%;transform:translateY(-50%);display:none;gap:1px;padding:2px;z-index:5;
      background:var(--paper-raised,#fff);border:1px solid var(--rule,#ddd);border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.12)}
    .arrtree .a-node:hover>.a-acts{display:inline-flex}
    body.arr-dragging .arrtree .a-acts{display:none!important}
    .arrtree .a-acts button{border:none;background:none;padding:2px;border-radius:50%;cursor:pointer;color:var(--ink-muted,#666);display:inline-flex}
    .arrtree .a-acts button:hover{background:var(--paper-sunk,#f1eee6);color:var(--ink,#111)}.arrtree .a-acts svg{width:12px;height:12px}
    .arrtree .a-empty{font:italic 11.5px var(--serif,Georgia);color:var(--ink-faint,#999);border:1px dashed var(--rule-strong,#bbb);border-radius:12px;padding:4px 10px;cursor:default}
    .arrtree .a-node.ph{background:var(--accent-tint,#e3ecee)!important;border:1.5px dashed var(--accent,#1f4e5f)!important;box-shadow:none!important;color:transparent!important}
    .arrtree .a-node.ph *{visibility:hidden}
    .arr-float{position:fixed!important;z-index:1000!important;pointer-events:none;transform-origin:0 0;margin:0;cursor:grabbing;font:500 12px var(--sans,system-ui);max-width:none!important;
      box-shadow:0 12px 28px rgba(31,29,26,.28),0 2px 6px rgba(31,29,26,.15)!important;background:var(--paper-raised,#fff)}
    .arr-float .arr-badge{margin-left:4px;font:600 10.5px var(--sans,system-ui);color:#fff;background:var(--accent,#1f4e5f);border-radius:999px;padding:1px 6px}
    .arr-rename{font:inherit;text-transform:none;letter-spacing:0;border:1px solid var(--accent,#1f4e5f);border-radius:4px;padding:0 4px;min-width:0;width:auto}
    body.arr-dragging,body.arr-dragging *{cursor:grabbing!important}
  </style>`);
  return { html, wire, rows, apply, moveTo };
})();
