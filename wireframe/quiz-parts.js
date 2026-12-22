// Parts shared by the quiz page and the modules (Thirth, Dec 22, 2026):
//   AtlasPicker.mount(el, { label, groups: [{ title, items: [{ href, title, sub, img, alt, on }] }] })
//     one quiet button that opens a panel of pictures and names, instead of a wall of boxes
//   AtlasPicker.cards(items), .rows(items), .table(items, columns)  the same items as a grid of picture cards or as compact rows (the start pages);
//     edit: a data-edit attribute for the staff pencil
//   AtlasAnswers.choices(el, { choices, answer, why, notes, state, onChange })
//     pick until right: a wrong pick says try again and never gives the answer away; the explanation opens under the right
//     answer and folds away. state = { tries: [], done, gave } lives with the caller, so going back redraws the same thing.
//   AtlasAnswers.explain(title, html)  one explanation row on its own (click questions, typed checks)
(() => {
  const E = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const CHEV = '<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const OK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const NO = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7m0-7l-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  // ---- pictures and names ----
  const pic = x => `<span class="pk-img">${x.img ? `<img src="${E(x.img)}" alt="" loading="lazy"${x.alt ? ` data-alt="${E(x.alt)}"` : ''}>` : ''}</span>`;
  document.addEventListener('error', e => { const i = e.target; if (!i.matches || !i.matches('.pk-img img')) return;
    const next = i.dataset.alt; i.dataset.alt = ''; if (next) i.src = next; else i.remove(); }, true);
  const link = (x, cls) => `<a class="${cls}${x.on ? ' on' : ''}" href="${E(x.href)}"${x.edit || ''}${x.on ? ' aria-current="page"' : ''}>${pic(x)}<span class="pk-t"><b>${E(x.title)}</b>${x.sub ? `<span>${E(x.sub)}</span>` : ''}${x.text ? `<span class="pk-d">${E(x.text)}</span>` : ''}</span></a>`;
  const cards = items => `<div class="pk-cards">${items.map(x => link(x, 'pk-card')).join('')}</div>`;
  const rows = items => `<div class="pk-list">${items.map(x => link(x, 'pk-i')).join('')}</div>`;
  // a list with one line per entry: picture and name, a column per cell, small links at the end
  const table = (items, cols) => `<div class="pk-table" role="table" style="--n:${cols.length - 2}"><div class="pk-tr pk-th" role="row">${cols.map(c => `<span role="columnheader">${E(c)}</span>`).join('')}</div>${items.map(x =>
    `<div class="pk-tr" role="row"><span role="cell"><a class="pk-main" href="${E(x.href)}">${pic(x)}<b>${E(x.title)}</b></a></span>${x.cells.map(c => `<span role="cell" class="pk-td">${E(c)}</span>`).join('')}<span role="cell" class="pk-links"${x.edit || ''}>${(x.links || []).map(([h, t]) => `<a href="${E(h)}">${E(t)}</a>`).join('')}</span></div>`).join('')}</div>`;
  function mount(el, o){
    const groups = o.groups.filter(g => g.items.length);
    if (groups.reduce((n, g) => n + g.items.length, 0) < 2) { el.innerHTML = ''; return; }
    el.classList.add('pk');
    el.innerHTML = `<button type="button" class="pk-b" aria-expanded="false" aria-controls="pkPanel">${E(o.label)}${CHEV}</button>
      <div class="pk-panel" id="pkPanel" hidden>${groups.map(g => `<section>${g.title ? `<h3>${E(g.title)}</h3>` : ''}<div class="pk-list">${g.items.map(x => link(x, 'pk-i')).join('')}</div></section>`).join('')}</div>`;
    const b = el.querySelector('.pk-b'), p = el.querySelector('.pk-panel');
    const set = on => { p.hidden = !on; b.setAttribute('aria-expanded', String(on)); };
    b.onclick = () => set(p.hidden);
    document.addEventListener('click', e => { if (!el.contains(e.target)) set(false); });
    el.addEventListener('keydown', e => { if (e.key === 'Escape' && !p.hidden) { set(false); b.focus(); } });
  }
  window.AtlasPicker = { mount, cards, rows, table };

  // ---- answers ----
  let uid = 0;
  const panel = (id, html) => `<div class="an-x" id="${id}"><div class="an-c"><div class="an-in">${html}</div></div></div>`;
  function wireToggle(li, open){
    const b = li.querySelector('.an-b'), x = li.querySelector('.an-x'), c = li.querySelector('.an-c');
    const set = on => { li.classList.toggle('open', on); b.setAttribute('aria-expanded', String(on)); c.inert = !on; };
    b.setAttribute('aria-controls', x.id); b.onclick = () => set(!li.classList.contains('open'));
    set(false); if (open) requestAnimationFrame(() => requestAnimationFrame(() => set(true)));   // two frames, so it slides open
    if (open) setTimeout(() => { if (li.isConnected && !b.dataset.seen) { b.dataset.seen = '1'; set(true); } }, 120);   // a background tab gets no frames
  }
  function explain(title, html){
    const ul = document.createElement('ul'); ul.className = 'ans';
    ul.innerHTML = `<li class="an yes"><button type="button" class="an-b"><span class="an-k">${OK}</span><span class="an-t">${E(title)}</span>${CHEV}</button>${panel('an' + ++uid, html)}</li>`;
    wireToggle(ul.firstElementChild, true); return ul;
  }
  function choices(el, o){
    const S = o.state, notes = o.notes || {};
    el.innerHTML = `<ul class="ans">${o.choices.map((c, i) => `<li class="an" data-c="${E(c)}"><button type="button" class="an-b"><span class="an-k">${String.fromCharCode(65 + i)}</span><span class="an-t">${E(c)}</span></button></li>`).join('')}</ul>
      <div class="an-say" aria-live="polite"></div>`;
    const lis = [...el.querySelectorAll('.an')], say = el.querySelector('.an-say');
    const wrong = li => { li.classList.add('no'); li.querySelector('.an-k').innerHTML = NO; li.querySelector('.an-b').disabled = true; };
    function tryAgain(){
      say.innerHTML = '<span><b>Not quite.</b> Try again.</span><button type="button" class="btn quiet sm">Show answer</button>';
      say.querySelector('button').onclick = () => { S.gave = S.done = true; finish(true); if (o.onChange) o.onChange(S); };
    }
    function finish(animate){
      say.innerHTML = S.gave ? '' : `<span class="an-good"><b>Correct${S.tries.length ? ', you got there' : ''}.</b></span>`;
      lis.forEach(li => { const c = li.dataset.c, yes = c === o.answer, html = yes ? o.why : notes[c], b = li.querySelector('.an-b');
        if (yes) { li.classList.add('yes'); li.querySelector('.an-k').innerHTML = OK; }
        li.classList.add('locked');
        if (!html) { b.disabled = true; return; }
        b.disabled = false; b.insertAdjacentHTML('beforeend', CHEV); li.insertAdjacentHTML('beforeend', panel('an' + ++uid, html));
        wireToggle(li, yes); if (yes && !animate) { b.dataset.seen = '1'; } });
    }
    lis.forEach(li => { li.querySelector('.an-b').onclick = () => {
      if (S.done) return; const c = li.dataset.c;
      if (c === o.answer) { S.done = true; finish(true); } else { S.tries.push(c); wrong(li); tryAgain(); }
      if (o.onChange) o.onChange(S); }; });
    lis.filter(li => S.tries.includes(li.dataset.c)).forEach(wrong);
    if (S.done) finish(false); else if (S.tries.length) tryAgain();
  }
  window.AtlasAnswers = { choices, explain, fresh: () => ({ tries: [], done: false, gave: false }) };
})();
