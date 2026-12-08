// Schedule import for the lecture calendar (#124). Reads a course schedule file in the course-sync shape
// { block, weeks: [{ week, days: [{ date, events: [{ start, end, title, type, professor, room, recording }] }] }] }
// and turns it into calendar cards. Professor, room, times and recordings are ignored. Lunch, self-directed learning
// and other non-teaching rows are skipped. Nothing is stored here: the page previews, then adds to the unsaved calendar.
Admin.calImport = (() => {
  const M = Admin.calModel;
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  // "LAB: : Development of: the Urinary System" -> "Development of the Urinary System"
  function tidy(t){
    let x = clean(t).replace(/^(LAB|Lab)\s*:\s*/, '').replace(/^(:\s*)+/, '').replace(/^Lecture\s*:\s*/i, '');
    x = x.replace(/:\s*:/g, ':').replace(/\b(of|the|and|to|in|for|a|an|on|with|by|at)\s*:\s*/gi, '$1 ').replace(/:\s+(?=[a-z])/g, ' ');
    return clean(x.replace(/[:\s]+$/, ''));
  }
  const pad = n => (/^\d$/.test(n) ? '0' + n : n);
  // "Lecture #11: Title" -> { number: '11', title: 'Title' }; "Lecture #21-22: X" keeps the range
  function lecture(t){
    const m = /^Lecture\s*#?\s*(\d+[A-Za-z]?(?:\s*[-&]\s*\d+[A-Za-z]?)?)\s*:?\s*(.*)$/i.exec(clean(t));
    if (!m) return { number: null, title: tidy(t) };
    return { number: m[1].replace(/\s*[-&]\s*/, '-').split('-').map(pad).join('-'), title: tidy(m[2]) || clean(t) };
  }
  // what a schedule row becomes: a card type, or null to skip it
  function kind(e){
    const t = clean(e.title), ty = String(e.type || '').toLowerCase();
    if (/lunch|wellness/i.test(t) || ty === 'sdl' || /^SDL\b|self-directed/i.test(t)) return null;
    if (ty === 'lecture') return /\breview\b/i.test(t) ? 'review' : 'lecture';
    if (ty === 'lab') return 'lab';
    if (ty === 'exam' || /\bexam\b/i.test(t)) return 'exam';
    if (ty === 'break' || /holiday|no class|recess|\bbreak\b/i.test(t)) return 'holiday';
    if (/^workshop\b/i.test(t)) return 'workshop';
    return null;   // other, clinical, small groups: not lectures
  }
  // academic year from the first date: August onward starts a new year ("2026-27")
  function yearOf(date){
    const d = /^(\d{4})-(\d{2})/.exec(date || ''); if (!d) return '';
    const y = +d[1], start = +d[2] >= 7 ? y : y - 1;
    return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
  }

  // -> { block, year, weeks: { n: start_date }, items: [{ week, day, type, number, title, keep, note }] }; throws on a bad file
  function parse(doc, existing){
    if (!doc || typeof doc !== 'object' || !Array.isArray(doc.weeks)) throw new Error('This is not a schedule file: it needs a "weeks" list.');
    const items = [], weeks = {}, taken = (existing || []).map(c => ({ number: c.number }));
    let first = '';
    for (const w of doc.weeks) {
      const n = parseInt(w && w.week, 10); if (!(n >= 0 && n <= 60)) continue;
      for (const d of (w.days || [])) {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(d && d.date || '') ? d.date : null; if (!date) continue;
        if (!first || date < first) first = date;
        if (!weeks[n]) weeks[n] = M.monday(date);
        const wd = new Date(date + 'T00:00:00Z').getUTCDay(), day = wd >= 1 && wd <= 5 ? wd : null;
        const seen = new Set();
        for (const e of (d.events || [])) {
          const type = kind(e || {}); if (!type) continue;
          let { number, title } = type === 'lecture' || type === 'review' ? lecture(e.title) : { number: null, title: tidy(e.title) };
          if (!title) continue;
          if (seen.has(type + title)) continue;   // one session split over two time slots
          seen.add(type + title);
          const ws = /^Workshop\s*#?\s*(\d+)/i.exec(clean(e.title));
          if (ws) number = 'WS' + ws[1];
          const dupe = number && taken.some(c => c.number === number);
          if (!number || dupe) number = M.nextNumber(taken, type === 'review' ? 'review' : type);
          taken.push({ number });
          items.push({ week: n, day, type, number, title, keep: true, note: dupe ? 'number already used, renumbered' : day ? '' : 'weekend, goes to the tray' });
        }
      }
    }
    if (!items.length) throw new Error('No lectures, labs, exams or breaks found in this file.');
    return { block: clean(doc.block), year: yearOf(first), weeks, items };
  }
  return { parse, tidy, lecture, kind, yearOf };
})();
