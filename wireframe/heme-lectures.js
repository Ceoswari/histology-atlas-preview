// Heme/Onc loaders shared by module.html, quiz.html and check.html. Everything goes through Atlas (atlas-data.js, #82):
// the lecture list is content/heme-onc/lectures.json, the slide list content/heme-onc/index.json (tools/build_index.py, #67).
// loadHemeLectures() gives [week, number, title] rows, the shape the pages used when the list lived here.
window.loadHemeLectures = () => Atlas.listLectures('heme-onc').then(l => l.map(x => [x.week, x.number, x.title]));
window.loadHemeIndex = () => Atlas.listSlides('heme-onc');
window.loadHemeSlides = ids => (ids ? Promise.resolve(ids) : window.loadHemeIndex().then(l => l.map(s => s.id)))
  .then(list => Promise.all(list.map(id => Atlas.getSlide(id, 'heme-onc').catch(() => null))))
  .then(l => l.filter(Boolean));
