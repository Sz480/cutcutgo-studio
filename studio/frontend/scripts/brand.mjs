// Treecut brand: generates the logo from simple shapes and the bundled Montserrat font, so it needs
// no font at run time and can be rebuilt any time:
//
//   node scripts/brand.mjs            (from studio/frontend)
//
// Writes
//   resources/brand/treecut-icon.svg       app icon (tile), source of the PNG/ICO files
//   resources/brand/treecut-logo.svg       word mark, dark text (README, documents)
//   resources/brand/treecut-logo-white.svg word mark, light text (dark backgrounds)
//   src/renderer/brand/logoPaths.ts        path data for the <BrandLogo> component
// Then `python scripts/brand_raster.py` renders the PNG and ICO files from treecut-icon.svg.
//
// Idea: Cricut's word mark has "antennas" over its first c; Treecut puts a tree crown over its T,
// whose stem becomes the trunk.
import { mkdirSync, writeFileSync } from 'fs'
import { createRequire } from 'module'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const require = createRequire(import.meta.url)
const opentype = require('opentype.js')
const here = dirname(fileURLToPath(import.meta.url))
const fe = join(here, '..')

export const COLORS = {
  tile: '#f4efe2',     // icon tile (light, reads on dark and light task bars)
  tileEdge: '#e2d9c3', // thin edge of the tile
  leaf: '#5fb444',     // crown
  leafLight: '#70c252', // highlight on the crown
  trunk: '#1e4d36',    // the T on the icon
  ink: '#1d2a22',      // dark text of the word mark
  cut: '#4f9f38',      // "cut" in the word mark
}

const r1 = n => Math.round(n * 10) / 10

/** A crown made of overlapping circles, as one path (each circle a closed sub-path, nonzero fill). */
function crownPath(circles) {
  return circles.map(([cx, cy, r]) =>
    `M${r1(cx - r)} ${r1(cy)}a${r1(r)} ${r1(r)} 0 1 0 ${r1(2 * r)} 0a${r1(r)} ${r1(r)} 0 1 0 ${r1(-2 * r)} 0Z`).join('')
}

function roundedRect(x, y, w, h, r) {
  return `M${r1(x + r)} ${r1(y)}h${r1(w - 2 * r)}a${r1(r)} ${r1(r)} 0 0 1 ${r1(r)} ${r1(r)}v${r1(h - 2 * r)}` +
    `a${r1(r)} ${r1(r)} 0 0 1 ${r1(-r)} ${r1(r)}h${r1(-(w - 2 * r))}a${r1(r)} ${r1(r)} 0 0 1 ${r1(-r)} ${r1(-r)}` +
    `v${r1(-(h - 2 * r))}a${r1(r)} ${r1(r)} 0 0 1 ${r1(r)} ${r1(-r)}Z`
}

// ── icon: tile, crown, T (512 x 512) ─────────────────────────────────────────
// crown: a round, lobed canopy that hangs down behind the T's bar on both sides
// (circles [cx, cy, r] in the 512 icon; the T's bar is 264 wide, its top at y 280, centred on x 256)
const CROWN = [[256, 136, 84], [168, 178, 74], [344, 178, 74], [176, 268, 66], [336, 268, 66], [256, 226, 100]]
const BAR = { cx: 256, top: 280, width: 264 }

const ICON = {
  tile: roundedRect(16, 16, 480, 480, 108),
  crown: crownPath(CROWN),
  // light: a soft highlight at the upper left of the crown (clipped to the crown)
  light: crownPath([[206, 132, 52]]),
  // the T: bar = branches, stem = trunk
  t: roundedRect(124, 280, 264, 52, 24) + roundedRect(230, 280, 52, 182, 24),
}

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <title>Treecut</title>
  <clipPath id="crown"><path d="${ICON.crown}"/></clipPath>
  <path d="${ICON.tile}" fill="${COLORS.tile}" stroke="${COLORS.tileEdge}" stroke-width="6"/>
  <path d="${ICON.crown}" fill="${COLORS.leaf}"/>
  <path d="${ICON.light}" fill="${COLORS.leafLight}" clip-path="url(#crown)"/>
  <path d="${ICON.t}" fill="${COLORS.trunk}"/>
</svg>
`

// ── word mark: "Tree" + "cut", crown over the T ──────────────────────────────
const semi = opentype.loadSync(join(fe, 'resources/fonts/montserrat/Montserrat-SemiBold.ttf'))
const SIZE = 100
const scale = SIZE / semi.unitsPerEm
const baseline = 118                       // leaves room above the caps for the crown
const tree = semi.getPath('Tree', 0, baseline, SIZE)
const treeAdv = semi.getAdvanceWidth('Tree', SIZE)
const cut = semi.getPath('cut', treeAdv, baseline, SIZE)
const width = treeAdv + semi.getAdvanceWidth('cut', SIZE)

// the T: its stem centre and the top of its bar, from the glyph outline
const tBox = semi.charToGlyph('T').getBoundingBox()
const tCx = ((tBox.x1 + tBox.x2) / 2) * scale
const tTop = baseline - tBox.y2 * scale
const tW = (tBox.x2 - tBox.x1) * scale
// a compact crown (the icon's full crown is too heavy at text size), about as wide as the T,
// resting on its bar like Cricut's antennas over the c
const k = tW / 210
const WORD_CROWN = [
  [tCx, tTop - 64 * k, 54 * k],
  [tCx - 50 * k, tTop - 30 * k, 44 * k],
  [tCx + 50 * k, tTop - 30 * k, 44 * k],
  [tCx, tTop - 24 * k, 54 * k],
]
const wordCrown = crownPath(WORD_CROWN)
const crownTop = Math.min(...WORD_CROWN.map(([, y, r]) => y - r))
const crownLeft = Math.min(...WORD_CROWN.map(([x, , r]) => x - r))
const vbY = Math.floor(crownTop - 2)
const vbH = Math.ceil(baseline + 26 - vbY)   // descender room
const vbX = Math.floor(Math.min(0, crownLeft - 2))
const VIEWBOX = `${vbX} ${vbY} ${Math.ceil(width - vbX)} ${vbH}`

const word = (text) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}" width="${Math.ceil(width - vbX) * 3}" height="${vbH * 3}">
  <title>Treecut</title>
  <path d="${wordCrown}" fill="${COLORS.leaf}"/>
  <path d="${tree.toPathData(1)}" fill="${text}"/>
  <path d="${cut.toPathData(1)}" fill="${COLORS.cut}"/>
</svg>
`

const ts = `// Generated by scripts/brand.mjs, do not edit by hand.
export const BRAND_COLORS = ${JSON.stringify(COLORS, null, 2)} as const

/** Square mark: tile, crown, highlight and T (viewBox 0 0 512 512). */
export const ICON_PATHS = ${JSON.stringify(ICON, null, 2)} as const

/** Word mark "Treecut" with the crown over the T. */
export const WORDMARK = {
  viewBox: '${VIEWBOX}',
  crown: '${wordCrown}',
  tree: '${tree.toPathData(1)}',
  cut: '${cut.toPathData(1)}',
} as const
`

mkdirSync(join(fe, 'resources/brand'), { recursive: true })
mkdirSync(join(fe, 'src/renderer/brand'), { recursive: true })
writeFileSync(join(fe, 'resources/brand/treecut-icon.svg'), iconSvg)
writeFileSync(join(fe, 'resources/brand/treecut-logo.svg'), word(COLORS.ink))
writeFileSync(join(fe, 'resources/brand/treecut-logo-white.svg'), word('#f6f6f4'))
writeFileSync(join(fe, 'src/renderer/brand/logoPaths.ts'), ts)
console.log('brand assets written; word mark viewBox', VIEWBOX)
