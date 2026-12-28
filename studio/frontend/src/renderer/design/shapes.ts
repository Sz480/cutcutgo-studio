// Basic shapes as paths in mm. A shape is described by a ShapeSpec, so it can be
// edited later (size, corners, number of sides) and the paths made again.
import type { Path, PathList, Point } from '../types'
import { CURVE_TOLERANCE_MM } from '../svg/parser'

export type ShapeKind = 'rect' | 'ellipse' | 'polygon' | 'star' | 'heart' | 'line'

export interface ShapeSpec {
  kind: ShapeKind
  /** Size of the shape's bounds in mm (h is ignored for a line). */
  w: number
  h: number
  /** rect: corner radius in mm. */
  radius?: number
  /** polygon: corners; star: points. */
  sides?: number
  /** star: inner radius as a fraction of the outer one (0.1 .. 0.95). */
  inner?: number
}

export const SHAPES: { kind: ShapeKind; label: string; spec: ShapeSpec }[] = [
  { kind: 'rect', label: 'Rechteck', spec: { kind: 'rect', w: 50, h: 30, radius: 0 } },
  { kind: 'ellipse', label: 'Kreis', spec: { kind: 'ellipse', w: 40, h: 40 } },
  { kind: 'polygon', label: 'Vieleck', spec: { kind: 'polygon', w: 40, h: 40, sides: 6 } },
  { kind: 'star', label: 'Stern', spec: { kind: 'star', w: 40, h: 40, sides: 5, inner: 0.45 } },
  { kind: 'heart', label: 'Herz', spec: { kind: 'heart', w: 40, h: 36 } },
  { kind: 'line', label: 'Linie', spec: { kind: 'line', w: 50, h: 0 } },
]

export const SHAPE_LABEL: Record<ShapeKind, string> =
  Object.fromEntries(SHAPES.map(s => [s.kind, s.label])) as Record<ShapeKind, string>

export const MIN_SIDES = 3
export const MAX_SIDES = 40

/** Number of segments so a circle of radius r deviates from its polygon by at most the tolerance. */
function segmentsFor(r: number, fullTurn = 2 * Math.PI): number {
  if (r <= CURVE_TOLERANCE_MM) return 8
  const step = 2 * Math.acos(1 - CURVE_TOLERANCE_MM / r)
  return Math.max(8, Math.min(720, Math.ceil(fullTurn / step)))
}

const close = (p: Path): Path => [...p, p[0]]

/** Scales a path so its bounds are exactly w x h with the top-left corner at (0, 0). */
function fitInto(p: Path, w: number, h: number): Path {
  const xs = p.map(q => q[0]), ys = p.map(q => q[1])
  const x0 = Math.min(...xs), y0 = Math.min(...ys)
  const bw = Math.max(...xs) - x0 || 1, bh = Math.max(...ys) - y0 || 1
  return p.map(([x, y]) => [((x - x0) / bw) * w, ((y - y0) / bh) * h] as Point)
}

function roundedRect(w: number, h: number, radius: number): Path {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2))
  if (r < 0.01) return close([[0, 0], [w, 0], [w, h], [0, h]])
  const n = Math.max(2, Math.ceil(segmentsFor(r) / 4))
  const out: Path = []
  // corner centres clockwise from top-right, each sweeping 90 degrees (SVG y down)
  const corners: [number, number, number][] = [
    [w - r, r, -90], [w - r, h - r, 0], [r, h - r, 90], [r, r, 180],
  ]
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= n; i++) {
      const a = ((a0 + (90 * i) / n) * Math.PI) / 180
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
    }
  }
  return close(out)
}

function ellipse(w: number, h: number): Path {
  // a multiple of 4, so the points at the far left/right/top/bottom are hit exactly
  const n = Math.ceil(segmentsFor(Math.max(w, h) / 2) / 4) * 4
  const out: Path = []
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n
    out.push([w / 2 + (w / 2) * Math.cos(a), h / 2 + (h / 2) * Math.sin(a)])
  }
  return close(out)
}

/** Regular polygon or star, first corner pointing up, stretched to w x h. */
function radial(count: number, inner: number | null): Path {
  const pts: Path = []
  const k = inner === null ? count : count * 2
  for (let i = 0; i < k; i++) {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / k
    const r = inner !== null && i % 2 === 1 ? inner : 1
    pts.push([r * Math.cos(a), r * Math.sin(a)])
  }
  return close(pts)
}

function heart(w: number, h: number): Path {
  const n = segmentsFor(Math.max(w, h) / 2)
  const out: Path = []
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n
    const x = 16 * Math.sin(t) ** 3
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))
    out.push([x, y])
  }
  return fitInto(close(out), w, h)
}

export function clampSides(n: number | undefined, fallback: number): number {
  const v = Math.round(n ?? fallback)
  return Math.max(MIN_SIDES, Math.min(MAX_SIDES, Number.isFinite(v) ? v : fallback))
}

/** The shape's paths in mm, bounds starting at (0, 0). */
export function shapePaths(s: ShapeSpec): PathList {
  const w = Math.max(0.1, s.w), h = Math.max(0.1, s.h)
  switch (s.kind) {
    case 'rect': return [roundedRect(w, h, s.radius ?? 0)]
    case 'ellipse': return [ellipse(w, h)]
    case 'polygon': return [fitInto(radial(clampSides(s.sides, 6), null), w, h)]
    case 'star': {
      const inner = Math.max(0.1, Math.min(0.95, s.inner ?? 0.45))
      return [fitInto(radial(clampSides(s.sides, 5), inner), w, h)]
    }
    case 'heart': return [heart(w, h)]
    case 'line': return [[[0, 0], [w, 0]]]
  }
}

/** Height / width of the undistorted regular polygon or star. */
export function naturalAspect(s: ShapeSpec): number {
  if (s.kind !== 'polygon' && s.kind !== 'star') return s.h / s.w
  const p = s.kind === 'polygon'
    ? radial(clampSides(s.sides, 6), null)
    : radial(clampSides(s.sides, 5), Math.max(0.1, Math.min(0.95, s.inner ?? 0.45)))
  const xs = p.map(q => q[0]), ys = p.map(q => q[1])
  return (Math.max(...ys) - Math.min(...ys)) / (Math.max(...xs) - Math.min(...xs))
}

/** A new shape of the given kind with its default size, undistorted. */
export function defaultShape(kind: ShapeKind): ShapeSpec {
  const s = { ...SHAPES.find(x => x.kind === kind)!.spec }
  if (kind === 'polygon' || kind === 'star') s.h = Math.round(s.w * naturalAspect(s) * 100) / 100
  return s
}
