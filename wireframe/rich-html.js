// Rich module text (#105): the one sanitizer for reading steps, module intros, check explanations and guided sections (#116), used by the student
// renderer (module-render.js) and the module builder. Stored HTML comes from the TipTap editor (admin/rich-editor.js) and is
// cleaned again on every render with DOMPurify (pinned in the page) against an allowlist of tags, classes and styles.
// Without DOMPurify nothing is trusted: the text is shown escaped. Look: wireframe/rich-content.css. Docs: docs/backend.md.
window.AtlasRich = (() => {
  const TAGS = ['p', 'br', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'span', 'mark', 'a', 'ul', 'ol', 'li', 'div',
    'blockquote', 'aside', 'hr', 'figure', 'img', 'figcaption', 'sub', 'sup'];
  const ATTRS = ['href', 'target', 'rel', 'src', 'alt', 'class', 'style', 'data-type', 'data-checked', 'data-kind', 'data-place', 'data-w', 'data-color', 'data-term'];
  const CLASS = /^(rt-(callout|cols|col|fig|credit|caption|term|size-(sm|lg|xl)|place-(left|right|center|full)|w-(s|m|l|pct)))$/;
  const TERM = /^[a-z0-9][a-z0-9-]{0,39}$/;   // a linked term in a guided slide section (#116): <span class="rt-term" data-term="<id>">
  const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+\s*)?\)|inherit)$/i;
  const STYLE = { color: v => COLOR.test(v), 'background-color': v => COLOR.test(v), 'text-align': v => /^(left|center|right|justify)$/.test(v),
    width: (v, el) => el.tagName === 'FIGURE' && /^(100|[1-9]?\d)%$/.test(v) };
  const SRC = /^(https:\/\/|images\/)[^\s<>"']+$/, HREF = /^(https?:\/\/|mailto:|#|[a-z0-9_-]+\.html([?#][^\s<>"']*)?$)/i;
  const KINDS = { note: 'Note', key: 'Key point', clinical: 'Clinical tie-in', lookalike: 'Look-alike' };
  const MAX = 100000;   // characters of stored HTML; atlas__rich_html in the database has the same limit
  let P = null, display = false;
  // one private DOMPurify instance with our hooks (the page's global one stays untouched)
  function purifier(){
    if (P || !window.DOMPurify) return P;
    P = window.DOMPurify(window);
    P.addHook('uponSanitizeAttribute', (el, d) => {
      if (d.attrName === 'class') {
        const keep = d.attrValue.split(/\s+/).filter(c => CLASS.test(c));
        if (keep.length) d.attrValue = keep.join(' '); else d.keepAttr = false;
      } else if (d.attrName === 'style') {
        const keep = d.attrValue.split(';').map(x => x.split(':')).filter(x => x.length === 2).map(([k, v]) => [k.trim().toLowerCase(), v.trim()])
          .filter(([k, v]) => STYLE[k] && STYLE[k](v, el)).map(([k, v]) => `${k}: ${v}`);
        if (keep.length) d.attrValue = keep.join('; '); else d.keepAttr = false;
      } else if (d.attrName === 'src') d.keepAttr = SRC.test(d.attrValue);
      else if (d.attrName === 'href') d.keepAttr = HREF.test(d.attrValue);
      else if (d.attrName === 'data-kind') d.keepAttr = !!KINDS[d.attrValue];
      else if (d.attrName === 'data-term') d.keepAttr = el.tagName === 'SPAN' && TERM.test(d.attrValue);
    });
    P.addHook('afterSanitizeAttributes', el => {
      if (el.tagName === 'A' && /^https?:/i.test(el.getAttribute('href') || '')) { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
      else if (el.tagName === 'A') { el.removeAttribute('target'); el.removeAttribute('rel'); }
      if (el.tagName === 'IMG' && !el.getAttribute('src')) el.remove();
      if (el.tagName === 'IMG' && display && /^images\//.test(el.getAttribute('src'))) el.setAttribute('src', '../' + el.getAttribute('src'));
    });
    return P;
  }
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // clean HTML. opts.display: point images/... at ../images/ (pages one level down, as student pages and admin pages are)
  function sanitize(html, opts){
    const p = purifier(), s = String(html == null ? '' : html);
    if (!p) return s.trim() ? `<p>${esc(toText(s))}</p>` : '';
    display = !!(opts && opts.display);
    try { return p.sanitize(s, { ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ATTRS, ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, KEEP_CONTENT: true }); }
    finally { display = false; }
  }
  // the words in it (for the em dash check, search and "is anything written yet")
  function toText(html){
    const d = new DOMParser().parseFromString(`<body>${String(html || '')}</body>`, 'text/html');
    d.querySelectorAll('script, style').forEach(x => x.remove());
    return (d.body.textContent || '').replace(/\s+/g, ' ').trim();
  }
  // the words as plain paragraphs (blank line between blocks), for module intros on cards and lists
  function toParagraphs(html){
    const d = new DOMParser().parseFromString(`<body>${String(html || '')}</body>`, 'text/html');
    return [...d.body.children].map(b => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n\n');
  }
  const hasImage = html => /<img\b/i.test(String(html || ''));
  const isEmpty = html => !toText(html) && !hasImage(html);
  // pictures in the HTML that still need a credit: [{ src, caption }]
  function missingCredits(html){
    const d = new DOMParser().parseFromString(`<body>${String(html || '')}</body>`, 'text/html');
    const txt = (f, s) => ((f.querySelector(s) || {}).textContent || '').trim();
    return [...d.querySelectorAll('figure')].filter(f => !txt(f, '.rt-credit'))
      .map(f => ({ src: f.querySelector('img') ? f.querySelector('img').getAttribute('src') : '', caption: txt(f, '.rt-caption') }));
  }
  // older plain readings (**bold**, *italic*, blank line = paragraph) as HTML, for the editor and the student page
  const fromText = t => window.Atlas && Atlas.richText ? Atlas.richText(t) : String(t || '').split(/\n\s*\n/).map(p => `<p>${esc(p)}</p>`).join('');
  // what a student reads: sanitized HTML when there is any, else the older text, inside the .rt wrapper
  const body = (html, text) => String(html || '').trim() ? sanitize(html, { display: true }) : fromText(text);
  const render = (html, text) => { const b = body(html, text); return b ? `<div class="rt">${b}</div>` : ''; };
  // the linked term ids in the HTML, in order of first appearance (guided slide sections, #116)
  const termIds = html => [...new Set([...String(html || '').matchAll(/data-term\s*=\s*["']?([a-z0-9][a-z0-9-]{0,39})/g)].map(m => m[1]))];
  return { body, sanitize, toText, toParagraphs, isEmpty, hasImage, missingCredits, fromText, render, termIds, KINDS, MAX, SRC, TERM };
})();
