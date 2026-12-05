// Shared top bar. Every page: <script src="nav.js"></script> right after <body>. Change only in a `shared` PR.
// Decided Dec 3, 2026: Home and Basics on every page, search box in the top right corner.
document.body.insertAdjacentHTML('afterbegin',
 '<nav class="topbar"><b>Histology Atlas (wireframe)</b>' +
 '<a href="home.html">Home</a><a href="basics.html">Basics</a>' +

 ['sitemap','system','slide','quiz','module','body'].map(p=>`<a href="${p}.html">${p}</a>`).join('') +
 '<input class="search" type="search" placeholder="Search" aria-label="Search"></nav>');
