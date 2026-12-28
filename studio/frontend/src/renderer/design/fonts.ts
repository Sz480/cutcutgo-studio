// Fonts for text objects.
//  - single-line fonts (bundled SVG fonts, Hershey/EMS): each letter is a stroke, made for the pen
//  - outline fonts (the computer's TrueType/OpenType fonts): each letter is a closed border, for the blade
// Both are turned into the same GlyphFont: glyph polylines in font units, y pointing down,
// baseline at y = 0.
import type { PathList } from '../types'
import { pathDataToPolylines } from '../svg/parser'

export type FontKind = 'single' | 'outline'

export interface FontRef {
  kind: FontKind
  /** single: file name without .svg; outline: path of the font file. */
  id: string
}

export interface FontInfo extends FontRef {
  label: string
}

export interface Glyph {
  advance: number
  paths: PathList
}

export interface GlyphFont {
  ref: FontRef
  unitsPerEm: number
  glyph(ch: string): Glyph | null
  kerning(a: string, b: string): number
}

const singleSources = import.meta.glob('../assets/fonts/single-line/*.svg', { query: '?raw', import: 'default' }) as
  Record<string, () => Promise<string>>

function singleId(path: string): string {
  return path.split('/').pop()!.replace(/\.svg$/i, '')
}

/** "EMSReadabilityItalic" -> "EMS Readability Italic", "HersheySans1" -> "Hershey Sans 1". */
function prettyName(id: string): string {
  return id
    .replace(/^EMS/, 'EMS ')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
}

export const SINGLE_LINE_FONTS: FontInfo[] = Object.keys(singleSources)
  .map(p => singleId(p))
  .sort((a, b) => {
    // the plain, easy-to-read ones first
    const rank = (id: string) => (id === 'HersheySans1' ? 0 : id === 'EMSReadability' ? 1 : 2)
    return rank(a) - rank(b) || a.localeCompare(b)
  })
  .map(id => ({ kind: 'single' as const, id, label: prettyName(id) }))

export const DEFAULT_SINGLE_FONT: FontRef = { kind: 'single', id: 'HersheySans1' }

// ── single-line SVG fonts ────────────────────────────────────────────────────

async function loadSingle(ref: FontRef): Promise<GlyphFont> {
  const key = Object.keys(singleSources).find(p => singleId(p) === ref.id)
  if (!key) throw new Error(`Schrift ${ref.id} fehlt`)
  const svg = await singleSources[key]()
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const font = doc.querySelector('font')
  const face = doc.querySelector('font-face')
  const upm = Number(face?.getAttribute('units-per-em')) || 1000
  const defaultAdv = Number(font?.getAttribute('horiz-adv-x')) || upm / 2
  const tol = upm / 1500
  const glyphs = new Map<string, Glyph>()
  doc.querySelectorAll('glyph').forEach(g => {
    const ch = g.getAttribute('unicode')
    if (!ch || glyphs.has(ch)) return
    const d = g.getAttribute('d')
    const advance = Number(g.getAttribute('horiz-adv-x')) || defaultAdv
    // SVG fonts have y pointing up: flip so y points down like everything else
    const paths = d ? pathDataToPolylines(d, tol).map(p => p.map(([x, y]) => [x, -y] as [number, number])) : []
    glyphs.set(ch, { advance, paths })
  })
  return {
    ref, unitsPerEm: upm,
    glyph: ch => glyphs.get(ch) ?? null,
    kerning: () => 0,
  }
}

// ── outline fonts of the computer ────────────────────────────────────────────

let outlineList: Promise<FontInfo[]> | null = null

/** The installed TrueType/OpenType fonts (empty outside the Electron app). */
export function listOutlineFonts(): Promise<FontInfo[]> {
  if (!outlineList) {
    outlineList = (async () => {
      try {
        const r = await window.electron.ipcRenderer.invoke('fonts:list') as { label: string; path: string }[]
        return r.map(f => ({ kind: 'outline' as const, id: f.path, label: f.label }))
      } catch {
        return []
      }
    })()
  }
  return outlineList
}

async function loadOutline(ref: FontRef): Promise<GlyphFont> {
  const bytes = await window.electron.ipcRenderer.invoke('fonts:read', ref.id) as Uint8Array | null
  if (!bytes) throw new Error('Schriftdatei nicht lesbar')
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  // loaded on first use only: the parser is large and most designs need no outline font
  const opentype = await import('opentype.js/dist/opentype.module.js')
  const font = opentype.parse(buf)
  const upm = font.unitsPerEm || 1000
  const tol = upm / 1500
  const cache = new Map<string, Glyph | null>()
  const glyphOf = (ch: string) => font.charToGlyph(ch)
  return {
    ref, unitsPerEm: upm,
    glyph(ch) {
      if (cache.has(ch)) return cache.get(ch)!
      const g = glyphOf(ch)
      let r: Glyph | null = null
      if (g && (g.unicode !== undefined || g.index > 0)) {
        // getPath flips y already (font y up -> SVG y down), baseline at 0
        const d = g.getPath(0, 0, upm).toPathData(3)
        r = { advance: g.advanceWidth ?? upm / 2, paths: d ? pathDataToPolylines(d, tol) : [] }
      }
      cache.set(ch, r)
      return r
    },
    kerning(a, b) {
      try { return font.getKerningValue(glyphOf(a), glyphOf(b)) } catch { return 0 }
    },
  }
}

// ── cache ────────────────────────────────────────────────────────────────────

const loaded = new Map<string, Promise<GlyphFont>>()

export function fontKey(ref: FontRef): string {
  return `${ref.kind}:${ref.id}`
}

export function loadFont(ref: FontRef): Promise<GlyphFont> {
  const key = fontKey(ref)
  let p = loaded.get(key)
  if (!p) {
    p = ref.kind === 'single' ? loadSingle(ref) : loadOutline(ref)
    p.catch(() => loaded.delete(key))   // allow a retry
    loaded.set(key, p)
  }
  return p
}
