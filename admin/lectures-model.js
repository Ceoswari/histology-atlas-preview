// Lecture calendar model (admin/lectures.html, #121): no page access here, only the rules the calendar follows.
// A card is one atlas_lectures row: { id (null until saved), key, week, day (1 Mon .. 5 Fri, null = unscheduled tray),
// type, release ('inherit' | 'released' | 'held'), number, title, pos (place in its column), orig (the row as loaded) }.
// Day, type and release live in atlas_lectures.extra; the week switch and dates live in atlas_weeks
// (supabase/migrations/20261214120000_atlas_lecture_calendar.sql). A week without a row counts as released.
Admin.calModel = (() => {
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const TYPES = [['lecture', 'Lecture'], ['lab', 'Lab'], ['workshop', 'Workshop'], ['review', 'Review'], ['exam', 'Exam'], ['holiday', 'Holiday or break']];
  const RELEASE = [['inherit', 'Follow the week'], ['released', 'Released (even if the week is not)'], ['held', 'Held (even if the week is released)']];
  const PREFIX = { lab: 'LAB', workshop: 'WS', review: 'REV', exam: 'EXAM', holiday: 'BREAK' };
  const typeWord = t => (TYPES.find(x => x[0] === t) || TYPES[0])[1];
  const parse = s => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(s + 'T00:00:00Z') : null);
  const plus = (d, n) => new Date(d.getTime() + n * 864e5);
  const md = d => `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  const iso = d => d.toISOString().slice(0, 10);

  // "Week 2 (11/23-11/27)" from the Monday, or the label faculty typed, or "Week 2"
  function weekLabel(n, w){
    if (n == null) return 'No week';
    if (w && w.label) return w.label;
    const d = parse(w && w.start_date);
    return d ? `Week ${n} (${md(d)}-${md(plus(d, 4))})` : `Week ${n}`;
  }
  const dayDate = (w, day) => { const d = parse(w && w.start_date); return d ? md(plus(d, day - 1)) : ''; };
  // the Monday of the week holding a date (dates typed on a Wednesday still start the week on Monday)
  const monday = s => { const d = parse(s); if (!d) return ''; const k = (d.getUTCDay() + 6) % 7; return iso(plus(d, -k)); };

  let seq = 0;
  function fromRow(l){
    const x = l.extra && typeof l.extra === 'object' && !Array.isArray(l.extra) ? l.extra : {};
    return { id: l.id, key: l.id || 'n' + (++seq), week: l.week == null ? null : +l.week, day: [1, 2, 3, 4, 5].includes(+x.day) ? +x.day : null,
      type: TYPES.some(t => t[0] === x.type) ? x.type : 'lecture', release: ['released', 'held'].includes(x.release) ? x.release : 'inherit',
      number: l.number || '', title: l.title || '', pos: l.sort || 0, orig: l.id ? l : null };
  }
  const blank = (week, day, type, number) => ({ ...fromRow({ id: null, week, number, title: '', extra: { day, type } }), key: 'n' + (++seq) });

  // what students get: 'released', 'draft' (the week is not released) or 'held'
  function state(c, weeks){
    if (c.release === 'released') return 'released';
    if (c.release === 'held') return 'held';
    const w = weeks[c.week];
    return !w || w.released ? 'released' : 'draft';
  }
  const STATE_WORD = { released: 'Released', draft: 'Draft', held: 'Held' };

  // the extra to store: whatever was there, with the calendar keys set (release only once the migration is in)
  function extraOf(c, withRelease){
    const o = c.orig && c.orig.extra && typeof c.orig.extra === 'object' && !Array.isArray(c.orig.extra) ? c.orig.extra : {};
    const x = Object.assign({}, o);
    if (c.day) x.day = c.day; else delete x.day;
    if (c.type !== 'lecture') x.type = c.type; else delete x.type;
    if (withRelease) { if (c.release !== 'inherit') x.release = c.release; else delete x.release; }
    return Object.keys(x).length ? x : null;
  }
  const sameJson = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);

  // the order students see in the By lecture list: week (no week last), Mon..Fri, the tray, then place in the column
  const order = cards => cards.slice().sort((a, b) => ((a.week == null ? 1e6 : a.week) - (b.week == null ? 1e6 : b.week))
    || ((a.day || 6) - (b.day || 6)) || (a.pos - b.pos));

  // a free number for a new card: lectures count up from the highest plain number, other types get a short prefix
  function nextNumber(cards, type){
    const used = new Set(cards.map(c => c.number));
    if (type === 'lecture') {
      const top = cards.reduce((m, c) => { const k = /^(\d+)/.exec(c.number); return k ? Math.max(m, +k[1]) : m; }, 0);
      let n = top + 1; while (used.has(String(n).padStart(2, '0'))) n++;
      return String(n).padStart(2, '0');
    }
    let n = 1; while (used.has(PREFIX[type] + n)) n++;
    return PREFIX[type] + n;
  }

  // renumbers in an order that never lands on a number still in use; null when two cards swap numbers
  function renumberPlan(cards){
    const todo = cards.filter(c => c.id && c.orig && c.number !== c.orig.number), plan = [];
    const taken = new Set(cards.filter(c => c.id && c.orig).map(c => c.orig.number));
    while (todo.length) {
      const i = todo.findIndex(c => !taken.has(c.number));
      if (i < 0) return null;
      const c = todo.splice(i, 1)[0]; taken.delete(c.orig.number); taken.add(c.number); plan.push(c);
    }
    return plan;
  }

  // lecture rows (with extra) grouped as the calendar shows them: [{ week, label, cards }] in week order, holidays left
  // out, cards in day then column order; lectures with no week last, under "Unscheduled"
  function groups(rows, weeks){
    const cs = order(rows.map(fromRow).filter(c => c.type !== 'holiday')), out = [];
    for (const c of cs) {
      let g = out[out.length - 1];
      if (!g || g.week !== c.week) out.push(g = { week: c.week, label: c.week == null ? 'Unscheduled' : weekLabel(c.week, weeks[c.week]), cards: [] });
      g.cards.push(c);
    }
    return out;
  }

  return { groups, DAYS, TYPES, RELEASE, typeWord, weekLabel, dayDate, monday, fromRow, blank, state, STATE_WORD, extraOf, sameJson, order, nextNumber, renumberPlan };
})();
