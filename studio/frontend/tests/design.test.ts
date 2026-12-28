// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { defaultShape, naturalAspect, shapePaths, SHAPES } from '../src/renderer/design/shapes'
import { capHeight, layoutText, DEFAULT_TEXT } from '../src/renderer/design/text'
import { loadFont, SINGLE_LINE_FONTS, type GlyphFont } from '../src/renderer/design/fonts'
import { bbox } from '../src/renderer/view/viewport'
import { makeObject } from '../src/renderer/doc/document'
import { parseProject, serializeProject } from '../src/renderer/doc/project'
import { DEFAULT_SETTINGS } from '../src/renderer/types'

const near = (a: number, b: number, eps = 0.02) => expect(Math.abs(a - b)).toBeLessThan(eps)

describe('shapes', () => {
  it('every shape fills exactly its w x h box from (0, 0)', () => {
    for (const s of SHAPES) {
      const spec = { ...s.spec, w: 30, h: 20 }
      const b = bbox(shapePaths(spec))!
      near(b.x, 0); near(b.y, 0); near(b.w, 30)
      if (s.kind !== 'line') near(b.h, 20)
    }
  })

  it('closed shapes end on their start point, a line is open', () => {
    for (const s of SHAPES) {
      const p = shapePaths(s.spec)[0]
      const closed = p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]
      expect(closed).toBe(s.kind !== 'line')
    }
  })

  it('circle points lie on the circle within the curve tolerance', () => {
    const p = shapePaths({ kind: 'ellipse', w: 40, h: 40 })[0]
    for (const [x, y] of p) near(Math.hypot(x - 20, y - 20), 20, 0.001)
    // and the chord sag stays below 0.03 mm
    const seg = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1])
    expect(20 - Math.sqrt(400 - (seg / 2) ** 2)).toBeLessThan(0.031)
  })

  it('rounded rectangle keeps straight edges between the corners', () => {
    const p = shapePaths({ kind: 'rect', w: 50, h: 30, radius: 5 })[0]
    expect(p.some(([x, y]) => Math.abs(y) < 1e-9 && Math.abs(x - 5) < 1e-6)).toBe(true)
    expect(p.some(([x, y]) => Math.abs(y) < 1e-9 && Math.abs(x - 45) < 1e-6)).toBe(true)
    // radius larger than half the side is limited
    const q = bbox(shapePaths({ kind: 'rect', w: 10, h: 10, radius: 50 }))!
    near(q.w, 10); near(q.h, 10)
  })

  it('star and polygon have the right number of corners and are undistorted by default', () => {
    const star = defaultShape('star')
    expect(shapePaths(star)[0]).toHaveLength(2 * 5 + 1)
    const hex = defaultShape('polygon')
    expect(shapePaths(hex)[0]).toHaveLength(6 + 1)
    near(hex.h / hex.w, naturalAspect(hex), 0.001)
    // hexagon with a corner on top: height / width = 2 / sqrt(3)
    near(naturalAspect(hex), 2 / Math.sqrt(3), 0.001)
  })
})

/** A tiny font: "I" is a vertical stroke 700 units high, every glyph 500 wide. */
function fakeFont(): GlyphFont {
  const stroke = { advance: 500, paths: [[[100, 0], [100, -700]] as [number, number][]] }
  return {
    ref: { kind: 'single', id: 'fake' },
    unitsPerEm: 1000,
    glyph: ch => (ch === ' ' ? { advance: 500, paths: [] } : ch === 'H' || ch === 'I' ? stroke : null),
    kerning: () => 0,
  }
}

describe('text layout', () => {
  it('scales so capitals have the requested height', () => {
    const f = fakeFont()
    expect(capHeight(f)).toBe(700)
    const b = bbox(layoutText({ ...DEFAULT_TEXT, text: 'I', size: 14 }, f))!
    near(b.h, 14)
  })

  it('advances letters and adds the letter spacing', () => {
    const f = fakeFont()
    const paths = layoutText({ ...DEFAULT_TEXT, text: 'II', size: 7, spacing: 2 }, f)
    // 7 mm / 700 units = 0.01 mm per unit: advance 5 mm + 2 mm spacing
    near(paths[1][0][0] - paths[0][0][0], 7)
  })

  it('stacks lines and aligns them', () => {
    const f = fakeFont()
    const spec = { ...DEFAULT_TEXT, text: 'III\nI', size: 7, lineHeight: 2 }
    const left = layoutText(spec, f)
    expect(left).toHaveLength(4)
    near(left[3][0][1] - left[0][0][1], 14)            // second baseline 2 x 7 mm lower
    near(left[3][0][0], left[0][0][0])                 // left aligned
    const right = layoutText({ ...spec, align: 'right' }, f)
    near(right[3][0][0], right[2][0][0])               // last letters line up on the right
    const centre = layoutText({ ...spec, align: 'center' }, f)
    near(centre[3][0][0], centre[1][0][0])             // middle letter of 3 over the single one
  })

  it('unknown characters fall back to nothing without crashing', () => {
    expect(layoutText({ ...DEFAULT_TEXT, text: '€€' }, fakeFont())).toEqual([])
  })
})

describe('single-line fonts', () => {
  it('bundles the Hershey and EMS fonts with Hershey Sans first', () => {
    expect(SINGLE_LINE_FONTS.length).toBeGreaterThanOrEqual(18)
    expect(SINGLE_LINE_FONTS[0]).toMatchObject({ id: 'HersheySans1', label: 'Hershey Sans 1' })
  })

  it('loads a font and lays out German text', async () => {
    const f = await loadFont({ kind: 'single', id: 'HersheySans1' })
    expect(f.glyph('ä')?.paths.length).toBeGreaterThan(0)
    const paths = layoutText({ ...DEFAULT_TEXT, text: 'Größe 10', size: 10 }, f)
    const b = bbox(paths)!
    expect(b.w).toBeGreaterThan(30)
    // "G" and digits are capital height: the tallest letter is about 10 mm (umlaut dots go higher)
    expect(b.h).toBeGreaterThan(9.5)
    expect(b.h).toBeLessThan(16)
  })
})

describe('project files with shapes and text', () => {
  it('keeps the parameters of editable objects', () => {
    const shape = defaultShape('star')
    const a = makeObject('Stern', shapePaths(shape), 0, 0, { type: 'shape', shape })
    const t = makeObject('Text', [[[0, 0], [1, 1]]], 0, 0, { type: 'text', text: { ...DEFAULT_TEXT, text: 'Hallo' } })
    const { objects } = parseProject(serializeProject([a, t], DEFAULT_SETTINGS))
    expect(objects[0].source).toEqual({ type: 'shape', shape })
    expect(objects[1].source).toEqual({ type: 'text', text: { ...DEFAULT_TEXT, text: 'Hallo' } })
  })

  it('drops broken parameters but keeps the paths', () => {
    const file = JSON.parse(serializeProject([makeObject('X', [[[0, 0], [5, 5]]])], DEFAULT_SETTINGS))
    file.objects[0].source = { type: 'text', text: { text: 'a' } }
    const { objects } = parseProject(JSON.stringify(file))
    expect(objects[0].source).toBeUndefined()
    expect(objects[0].paths).toHaveLength(1)
  })
})
