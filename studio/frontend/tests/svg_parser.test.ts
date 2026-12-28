// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { parseSvgToMmPaths } from '../src/renderer/svg/parser'

// 10mm x 10mm square: viewBox 0 0 37.795 37.795 at 96dpi
// 37.795px = 10mm (at 96 DPI: 1mm = 3.7795px)
const SQUARE_SVG = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="37.795px" height="37.795px"
     viewBox="0 0 37.795 37.795">
  <rect x="0" y="0" width="37.795" height="37.795"/>
</svg>`

// 10mm diameter circle
const CIRCLE_SVG = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg"
     width="37.795px" height="37.795px"
     viewBox="0 0 37.795 37.795">
  <circle cx="18.898" cy="18.898" r="18.898"/>
</svg>`

// Helper: wrap path data in a 100x100 viewBox SVG (1 unit = 1 mm for convenience)
function svgWithPath(d: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100">
  <path d="${d}"/>
</svg>`
}

describe('parseSvgToMmPaths', () => {
  it('extracts at least one path from a rect', () => {
    const { paths } = parseSvgToMmPaths(SQUARE_SVG)
    expect(paths.length).toBeGreaterThan(0)
  })

  it('rect corners are near 0 and 10 mm', () => {
    const { paths } = parseSvgToMmPaths(SQUARE_SVG)
    const allX = paths.flat().map(pt => pt[0])
    const allY = paths.flat().map(pt => pt[1])
    expect(Math.min(...allX)).toBeCloseTo(0, 0)
    expect(Math.max(...allX)).toBeCloseTo(10, 0)
    expect(Math.min(...allY)).toBeCloseTo(0, 0)
    expect(Math.max(...allY)).toBeCloseTo(10, 0)
  })

  it('extracts paths from a circle', () => {
    const { paths } = parseSvgToMmPaths(CIRCLE_SVG)
    expect(paths.length).toBeGreaterThan(0)
  })

  it('returns empty array for SVG with no shapes', () => {
    const empty = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"></svg>`
    expect(parseSvgToMmPaths(empty).paths).toEqual([])
  })

  it('H command: horizontal lineto moves x only', () => {
    // M 0 10 H 50 → line from (0,10) to (50,10); normalized → (0,0) to (50,0)
    const { paths } = parseSvgToMmPaths(svgWithPath('M 0 10 H 50'))
    expect(paths.length).toBe(1)
    const pts = paths[0]
    expect(pts.length).toBe(2)
    // After normalization both y values shift to 0; x displacement preserved
    expect(pts[0][0]).toBeCloseTo(0)
    expect(pts[0][1]).toBeCloseTo(0)
    expect(pts[1][0]).toBeCloseTo(50)
    expect(pts[1][1]).toBeCloseTo(0)
  })

  it('V command: vertical lineto moves y only', () => {
    // M 20 0 V 60 → line from (20,0) to (20,60); normalized → (0,0) to (0,60)
    const { paths } = parseSvgToMmPaths(svgWithPath('M 20 0 V 60'))
    expect(paths.length).toBe(1)
    const pts = paths[0]
    expect(pts.length).toBe(2)
    // After normalization x shifts to 0; y displacement preserved
    expect(pts[0][0]).toBeCloseTo(0)
    expect(pts[0][1]).toBeCloseTo(0)
    expect(pts[1][0]).toBeCloseTo(0)
    expect(pts[1][1]).toBeCloseTo(60)
  })

  it('Q command: quadratic bezier reaches endpoint', () => {
    // M 0 0 Q 50 100 100 0 → endpoint must be at (100,0)
    const { paths } = parseSvgToMmPaths(svgWithPath('M 0 0 Q 50 100 100 0'))
    expect(paths.length).toBe(1)
    const pts = paths[0]
    const last = pts[pts.length - 1]
    expect(last[0]).toBeCloseTo(100, 1)
    expect(last[1]).toBeCloseTo(0, 1)
  })

  it('S command: smooth cubic bezier reaches endpoint', () => {
    // M 0 0 C 10 -10 90 -10 100 0 S 190 10 200 0 → endpoint at (200,0)
    // Curve dips to negative y; after normalization start and end both shift by the same amount.
    const { paths } = parseSvgToMmPaths(svgWithPath('M 0 0 C 10 -10 90 -10 100 0 S 190 10 200 0'))
    expect(paths.length).toBe(1)
    const pts = paths[0]
    const first = pts[0]
    const last = pts[pts.length - 1]
    expect(last[0]).toBeCloseTo(200, 1)
    // Start and end share the same pre-normalization y=0, so they end up at the same y after shift
    expect(last[1]).toBeCloseTo(first[1], 1)
  })

  it('A command: arc reaches endpoint', () => {
    // Quarter circle arc from (10,0) to (0,10) with r=10
    const { paths } = parseSvgToMmPaths(svgWithPath('M 10 0 A 10 10 0 0 1 0 10'))
    expect(paths.length).toBe(1)
    const pts = paths[0]
    const last = pts[pts.length - 1]
    expect(last[0]).toBeCloseTo(0, 1)
    expect(last[1]).toBeCloseTo(10, 1)
  })

  it('relative m after Z uses subpath-start as reference, not last drawn point', () => {
    // Two separate sub-paths: first from (0,0)→(10,0), second starting 20 units right of
    // the FIRST subpath start (per SVG spec Z resets current point to subpath start).
    // d="M 0 0 L 10 0 Z m 20 0 L 30 0"
    //   sub1: M(0,0) → L(10,0) → Z  (current point resets to 0,0)
    //   sub2: m 20 0 → absolute (0+20, 0+0)=(20,0), L(30,0)
    const { paths } = parseSvgToMmPaths(svgWithPath('M 0 0 L 10 0 Z m 20 0 L 30 0'))
    // Both subpaths should be captured; after normalization minX=0
    const allX = paths.flat().map(pt => pt[0])
    // Second subpath starts at x=20 (before normalization); first at x=0.
    // Max x should be 30.
    expect(Math.max(...allX)).toBeCloseTo(30, 0)
  })
})

describe('parseSvgToMmPaths — <use> support', () => {
  it('resolves <use href="#id"> and returns paths from the referenced element', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" viewBox="0 0 100 100">
      <defs>
        <rect id="box" x="10" y="10" width="20" height="20"/>
      </defs>
      <use href="#box"/>
    </svg>`
    const { paths } = parseSvgToMmPaths(svg)
    expect(paths.length).toBeGreaterThan(0)
  })

  it('resolves <use xlink:href="#id"> (legacy)', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100mm" viewBox="0 0 100 100">
      <defs>
        <circle id="dot" cx="50" cy="50" r="10"/>
      </defs>
      <use xlink:href="#dot"/>
    </svg>`
    const { paths } = parseSvgToMmPaths(svg)
    expect(paths.length).toBeGreaterThan(0)
  })

  it('calls onWarning when <text> is present', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" viewBox="0 0 100 100">
      <text x="10" y="20">Hello</text>
    </svg>`
    const warnings: string[] = []
    parseSvgToMmPaths(svg, 0.05, (msg) => warnings.push(msg))
    expect(warnings.length).toBeGreaterThan(0)
    expect(warnings[0].toLowerCase()).toContain('text')
  })
})

describe('parseSvgToMmPaths — transform support', () => {
  it('applies translate transform from path attribute', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" viewBox="0 0 100 100">
      <path transform="translate(20,30)" d="M 0 0 L 10 0"/>
    </svg>`
    const { paths } = parseSvgToMmPaths(svg)
    expect(paths.length).toBe(1)
    const pts = paths[0]
    // After normalization (minX=20, minY=30): points at (0,0) and (10,0)
    expect(pts[0][0]).toBeCloseTo(0)
    expect(pts[0][1]).toBeCloseTo(0)
    expect(pts[1][0]).toBeCloseTo(10)
    expect(pts[1][1]).toBeCloseTo(0)
  })

  it('applies matrix transform equivalent to translate', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" viewBox="0 0 100 100">
      <path transform="matrix(1,0,0,1,50,0)" d="M 0 0 L 10 0"/>
    </svg>`
    const { paths } = parseSvgToMmPaths(svg)
    expect(paths.length).toBe(1)
    const pts = paths[0]
    const allX = pts.map(p => p[0])
    expect(Math.max(...allX) - Math.min(...allX)).toBeCloseTo(10, 0)
    expect(Math.min(...allX)).toBeCloseTo(0, 0)
  })

  it('composes nested group and path transforms', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" viewBox="0 0 100 100">
      <g transform="translate(10,20)">
        <path transform="scale(2)" d="M 0 0 L 5 0"/>
      </g>
    </svg>`
    const { paths } = parseSvgToMmPaths(svg)
    expect(paths.length).toBe(1)
    const pts = paths[0]
    const allX = pts.map(p => p[0])
    const allY = pts.map(p => p[1])
    // Local (0,0)→scale2→(0,0)→translate(10,20)→(10,20)
    // Local (5,0)→scale2→(10,0)→translate(10,20)→(20,20)
    // After normalization: (0,0)→(10,0), width=10, all Y=0
    expect(Math.max(...allX) - Math.min(...allX)).toBeCloseTo(10, 0)
    expect(Math.min(...allX)).toBeCloseTo(0, 0)
    expect(Math.max(...allY) - Math.min(...allY)).toBeCloseTo(0, 0)
  })

  it('handles multiple transformed paths like Inkscape text-to-path output', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" viewBox="0 0 100 100">
      <path transform="translate(10,30)" d="M 0 0 L 0 20 M 0 10 L 10 10 M 10 0 L 10 20"/>
      <path transform="translate(24,30)" d="M 0 0 L 0 20"/>
      <path transform="translate(36,30)" d="M 0 20 Q 2 25 4 20"/>
    </svg>`
    const { paths } = parseSvgToMmPaths(svg)
    expect(paths.length).toBe(5)
    const allX = paths.flat().map(p => p[0])
    const minX = Math.min(...allX)
    expect(minX).toBeCloseTo(0, 0)
    expect(Math.max(...allX)).toBeGreaterThan(20)
  })

  it('handles paths without any transforms (regression)', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" viewBox="0 0 100 100">
      <path d="M 0 0 L 50 0 L 50 50 L 0 50 Z"/>
    </svg>`
    const { paths } = parseSvgToMmPaths(svg)
    expect(paths.length).toBe(1)
    const allX = paths.flat().map(p => p[0])
    const allY = paths.flat().map(p => p[1])
    expect(Math.max(...allX) - Math.min(...allX)).toBeCloseTo(50, 0)
    expect(Math.max(...allY) - Math.min(...allY)).toBeCloseTo(50, 0)
  })

  it('applies <use> x/y with referenced element transform', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" viewBox="0 0 100 100">
      <defs>
        <rect id="box" x="0" y="0" width="10" height="10"/>
      </defs>
      <use href="#box" x="20" y="30"/>
    </svg>`
    const { paths } = parseSvgToMmPaths(svg)
    expect(paths.length).toBeGreaterThan(0)
    const allX = paths.flat().map(p => p[0])
    const allY = paths.flat().map(p => p[1])
    expect(Math.max(...allX) - Math.min(...allX)).toBeCloseTo(10, 0)
    expect(Math.max(...allY) - Math.min(...allY)).toBeCloseTo(10, 0)
  })
})

describe('curve resolution', () => {
  const circle = (r: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100">` +
    `<circle cx="50" cy="50" r="${r}" /></svg>`

  it('keeps every vertex of an r = 20 mm circle within the tolerance of the true circle', () => {
    const { paths } = parseSvgToMmPaths(circle(20))
    const pts = paths[0]
    const cx = 20, cy = 20   // paths are normalised to the bounding box: centre at (r, r)
    // sag between neighbouring vertices: r - distance of the chord midpoint from the centre
    let maxSag = 0
    for (let i = 1; i < pts.length; i++) {
      const mx = (pts[i][0] + pts[i - 1][0]) / 2
      const my = (pts[i][1] + pts[i - 1][1]) / 2
      maxSag = Math.max(maxSag, 20 - Math.hypot(mx - cx, my - cy))
    }
    expect(maxSag).toBeLessThanOrEqual(0.01)
    expect(pts.length).toBeGreaterThan(100)
  })

  it('uses a coarser polyline when a larger tolerance is asked for', () => {
    const fine = parseSvgToMmPaths(circle(20)).paths[0].length
    const coarse = parseSvgToMmPaths(circle(20), 0.2).paths[0].length
    expect(coarse).toBeLessThan(fine)
  })
})

describe('path syntax as written by Inkscape and other tools', () => {
  const doc = (d: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100"><path d="${d}" /></svg>`
  const pts = (d: string) => parseSvgToMmPaths(doc(d)).paths

  it('repeated relative pairs after m are relative to the previous point', () => {
    // square 10 x 10 drawn with implicit relative linetos
    const [p] = pts('m 10,10 10,0 0,10 -10,0 z')
    const xs = p.map(q => q[0]), ys = p.map(q => q[1])
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(10, 6)
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(10, 6)
    expect(p.length).toBe(5)
  })

  it('repeated relative cubic segments chain from the previous end point', () => {
    const [p] = pts('m 0,0 c 0,0 10,0 10,0 0,0 10,0 10,0')
    const xs = p.map(q => q[0])
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(20, 6)
  })

  it('reads compact numbers without separators', () => {
    const [p] = pts('M0,0L10-0.5.5.5')   // -> (10,-0.5) then implicit L (0.5, 0.5)
    expect(p.every(q => Number.isFinite(q[0]) && Number.isFinite(q[1]))).toBe(true)
    expect(p.length).toBe(3)
  })

  it('reads arc flags written without separators', () => {
    const [p] = pts('M0,10a10 10 0 0120 0')   // half circle from (0,10) to (20,10)
    const ys = p.map(q => q[1])
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(10, 1)
  })

  it('continues from the subpath start after z', () => {
    const [p] = pts('M 0,0 L 10,0 L 10,10 Z L 0,10')
    expect(p[p.length - 1]).toEqual([0, 10])
  })
})

describe('hidden content', () => {
  const doc = (body: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100mm" height="100mm" viewBox="0 0 100 100">${body}</svg>`
  const count = (body: string) => parseSvgToMmPaths(doc(body)).paths.length

  it('skips hidden Inkscape layers', () => {
    expect(count(`
      <g style="display:inline"><path d="M0,0 L10,0"/></g>
      <g style="display:none" id="layer2"><path d="M0,5 L10,5"/><g><path d="M0,6 L10,6"/></g></g>`)).toBe(1)
  })

  it('skips display attribute none and visibility hidden', () => {
    expect(count(`<path d="M0,0 L10,0" display="none"/><path d="M0,1 L10,1" style="fill:none; visibility: hidden"/>
      <path d="M0,2 L10,2"/>`)).toBe(1)
  })

  it('a visible child inside a visibility:hidden group is drawn', () => {
    expect(count(`<g visibility="hidden"><path d="M0,0 L10,0" visibility="visible"/><path d="M0,1 L10,1"/></g>`)).toBe(1)
  })

  it('skips clip paths and masks', () => {
    expect(count(`<clipPath id="c"><rect width="5" height="5"/></clipPath><mask id="m"><rect width="5" height="5"/></mask>
      <path d="M0,0 L10,0"/>`)).toBe(1)
  })

  it('skips a use element inside a hidden layer', () => {
    expect(count(`<defs><path id="p" d="M0,0 L10,0"/></defs>
      <use xlink:href="#p"/><g style="display:none"><use xlink:href="#p"/></g>`)).toBe(1)
  })
})
