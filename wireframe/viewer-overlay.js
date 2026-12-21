// The full slide viewer inside the page (Caleb, Dec 21, 2026: "is there any way to open full viewer without opening a new
// tab ... that way were not hopping back and forth between tabs"). AtlasOverlay.open(url, { onClose }) lays slide.html over
// the walk-through in a frame (with ?embed=1, so it has no top bar); Close (or Esc outside the frame) returns to the same step.
window.AtlasOverlay = (() => {
  let box = null, onClose = null;
  function close(){ if (!box) return; box.remove(); box = null; document.documentElement.style.overflow = '';
    const f = onClose; onClose = null; if (f) f(); }
  function open(url, o = {}){
    close(); onClose = o.onClose || null;
    const i = url.indexOf('#'), path = i < 0 ? url : url.slice(0, i), hash = i < 0 ? '' : url.slice(i);
    const src = path + (path.includes('?') ? '&' : '?') + 'embed=1' + hash;   // embed goes in the query, before the hash
    box = document.createElement('div'); box.className = 'av-wrap'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', o.title || 'Full slide viewer');
    box.innerHTML = `<div class="av-bar"><b>${(o.title || 'Full slide viewer').replace(/[<&]/g, '')}</b><button type="button" class="btn av-x">Close and go back</button></div>
      <iframe class="av-frame" title="Slide viewer"></iframe>`;
    document.body.append(box); document.documentElement.style.overflow = 'hidden';
    box.querySelector('iframe').src = src;
    box.querySelector('.av-x').onclick = close;
    box.querySelector('.av-x').focus();
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && box) close(); });   // Esc inside the frame stays with the slide (it cancels a trace)
  const st = document.createElement('style');
  st.textContent = `.av-wrap{position:fixed;inset:0;z-index:2147482000;background:rgba(20,24,30,.55);display:flex;flex-direction:column;padding:14px}
    .av-bar{display:flex;align-items:center;gap:12px;background:#fff;border-radius:10px 10px 0 0;padding:8px 12px}
    .av-bar b{flex:1;font:600 15px system-ui,sans-serif}
    .av-frame{flex:1;width:100%;border:none;background:#fff;border-radius:0 0 10px 10px}`;
  document.head.append(st);
  return { open, close, get open_(){ return !!box; } };
})();
