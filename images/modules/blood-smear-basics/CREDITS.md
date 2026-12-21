# Blood smear basics: picture credits

- `cell-*.jpg`, `real-cells-lineup.jpg`, `sorting-white-cells.jpg`, `check-band-vs-segmented.jpg`: cut from the CMSRU Aperio
  blood smear (`heme-blood-smear-aperio`), internal use. Same cells as the slide's own examples.
- `cartoon-smear.jpg` + `cartoon-smear.hotspots.json`: drawn for the atlas (SVG generator, every cell to scale at 7.5 um = 56 px),
  in the style of the OpenStax Anatomy and Physiology 2e drawings (Figures 18.5, 18.11; CC BY 4.0). Not traced from them.
- `smear-zones-real.jpg`: smear photo by Coinmac, Wikimedia Commons, "Peripheral blood smear - stained and unstained.jpg",
  CC BY-SA 3.0 (https://commons.wikimedia.org/wiki/File:Peripheral_blood_smear_-_stained_and_unstained.jpg); cropped, zone labels
  added, so this figure is CC BY-SA 3.0. Close-up panel: CMSRU Aperio blood smear.

A picture step whose picture is `images/<name>.jpg` shows hover names when `images/<name>.hotspots.json` sits beside it
(`{"parts": [{"box": [x, y, w, h] as fractions, "label", "text"}]}`), see `wireframe/module-render.js` wireHotspots.
