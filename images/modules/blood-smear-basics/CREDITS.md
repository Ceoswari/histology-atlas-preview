# Blood smear basics: picture credits

- `cell-*.jpg`, `real-cells-lineup.jpg`, `sort-*.jpg`, `check-band-vs-segmented.jpg`: cut from the CMSRU Aperio
  blood smear (`heme-blood-smear-aperio`), internal use. Same cells as the slide's own examples.
- `cartoon-smear.jpg` + `cartoon-smear.hotspots.json`: drawn for the atlas (SVG generator, every cell to scale at 7.5 um = 56 px),
  in the style of the OpenStax Anatomy and Physiology 2e drawings (Figures 18.5, 18.11; CC BY 4.0). Not traced from them.
- `smear-zones.jpg`: smear drawing "Blood Smear Unstained", NIH NIAID BioArt 675 (Ryan Kissinger), public domain
  (https://bioart.niaid.nih.gov/bioart/675); cropped, zone labels added. Close-up panel: CMSRU Aperio blood smear.
  (Caleb, Dec 21, 2026: no Wikipedia or Wikimedia Commons uploads; reputable sources only.)

A picture step whose picture is `images/<name>.jpg` shows hover names when `images/<name>.hotspots.json` sits beside it
(`{"parts": [{"box": [x, y, w, h] as fractions, "label", "text"}]}`), see `wireframe/module-render.js` wireHotspots.

- `cover.jpg`: picture on the Basics page card. Cut from our CMSRU Aperio slides (internal use).
