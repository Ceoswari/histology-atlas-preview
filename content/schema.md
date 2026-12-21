# Slide file format

One JSON file per slide: `content/<system>/slides/<slide-id>.json`. `slide-id` is lowercase-kebab and
starts with the system prefix (`heme-`). `tools/validate.py` enforces this file.

```json
{
  "id": "heme-blood-smear-normal",
  "system": "heme-onc",
  "title": "Peripheral blood smear, normal",
  "lectures": ["04", "10"],
  "stain": "Wright-Giemsa",
  "status": "draft",              // stub | draft | reviewed | released
  "owner": "Ceoswari",            // GitHub login of whoever last claimed it
  "reviewed_by": [],              // people (not Claudes) who checked the medicine
  "image": {
    "file": null,                 // path under images/ once we have a licensed image
    "source": null,               // who made it (e.g. "Mentor slide box, photographed 2027-01-05")
    "license": null,              // e.g. "CC BY 4.0", "Used with written permission of Dr. X"
    "microns_per_pixel": null,    // for the scale bar; required once file is set
    "objective": null             // e.g. "40x"
  },
  "summary": "2 to 4 sentences: what this tissue is for and the one thing to find first.",
  "regions": [
    {
      "id": "neutrophil",
      "label": "Neutrophil",
      "parent": null,                     // optional: id of the region on this slide that contains this one (null or absent = top level)
      "box": [0.41, 0.22, 0.08, 0.08],   // x, y, w, h as fractions of the image; null until an image exists
      "outline": null,                    // list of [x,y] polygons (fractions) for the cell-outline toggle
      "examples": [                       // optional: more places this structure appears on the slide (View 2 of N ...)
        {"box": [0.70, 0.55, 0.06, 0.06], "outline": null}   // same shape as box/outline; box/outline above is View 1
      ],
      "part_of": "The broader tissue or compartment it belongs to (e.g. granulocytes, myeloid series, white pulp).",
      "identify": "How to recognize it on this slide.",
      "function": "What it does, at lecture depth.",
      "description": "Optional. Longer, textbook-style: what it is and which cells are in it (students open it with a click).",
      "kind": "pathology",                // optional: only "pathology"; leave out for a normal structure
      "pathology_because": "Required when kind is pathology: finishes the sentence 'This is pathology because ...'.",
      "lookalikes": ["band neutrophil"],   // optional
      "style": {"outline": "#2563c9", "line": "dashed", "width": 3, "fill": "#2563c9", "fill_opacity": 0.25}   // optional, see below
    }
  ],
  "pathology": [
    {
      "id": "hypersegmented-neutrophil",
      "title": "Hypersegmented neutrophil (B12 or folate deficiency)",
      "compare_to": "neutrophil",          // a region id on this slide
      "image": null,                       // same shape as the top-level image object
      "key_features": "What differs from normal, and why."
    }
  ],
  "stains": [],                            // other-stain cutouts, same shape as pathology
  "quiz": [
    {
      "type": "identify",                  // identify | mcq | function
      "region": "neutrophil",
      "prompt": "Name the cell at the arrow.",
      "answer": "Neutrophil",
      "why": "One or two sentences."
    }
  ],
  "sources_consulted": ["Junqueira 16e ch. 12 (depth reference only)"]
}
```

JSON has no comments; the `//` notes above are for reading only.

## Styling a region with `style`

Optional, set by faculty in the editor (#37). Leave it out (or `null`) for the default look. Every key is optional:
`outline`, `label_bg`, `label_text` and `fill` are hex colors (`#rrggbb`); `line` is `solid`, `dashed`, `dotted` or
`dash-dot`; `width` is the outline width in screen pixels, 1 to 8; `fill_opacity` is above 0 and at most 1
(default 0.25). `fill` shades inside closed outlines only (circles, boxes, traced outlines; never arrows or lines).
The style applies to every example of the region. The validator checks keys, colors and ranges.

## Nesting regions with `parent`

`parent` builds the nested write-up list in the viewer (for example spleen: `red-pulp` > `splenic-cords`).
It must be the `id` of another region in the same slide, never the region itself, and the chain of
parents must not loop back (a inside b inside a). `null` or leaving it out means a top-level region.
The validator checks all three.

## Longer descriptions and pathology on a region (Dr. Maykovich, Dec 8, 2026)

`description` is the longer write-up behind a "More about it" click: what the structure is and which cells make it up,
at textbook depth (about 120 to 200 words, own words). The short `part_of`, `identify` and `function` stay as they are.

`kind: "pathology"` marks a region that points out pathology on a slide. The slide label reads "Pathology: <label>" and
the write-up opens with "This is pathology because <pathology_because>". Pointing it out with the reason is enough; a full
list of features is not needed. The validator requires `pathology_because` whenever `kind` is set, and allows no other
`kind` value. The older top-level `pathology` list (separate images compared with a normal structure) is unchanged.

## Hidden cell tags: `instances` (Caleb, Dec 17, 2026)

A region may carry `instances`: a list of `[x, y, w, h]` boxes (slide fractions) marking every other copy of that
structure on the slide, with no label and no marker. Pointing at one names the structure; clicking opens its
write-up. Used on the blood smear for every red cell and platelet (`tools/images/tag_smear_cells.py`). Students
never see them drawn until they point.

## Pathology pictures (Caleb, Dec 17, 2026)

A `pathology` (or `stains`) entry's `image` may be a still picture instead of a whole slide:
`{"kind": "picture", "picture": "pathology/<slide>/<id>.jpg", "source": "...", "license": "CC BY-SA 3.0", "credit": "author", "url": "source page"}`.
No `microns_per_pixel` is needed for a picture. The path goes in `picture`, not `file`, because the database requires a micron scale on any image with a `file` (the slide page reads either). Only open licenses (CC0, public domain, CC BY, CC BY-SA; never NC or ND)
or CMSRU Aperio (internal). The slide's Pathology tab opens it beside the normal structure, with the credit line under it.
