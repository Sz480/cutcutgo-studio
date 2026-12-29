# Examples

## `test-patterns/` — test drawings for the machine

Made for Treecut; all sizes in mm, open them in Treecut Studio (Datei › Öffnen / Importieren) and draw them with the pen.

| File | Size | What it checks |
|---|---|---|
| `pen-rectangle-16x8.svg` | 20 × 15 | First pen test: one small closed rectangle (pen lowering, line closes). |
| `pen-lines-mixed-directions.svg` | 80 × 60 | Border (one axis at a time), steep lines (X is the minor axis), zigzag, shallow lines, 45° line, circle; judge noise and line quality. |
| `circle-in-square.svg` | 50 × 50 | Geometry: circle r 20 touching a 40 × 40 square at four points, small circle r 8. The circle must be round, touch the square only at the middle of each side and close at its start (x 45, y 25). |
| `circle-in-square-reverse.svg` | 50 × 50 | Same, big circle drawn the other way round (3 → 12 → 9 → 6 → 3 o'clock): does a fault follow the direction or the position? |
| `circle-in-square-start-6-oclock.svg` | 50 × 50 | Same, big circle starts at 6 o'clock: does a fault follow the start point? |
| `circle-r20-only.svg` | 50 × 50 | Only the big circle, for following-error logs of the servo drive. |
| `reach-x-150-to-290mm.svg` | 300 × 50 | Reach across the width: vertical lines at X 150 … 290 mm, line *i* is 10 + 3·*i* mm long so you can tell them apart. |
| `text-arial-bold.svg` | 304.8 × 304.8 | Inkscape file with the word "Test" as text (Arial Bold): text import on a 12 × 12 inch page. |

## `legacy-silhouette/` — material from inkscape-silhouette

Taken over from the Inkscape extension this project grew out of (inkscape-silhouette / inkscape-cutcutgo, GPLv2). Kept as sample artwork; the Silhouette-specific parts (mat templates, registration marks, `testcut-square-triangle.py`, which needs the old Silhouette driver) do not work with Treecut as they are.

- `designs/` — sample artwork: dashed line, FabLab logo stencil, gecko, narrow serpentine, sharp turns, stencil fonts.
- `test-cuts/` — Silhouette test cuts: square with arrow-head triangle (`.svg`, outline variant, recorded command dump `.dump`, driver script `.py`) and a mat-free test cut.
- `mat-templates/` — mat outlines for Silhouette Cameo, Curio and Portrait.
- `page-templates/` — US-Letter landscape page for the Cameo 3.
- `registration-marks/` — registration-mark pages for Cameo and Robo (Inkscape 0.91).
