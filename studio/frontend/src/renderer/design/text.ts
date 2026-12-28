// Text objects: layout of a TextSpec with a GlyphFont into paths in mm.
import type { Path, PathList, Point } from '../types'
import { DEFAULT_SINGLE_FONT, type FontRef, type GlyphFont } from './fonts'

export type TextAlign = 'left' | 'center' | 'right'

export interface TextSpec {
  text: string
  font: FontRef
  /** Height of the capital letters in mm. */
  size: number
  /** Extra space between letters in mm (may be negative). */
  spacing: number
  /** Distance of the baselines as a multiple of the capital height. */
  lineHeight: number
  align: TextAlign
}

export const DEFAULT_TEXT: TextSpec = {
  text: 'Text',
  font: DEFAULT_SINGLE_FONT,
  size: 10,
  spacing: 0,
  lineHeight: 1.8,
  align: 'left',
}

/** Height of a capital letter in font units, measured on "H" (fallback 70 % of the em). */
export function capHeight(font: GlyphFont): number {
  const g = font.glyph('H')
  if (g && g.paths.length) {
    let top = 0
    for (const p of g.paths) for (const [, y] of p) top = Math.min(top, y)
    if (top < 0) return -top
  }
  return font.unitsPerEm * 0.7
}

/** The text's paths in mm; the first baseline at y = size (top of capitals near y = 0). */
export function layoutText(spec: TextSpec, font: GlyphFont): PathList {
  const k = spec.size / capHeight(font)          // mm per font unit
  const lines = spec.text.replace(/\r\n?/g, '\n').split('\n')
  const placed: { paths: PathList; width: number }[] = []
  for (const line of lines) {
    const chars = [...line]
    const out: Path[] = []
    let x = 0
    chars.forEach((ch, i) => {
      const g = font.glyph(ch) ?? font.glyph('?')
      if (!g) return
      for (const p of g.paths) out.push(p.map(([gx, gy]) => [x + gx * k, gy * k] as Point))
      x += g.advance * k + spec.spacing
      if (i + 1 < chars.length) x += font.kerning(ch, chars[i + 1]) * k
    })
    placed.push({ paths: out, width: Math.max(0, x - (chars.length ? spec.spacing : 0)) })
  }
  const maxW = Math.max(0, ...placed.map(l => l.width))
  const lineStep = spec.size * spec.lineHeight
  const result: Path[] = []
  placed.forEach((l, i) => {
    const dx = spec.align === 'center' ? (maxW - l.width) / 2 : spec.align === 'right' ? maxW - l.width : 0
    const dy = spec.size + i * lineStep
    for (const p of l.paths) result.push(p.map(([px, py]) => [px + dx, py + dy] as Point))
  })
  return result.filter(p => p.length >= 2)
}
