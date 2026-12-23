// Notes for Claude (Caleb, Dec 20, 2026: "on the faculty side add options on each page for us to put notes in for you").
// Every page a signed-in staff member opens (student pages and admin pages) gets a "Notes for Claude" tab on the right
// edge. A note is saved as a comment on the one task titled "Notes for Claude" (atlas_task_comments, which any staff
// member may write), with the page it was written on, so Claude can read them all in one place and act on each.
// Students never load this file (atlas-data.js and admin.js load it only for staff).
(() => {
  if (window.ClaudeNotes || !window.Atlas || Atlas.backend !== 'supabase' || /[?&]embed=1(&|$)/.test(location.search)) return;
  const TITLE = 'Notes for Claude', E = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const EM = String.fromCharCode(8212);
  const here = () => {   // the page, as a path a person can open again (admin/... or wireframe/...)
    const p = location.pathname.split('/'), f = p.pop() || 'index.html', dir = p.pop() || '';
    return `${dir}/${f}${location.search.replace(/[?&]backend=supabase/, '').replace(/^&/, '?')}${location.hash}`; };
  const pageKey = () => { const p = location.pathname.split('/'), f = p.pop(), dir = p.pop(), q = new URLSearchParams(location.search);
    return `${dir}/${f}?${['slide', 'basics', 'module', 'id', 'system'].filter(k => q.get(k)).map(k => k + '=' + q.get(k)).join('&')}${ctxKey()}`; };
  // Caleb, Dec 21, 2026: a note belongs to the part of the page it is about (one step of a walk-through), not the whole page.
  // A page that has parts sets window.ClaudeNotesContext = () => ({ key: 'step=4', label: 'Step 4: Where to read' }).
  const ctx = () => { try { return window.ClaudeNotesContext ? window.ClaudeNotesContext() : null; } catch (e) { return null; } };
  const ctxKey = () => { const c = ctx(); return c && c.key ? '#' + c.key : ''; };
  const css = `
  #cnTab{position:fixed;right:0;top:46%;z-index:2147483000;writing-mode:vertical-rl;transform:rotate(180deg);background:#1f3a5f;color:#fff;
    border:none;border-radius:0 8px 8px 0;padding:12px 7px;font:600 13px/1 system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25)}
  /* the slide viewer's side panel has its own handle halfway up the right edge: sit just under it (team note, Dec 22, 2026) */
  body:has(#panelTab) #cnTab{top:calc(50% + 64px)}
  #cnTab b{display:inline-block;margin-top:6px;background:#d99a00;color:#111;border-radius:9px;padding:2px 5px;font-size:11px}
  #cnBox{position:fixed;right:14px;bottom:14px;z-index:2147483001;width:min(380px,calc(100vw - 28px));max-height:min(560px,calc(100vh - 28px));
    display:flex;flex-direction:column;background:#fff;color:#111;border:1px solid #cfd6df;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.25);
    font:14px/1.4 system-ui,sans-serif}
  #cnBox[hidden]{display:none}
  #cnBox header{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #e4e8ee}
  #cnBox header h2{font-size:15px;margin:0;flex:1}
  #cnBox header button{border:none;background:none;cursor:pointer;font-size:18px;color:#555}
  #cnBox .cn-sub{padding:6px 12px 0;color:#555;font-size:12px}
  #cnBox .cn-tabs{display:flex;gap:6px;padding:6px 12px}
  #cnBox .cn-tabs button{border:1px solid #cfd6df;background:#f6f8fa;border-radius:12px;padding:2px 10px;font-size:12px;cursor:pointer}
  #cnBox .cn-tabs button.on{background:#1f3a5f;color:#fff;border-color:#1f3a5f}
  #cnList{flex:1;overflow:auto;padding:4px 12px 8px}
  #cnList .n{border-left:3px solid #2563c9;background:#f6f8fa;border-radius:6px;padding:6px 8px;margin:6px 0;white-space:pre-wrap;word-break:break-word}
  #cnList .n.claude{border-left-color:#d99a00;background:#fdf6e6}
  #cnList .n .m{font-size:11px;color:#555;margin-bottom:2px;white-space:normal}
  #cnList .n .m a{color:#1f3a5f}
  #cnList .empty{color:#666;font-size:13px;padding:8px 0}
  #cnBox form{border-top:1px solid #e4e8ee;padding:8px 12px 10px;display:flex;flex-direction:column;gap:6px}
  #cnBox textarea{width:100%;box-sizing:border-box;min-height:70px;resize:vertical;border:1px solid #cfd6df;border-radius:6px;padding:6px 8px;font:inherit}
  #cnBox .row{display:flex;align-items:center;gap:8px}
  #cnBox .row span{flex:1 1 auto;min-width:0;font-size:12px;color:#555}
  #cnBox .row button{flex:0 0 auto;width:auto;background:#1f3a5f;color:#fff;border:none;border-radius:6px;padding:6px 14px;cursor:pointer;font-weight:600}`;
  let task = null, profile = null, all = [], names = {}, view = 'page';

  async function findTask(c){
    const r = await c.from('atlas_tasks').select('id').eq('title', TITLE).order('created_at').limit(1);
    if (r.error) throw r.error; if (r.data && r.data[0]) return r.data[0].id;
    const n = await c.from('atlas_tasks').insert({ title: TITLE, status: 'in_progress', priority: 'normal', created_by: profile.user_id || profile.id,
      details_html: '<p>Notes anyone on the team leaves for Claude from the Notes for Claude tab on any page. Claude reads them, acts on each, and replies here.</p>' }).select('id');
    if (n.error) throw n.error; return n.data[0].id;
  }
  const parse = b => { const m = String(b).match(/^\[page\] (.*?) \| (\S+)\n([\s\S]*)$/); return m ? { title: m[1], url: m[2], text: m[3] } : { title: '', url: '', text: String(b) }; };
  const keyOf = url => { try { const u = new URL(url, location.origin + '/x/'); const q = u.searchParams, parts = u.pathname.split('/'), f = parts.pop(), dir = parts.pop();
    const m = /(?:^#|&)(step=\d+)/.exec(u.hash);
    return `${dir}/${f}?${['slide', 'basics', 'module', 'id', 'system'].filter(k => q.get(k)).map(k => k + '=' + q.get(k)).join('&')}${m ? '#' + m[1] : ''}`; } catch (e) { return ''; } };
  function render(){
    const L = document.getElementById('cnList'); if (!L) return;
    const k = pageKey(), rows = view === 'page' ? all.filter(x => keyOf(parse(x.body).url) === k) : all, c0 = ctx();
    const pb = document.querySelector('#cnBox .cn-tabs button[data-v=page]'); if (pb) pb.textContent = c0 && c0.label ? 'This step' : 'This page';
    const sub = document.querySelector('#cnBox .cn-sub'); if (sub) sub.textContent = c0 && c0.label ? `Notes on ${c0.label}. Claude reads every note and replies here.` : 'What should change on this page? Claude reads every note and replies here.';
    document.querySelectorAll('#cnBox .cn-tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
    L.innerHTML = rows.length ? rows.map(x => { const p = parse(x.body), who = names[x.author] || 'Someone', claude = /^claude\b/i.test(p.text) || /^Claude:/.test(x.body);
      const back = p.url ? (p.url.startsWith('admin/') ? '../' + p.url : '../' + p.url) : '';
      return `<div class="n${claude ? ' claude' : ''}"><div class="m">${E(who)}, ${new Date(x.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}${view === 'all' && p.url ? ` on <a href="${E(back)}">${E(p.title || p.url)}</a>` : ''}</div>${E(p.text)}</div>`; }).join('')
      : `<p class="empty">${view === 'page' ? (c0 && c0.label ? 'No notes on this step yet.' : 'No notes on this page yet.') : 'No notes yet.'} Write what you want changed, and Claude will pick it up.</p>`;
    L.scrollTop = L.scrollHeight;
    const t = document.getElementById('cnCount'); if (t) { const n = all.filter(x => keyOf(parse(x.body).url) === k).length; t.textContent = n || ''; t.hidden = !n; }
  }
  async function load(c){
    const r = await c.from('atlas_task_comments').select('id, author, body, created_at').eq('task_id', task).order('created_at').limit(500);
    if (r.error) throw r.error; all = r.data || [];
    const ids = [...new Set(all.map(x => x.author).filter(Boolean))].filter(id => !names[id]);
    if (ids.length) { const p = await c.from('atlas_profiles').select('user_id, display_name').in('user_id', ids); (p.data || []).forEach(x => { names[x.user_id] = x.display_name; }); }
    render();
  }
  function build(c){
    const st = document.createElement('style'); st.textContent = css; document.head.append(st);
    const tab = document.createElement('button'); tab.id = 'cnTab'; tab.type = 'button'; tab.title = 'Leave a note for Claude about this page';
    tab.innerHTML = 'Notes for Claude<b id="cnCount" hidden></b>'; document.body.append(tab);
    const box = document.createElement('section'); box.id = 'cnBox'; box.hidden = true; box.setAttribute('aria-label', 'Notes for Claude');
    box.innerHTML = `<header><h2>Notes for Claude</h2><button type="button" id="cnClose" aria-label="Close">&times;</button></header>
      <div class="cn-sub">What should change on this page? Claude reads every note and replies here.</div>
      <div class="cn-tabs"><button type="button" data-v="page">This page</button><button type="button" data-v="all">All pages</button></div>
      <div id="cnList"></div>
      <form id="cnForm"><textarea id="cnText" placeholder="e.g. The capsule outline misses the top edge. Or: add a quick check on myelocytes."></textarea>
        <div class="row"><span id="cnMsg">Saved with a link to this page${/s=/.test(location.hash) ? ' and structure' : ''}.</span><button type="submit">Send</button></div></form>`;
    document.body.append(box);
    const open = on => { box.hidden = !on; tab.style.display = on ? 'none' : ''; if (on) { render(); document.getElementById('cnText').focus(); } };
    tab.onclick = () => open(true); document.getElementById('cnClose').onclick = () => open(false);
    addEventListener('atlas:context', () => render());
    box.querySelectorAll('.cn-tabs button').forEach(b => b.onclick = () => { view = b.dataset.v; render(); });
    const msg = document.getElementById('cnMsg'), text = document.getElementById('cnText');
    text.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) document.getElementById('cnForm').requestSubmit(); });
    document.getElementById('cnForm').onsubmit = async e => {
      e.preventDefault(); const v = text.value.trim().split(EM).join(', '); if (!v) return;
      const c0 = ctx(), title = (document.title || '').replace(/\s*\((wireframe|admin)\)$/i, '') + (c0 && c0.label ? ', ' + c0.label : '');
      const body = `[page] ${title.replace(/[|\n]/g, ' ').slice(0, 160)} | ${here()}\n${v}`.slice(0, 4000);
      msg.textContent = 'Sending...';
      const r = await c.from('atlas_task_comments').insert({ task_id: task, author: profile.user_id || profile.id, body });
      if (r.error) { msg.textContent = 'Could not save: ' + r.error.message; return; }
      text.value = ''; msg.textContent = 'Sent. Claude will see it.'; await load(c);
    };
  }
  async function start(){
    try {
      profile = await (Atlas.staff ? Atlas.staff() : Atlas.profile()); if (!profile) return;
      const c = await Atlas.client(); task = await findTask(c); build(c); await load(c);
    } catch (e) { console.warn('Notes for Claude:', e.message || e); }
  }
  window.ClaudeNotes = { start };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
