# Single-line fonts (for the pen)

SVG fonts whose glyphs are open strokes, not outlines: the pen draws each letter
once instead of tracing its border. Copied unchanged from the npm package
`hersheytext` 2.0.0 (https://github.com/techninja/hersheytextjs, MIT), which takes
them from Evil Mad Scientist's Hershey Text (https://gitlab.com/oskay/svg-fonts).

- `EMS*.svg`: SIL Open Font License 1.1 (see the metadata in each file).
- `Hershey*.svg`: Hershey fonts, free use with the attribution notice kept in each
  file's metadata ("USE RESTRICTION" section).

The app reads them with `src/renderer/design/fonts.ts`.
