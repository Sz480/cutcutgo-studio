// Treecut brand: generates the logo from simple shapes and the bundled Montserrat font, so it needs
// no font at run time and can be rebuilt any time:
//
//   node scripts/brand.mjs            (from studio/frontend)
//
// Writes
//   resources/brand/treecut-icon.svg       app icon (tile + tree-T), source of the PNG/ICO files
//   resources/brand/treecut-logo.svg       word mark, dark text (README, documents)
//   resources/brand/treecut-logo-white.svg word mark, light text (dark backgrounds)
//   src/renderer/brand/logoPaths.ts        path data for the <WordMark> and <IconMark> components
// Then `python scripts/brand_raster.py` renders the PNG and ICO files from treecut-icon.svg.
//
// Idea: Cricut's word mark has "antennas" over its first c; Treecut puts a tree crown over its T,
// whose stem becomes the trunk. The "tree-T" (T + crown) is ONE shape, drawn by treeT() below,
// used 1:1 in the word mark and in the icon: only its size differs.
import { mkdirSync, writeFileSync } from 'fs'
import { createRequire } from 'module'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const require = createRequire(import.meta.url)
const opentype = require('opentype.js')
const here = dirname(fileURLToPath(import.meta.url))
const fe = join(here, '..')

export const COLORS = {
  tile: '#f4efe2',      // icon tile (light, reads on dark and light task bars)
  tileEdge: '#e2d9c3',  // thin edge of the tile
  leaf: '#5fb444',      // crown
  leafLight: '#70c252', // highlight on the crown
  trunk: '#1e4d36',     // the T on the icon
  ink: '#1d2a22',       // dark text of the word mark
  cut: '#4f9f38',       // "cut" in the word mark
}

const r1 = n => Math.round(n * 100) / 100

function circlesPath(circles) {
  return circles.map(([cx, cy, r]) =>
    `M${r1(cx - r)} ${r1(cy)}a${r1(r)} ${r1(r)} 0 1 0 ${r1(2 * r)} 0a${r1(r)} ${r1(r)} 0 1 0 ${r1(-2 * r)} 0Z`).join('')
}

function rect(x, y, w, h) {
  return `M${r1(x)} ${r1(y)}h${r1(w)}v${r1(h)}h${r1(-w)}Z`
}

function roundedRect(x, y, w, h, r) {
  return `M${r1(x + r)} ${r1(y)}h${r1(w - 2 * r)}a${r1(r)} ${r1(r)} 0 0 1 ${r1(r)} ${r1(r)}v${r1(h - 2 * r)}` +
    `a${r1(r)} ${r1(r)} 0 0 1 ${r1(-r)} ${r1(r)}h${r1(-(w - 2 * r))}a${r1(r)} ${r1(r)} 0 0 1 ${r1(-r)} ${r1(-r)}` +
    `v${r1(-(h - 2 * r))}a${r1(r)} ${r1(r)} 0 0 1 ${r1(r)} ${r1(-r)}Z`
}

// ── the tree-T, in its own units: bar width = 1 ──────────────────────────────
// The T has the stroke of Montserrat SemiBold and is a little taller than the lower-case letters;
// the crown (overlapping circles) rests on the bar and hangs down behind both ends of it.
const semi = opentype.loadSync(join(fe, 'resources/fonts/montserrat/Montserrat-SemiBold.ttf'))
const em = semi.unitsPerEm
const xHeight = semi.tables.os2.sxHeight / em                     // ~0.52 em
const lBox = semi.charToGlyph('l').getBoundingBox()
const stroke = (lBox.x2 - lBox.x1) / em                            // stem of the font, ~0.1 em
const T_HEIGHT = 1.28 * xHeight                                    // em: "a bit taller than the small letters"
const BAR = 1.18 * T_HEIGHT                                        // em: bar width
const CROWN_SCALE = 1.14                                           // crown size relative to the bar
const U = {                                                        // in bar widths
  stroke: stroke / BAR,
  height: T_HEIGHT / BAR,
}
// crown circles [cx, cy, r], bar width 1, centre of the bar x = 0, top of the bar y = 0 (y down)
const scaleCrown = cs => cs.map(([x, y, r]) => [x * CROWN_SCALE, y * CROWN_SCALE, r * CROWN_SCALE])
const CROWN = scaleCrown([[0, -0.545, 0.318], [-0.333, -0.386, 0.28], [0.333, -0.386, 0.28],
  [-0.303, -0.045, 0.25], [0.303, -0.045, 0.25], [0, -0.205, 0.379]])
const LIGHT = scaleCrown([[-0.19, -0.56, 0.197]])
const CROWN_TOP = Math.min(...CROWN.map(([, y, r]) => y - r))      // < 0
const CROWN_LEFT = Math.min(...CROWN.map(([x, , r]) => x - r))
const CROWN_RIGHT = Math.max(...CROWN.map(([x, , r]) => x + r))

/** The tree-T with the bar's centre at cx, the top of the bar at barTop, bar width w. */
function treeT(cx, barTop, w) {
  const tr = ([x, y, r]) => [cx + x * w, barTop + y * w, r * w]
  const s = U.stroke * w
  return {
    crown: circlesPath(CROWN.map(tr)),
    light: circlesPath(LIGHT.map(tr)),
    t: rect(cx - w / 2, barTop, w, s) + rect(cx - s / 2, barTop, s, U.height * w),
    // bounding box of the whole tree-T
    box: { x1: cx + CROWN_LEFT * w, y1: barTop + CROWN_TOP * w, x2: cx + CROWN_RIGHT * w, y2: barTop + U.height * w },
  }
}

// ── icon: tile + tree-T, centred (512 x 512) ─────────────────────────────────
const TILE = { x: 16, y: 16, size: 480, r: 108 }
const fitH = 0.8 * TILE.size                                       // the tree-T fills 80 % of the tile's height
const iconW = fitH / (U.height - CROWN_TOP)                        // bar width in the icon
const iconBarTop = 256 - fitH / 2 - CROWN_TOP * iconW              // vertically centred
const it = treeT(256, iconBarTop, iconW)
const ICON = {
  tile: roundedRect(TILE.x, TILE.y, TILE.size, TILE.size, TILE.r),
  crown: it.crown,
  light: it.light,
  t: it.t,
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

// ── word mark: tree-T + "ree" + "cut" ────────────────────────────────────────
const SIZE = 100                                                   // font size in the word mark's units
const wordW = BAR * SIZE                                           // bar width at that size
const baseline = 200
const tCx = -CROWN_LEFT * wordW + 1                                // crown's left edge at x = 1
const wt = treeT(tCx, baseline - U.height * wordW, wordW)
const gap = 0.035 * SIZE                                           // space between the T's bar and the r
const reeX = tCx + wordW / 2 + gap
const ree = semi.getPath('ree', reeX, baseline, SIZE)
const cutX = reeX + semi.getAdvanceWidth('ree', SIZE)
const cut = semi.getPath('cut', cutX, baseline, SIZE)
const right = cutX + semi.getAdvanceWidth('cut', SIZE)
const descent = 0.06 * SIZE
const vb = { x: 0, y: Math.floor(wt.box.y1 - 1), w: Math.ceil(Math.max(right, wt.box.x2) + 1) }
vb.h = Math.ceil(baseline + descent - vb.y)
const VIEWBOX = `${vb.x} ${vb.y} ${vb.w} ${vb.h}`
const WORD = {
  crown: wt.crown,
  light: wt.light,
  t: wt.t,
  ree: ree.toPathData(2),
  cut: cut.toPathData(2),
}

const word = (text) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}" width="${vb.w * 3}" height="${vb.h * 3}">
  <title>Treecut</title>
  <clipPath id="crown"><path d="${WORD.crown}"/></clipPath>
  <path d="${WORD.crown}" fill="${COLORS.leaf}"/>
  <path d="${WORD.light}" fill="${COLORS.leafLight}" clip-path="url(#crown)"/>
  <path d="${WORD.t}${WORD.ree}" fill="${text}"/>
  <path d="${WORD.cut}" fill="${COLORS.cut}"/>
</svg>
`

const ts = `// Generated by scripts/brand.mjs, do not edit by hand.
export const BRAND_COLORS = ${JSON.stringify(COLORS, null, 2)} as const

/** Square icon: tile and the tree-T (crown, highlight, T), viewBox 0 0 512 512. */
export const ICON_PATHS = ${JSON.stringify(ICON, null, 2)} as const

/** Word mark: the same tree-T as the icon, then "ree" and "cut". */
export const WORDMARK = {
  viewBox: '${VIEWBOX}',
  ...${JSON.stringify(WORD, null, 2)},
} as const
`

mkdirSync(join(fe, 'resources/brand'), { recursive: true })
mkdirSync(join(fe, 'src/renderer/brand'), { recursive: true })
writeFileSync(join(fe, 'resources/brand/treecut-icon.svg'), iconSvg)
writeFileSync(join(fe, 'resources/brand/treecut-logo.svg'), word(COLORS.ink))
writeFileSync(join(fe, 'resources/brand/treecut-logo-white.svg'), word('#f6f6f4'))
writeFileSync(join(fe, 'src/renderer/brand/logoPaths.ts'), ts)
console.log(`stroke ${stroke.toFixed(3)} em, x-height ${xHeight.toFixed(3)} em, T ${T_HEIGHT.toFixed(3)} em, bar ${BAR.toFixed(3)} em; word mark viewBox ${VIEWBOX}; icon bar ${iconW.toFixed(1)} px`)
