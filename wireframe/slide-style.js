// Per-structure styling (#37): region.style = { outline, label_bg, label_text, line, width, fill, fill_opacity }
// (content/schema.md). No style, or an empty one, draws exactly the default look. Loaded by slide.html on every page;
// uses its globals at call time (R, sel, scol, markerSVG, drawOutline, buildTags, markDirty, ANNO, aeRestyle, esc).
window.Style = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  // readable on H&E pink and purple, and on the dark theme: no reds, pinks or purples
  const PAL = ['#0b8f8f', '#2563c9', '#2e9e4f', '#d99a00', '#e8711a', '#0fb2d0', '#111111', '#ffffff'];
  const LINES = [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['dash-dot', 'Dash-dot']];
  const of = i => { const s = R[i] && R[i].style; return s && typeof s === 'object' && Object.keys(s).length ? s : null; };
  const shapeOf = ex => ex.marker || (ex.outline ? 'outline' : 'circle');
  const dash = (line, w) => line === 'dashed' ? `${w*2.4} ${w*1.6}` : line === 'dotted' ? `0 ${w*2}` : line === 'dash-dot' ? `${w*2.4} ${w*1.4} 0 ${w*1.4}` : 'none';

  // the marker for example ex of region i: markerSVG untouched when there is no style; o.fill === false leaves out the fill
  function mk(i, ex, ghost, o = {}){
    const st = of(i), m = markerSVG(ex, (st && st.outline) || scol(i), ghost);
    const shape = shapeOf(ex); if (!st || shape === 'arrow') return m;   // arrows take the color only
    const box = document.createElementNS(NS, 'svg'); box.innerHTML = m;
    const g = box.firstElementChild, [halo, line] = g ? g.children : []; if (!halo || !line) return m;
    const w = st.width || (shape === 'line' ? 3.5 : 2.5);
    if (st.width) { line.setAttribute('stroke-width', w); halo.setAttribute('stroke-width', w * 2); }
    if (!ghost && st.line && st.line !== 'solid') { line.setAttribute('stroke-dasharray', dash(st.line, w)); line.setAttribute('stroke-linecap', 'round'); }
    const closed = shape !== 'line' && (halo.tagName !== 'path' || halo.getAttribute('fill-rule'));
    if (o.fill !== false && st.fill && closed) { const f = halo.cloneNode();
      f.setAttribute('fill', st.fill); f.setAttribute('fill-opacity', st.fill_opacity == null ? 0.25 : st.fill_opacity);
      f.setAttribute('stroke', 'none'); f.removeAttribute('stroke-width'); g.insertBefore(f, halo); }
    return box.innerHTML;
  }
  // label colors on the slide's label boxes
  function tag(t, i){ const st = of(i); if (!st || !(st.label_bg || st.label_text)) return;
    t.classList.add('styled'); if (st.label_bg) t.style.background = st.label_bg; if (st.label_text) t.style.color = st.label_text; }
  const label = i => { const st = of(i) || {}; return { bg: st.label_bg || '#fff', text: st.label_text || '#000' }; };
  // Annotorious (faculty editor) style overrides for region i
  function anno(i, on){ const st = of(i); if (!st) return {}; const o = {};
    if (st.outline) o.stroke = st.outline; if (st.width) o.strokeWidth = st.width + (on ? 1 : 0);
    if (st.fill) { o.fill = st.fill; o.fillOpacity = st.fill_opacity == null ? 0.25 : st.fill_opacity; }
    return o; }

  // ---- editor: the Style section of a structure's form ----
  const sw = (k, cur) => PAL.map(c => `<button type="button" class="sw${(cur || '').toLowerCase() === c ? ' on' : ''}" data-sk="${k}" data-sv="${c}" style="--c:${c}" title="${c}" aria-label="${k.replace('_', ' ')} ${c}"></button>`).join('')
    + `<input type="color" data-sc="${k}" value="${cur || '#000000'}" title="Custom color" aria-label="Custom ${k.replace('_', ' ')} color">`;
  function formHTML(r){
    const st = (r.style && typeof r.style === 'object') ? r.style : {}, op = Math.round((st.fill_opacity == null ? 0.25 : st.fill_opacity) * 100);
    return `<details class="stylebox"${Object.keys(st).length ? ' open' : ''}><summary>Style${Object.keys(st).length ? ' (custom)' : ''}</summary>
      <div class="strow"><span>Outline</span>${sw('outline', st.outline)}</div>
      <div class="strow"><span>Label</span>${sw('label_bg', st.label_bg)}</div>
      <div class="strow"><span>Label text</span>${sw('label_text', st.label_text)}</div>
      <div class="strow"><span>Line</span><select data-st="line" aria-label="Line style">${LINES.map(([v, t]) => `<option value="${v}"${(st.line || 'solid') === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
        <label class="stw">Width <input type="range" min="1" max="8" step="0.5" data-st="width" value="${st.width || 2.5}" aria-label="Line width"></label></div>
      <div class="strow"><label><input type="checkbox" data-st="fillOn"${st.fill ? ' checked' : ''}> Fill</label>
        <input type="color" data-st="fill" value="${st.fill || st.outline || scol(sel)}" aria-label="Fill color">
        <label class="stw">Opacity <input type="range" min="5" max="80" step="5" data-st="fill_opacity" value="${op}" aria-label="Fill opacity"> <output>${op}%</output></label></div>
      <button type="button" class="btn" data-st-reset title="Back to the default look">Reset to default</button></details>`;
  }
  function wireForm(b){
    const box = b.querySelector('.eform .stylebox'); if (!box) return;
    const r = () => R[sel];
    const set = (k, v) => { const x = r(); if (!x) return; x.style = Object.assign({}, x.style || {});
      if (v == null) delete x.style[k]; else x.style[k] = v; if (!Object.keys(x.style).length) delete x.style; live(); };
    const live = () => { drawOutline(); buildTags(); if (typeof ANNO === 'function' && ANNO()) aeRestyle(); markDirty();
      const st = r().style || {}; box.querySelectorAll('.sw').forEach(s => s.classList.toggle('on', (st[s.dataset.sk] || '').toLowerCase() === s.dataset.sv));
      box.querySelector('summary').textContent = 'Style' + (r().style ? ' (custom)' : '');
      const fc = box.querySelector('[data-st="fill"]'); if (!st.fill) fc.value = st.outline || scol(sel); };   // fill starts as the outline color
    box.querySelectorAll('.sw').forEach(s => s.onclick = () => set(s.dataset.sk, (r().style || {})[s.dataset.sk] === s.dataset.sv ? null : s.dataset.sv));
    box.querySelectorAll('[data-sc]').forEach(c => c.oninput = () => set(c.dataset.sc, c.value));
    box.querySelector('[data-st="line"]').onchange = e => set('line', e.target.value === 'solid' ? null : e.target.value);
    box.querySelector('[data-st="width"]').oninput = e => set('width', +e.target.value === 2.5 ? null : +e.target.value);
    const fc = box.querySelector('[data-st="fill"]'), fo = box.querySelector('[data-st="fill_opacity"]');
    box.querySelector('[data-st="fillOn"]').onchange = e => { if (e.target.checked) { set('fill', fc.value); set('fill_opacity', +fo.value / 100); } else { set('fill', null); set('fill_opacity', null); } };
    fc.oninput = () => { if (box.querySelector('[data-st="fillOn"]').checked) set('fill', fc.value); };
    fo.oninput = () => { box.querySelector('output').textContent = fo.value + '%'; if (box.querySelector('[data-st="fillOn"]').checked) set('fill_opacity', +fo.value / 100); };
    box.querySelector('[data-st-reset]').onclick = () => { const x = r(); if (!x || !x.style) return; delete x.style; live(); renderPage(); };
  }
  document.head.insertAdjacentHTML('beforeend', `<style>.tag.styled.sel{box-shadow:0 0 0 2px var(--tc,#333)}
    .stylebox{margin:6px 0;font-size:13px}.stylebox summary{cursor:pointer;font-weight:600}
    .stylebox .strow{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:4px 0}.stylebox .strow>span{width:70px;color:#555}
    .stylebox .sw{width:20px;height:20px;padding:0;border:1px solid #888;border-radius:50%;background:var(--c);cursor:pointer}
    .stylebox .sw.on{outline:2px solid #222;outline-offset:1px}.stylebox input[type=color]{width:28px;height:22px;padding:0;border:1px solid #888}
    .stylebox .stw{display:inline-flex;align-items:center;gap:4px;margin-left:6px}.stylebox .stw input[type=range]{width:90px}</style>`);
  return { PAL, of, mk, tag, label, anno, formHTML, wireForm };
})();
