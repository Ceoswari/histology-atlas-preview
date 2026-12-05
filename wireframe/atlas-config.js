// Where the pages read their data (#82). 'files' reads the JSON in content/ (the default, works with any
// static server); 'supabase' reads the database through wireframe/atlas-data.js.
// Try the database on one page with ?backend=supabase (remembered in this browser; ?backend=files undoes it).
// supabaseKey is the project's publishable (anon) key, which is safe in a page: row level security decides
// what each visitor may read. Never put a service_role or secret key here.
window.ATLAS_CONFIG = { backend: 'files', supabaseUrl: 'https://afhyeyqyvbsytdhbvzes.supabase.co',
  supabaseKey: 'sb_publishable_hQSYc2eTkVQ56s0ElPVhrA_yxToXefl' };
(function () {
  const KEY = 'atlas-backend', ok = v => v === 'files' || v === 'supabase';
  let pick = null;
  try {
    const q = new URLSearchParams(location.search).get('backend');
    if (ok(q)) localStorage.setItem(KEY, q);
    pick = localStorage.getItem(KEY);
  } catch (e) { /* storage blocked: keep the default */ }
  if (ok(pick)) window.ATLAS_CONFIG.backend = pick;
  if (window.ATLAS_FORCE_BACKEND) window.ATLAS_CONFIG.backend = window.ATLAS_FORCE_BACKEND;   // admin pages: always the database
})();
