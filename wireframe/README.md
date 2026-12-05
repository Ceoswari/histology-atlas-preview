# Wireframe

Clickable, low-fidelity pages: gray boxes for images, short fake or rough text, real layout and navigation.
The point is to agree on what is on each page and how a student moves between them, before any real build.

## Rules
- **One HTML file per page** (`home.html`, `system.html`, `slide.html`, ...), so Caleb and Thirth can each take
  pages without touching the same file. Claim the page's issue first.
- `shell.css` and `nav.js` are shared (look and the top bar). Change them only in a `shared` PR.
- No build step, no frameworks: open the file in a browser. Plain HTML, CSS and a little JS.
- Grayscale only. Color, fonts and polish come after the layout is agreed.
- Placeholder images are gray boxes labeled with what goes there ("H&E, lymph node, 4x").
- Read sample content from `content/heme-onc/slides/*.json` where it helps show the layout; never invent
  medical facts to fill space (use "Write-up goes here").
- Each page ends with a short "Open questions" box listing what the page made us realize we have not decided.

## Pages (one issue each)
home, system, slide (viewer), quiz, module, basics (intro pages), body (3D entry placeholder)

Start with `sitemap.html`: every page and how a student moves between them, plus open questions.
