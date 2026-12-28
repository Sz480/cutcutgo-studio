// Screen <-> mat coordinates for the canvas. All mat values in mm, screen in CSS px.
// screen = origin + mm * scale

export interface View {
  scale: number    // px per mm
  ox: number       // screen x of mat x = 0
  oy: number       // screen y of mat y = 0
}

export const MIN_SCALE = 0.3
export const MAX_SCALE = 40

/** Whole mat visible and centred in a w x h px area with a margin in px. */
export function fitView(matW: number, matH: number, w: number, h: number, margin = 24): View {
  const scale = clamp(Math.min((w - 2 * margin) / matW, (h - 2 * margin) / matH), MIN_SCALE, MAX_SCALE)
  return { scale, ox: (w - matW * scale) / 2, oy: (h - matH * scale) / 2 }
}

/** Zoom by factor while the mat point under (px, py) stays under the cursor. */
export function zoomAt(v: View, factor: number, px: number, py: number): View {
  const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE)
  const k = scale / v.scale
  return { scale, ox: px - (px - v.ox) * k, oy: py - (py - v.oy) * k }
}

export function toMm(v: View, px: number, py: number): [number, number] {
  return [(px - v.ox) / v.scale, (py - v.oy) / v.scale]
}

/**
 * Ruler ticks for the visible range [fromMm, toMm]: minor step and labelled major step in mm,
 * chosen so that minor ticks are at least ~6 px and labels at least ~50 px apart.
 */
export function rulerSteps(scale: number): { minor: number; major: number } {
  const steps = [1, 5, 10, 50, 100, 500]
  const minor = steps.find(s => s * scale >= 6) ?? 500
  const major = steps.find(s => s >= minor * 5 && s * scale >= 50) ?? 500
  return { minor, major }
}

export function ticks(fromMm: number, toMm: number, step: number): number[] {
  const out: number[] = []
  const start = Math.ceil(fromMm / step) * step
  for (let t = start; t <= toMm + 1e-9; t += step) out.push(Math.round(t * 1000) / 1000 + 0)  // + 0 turns -0 into 0
  return out
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x))
}

export interface Box { x: number; y: number; w: number; h: number }

export function bbox(paths: [number, number][][] | null | undefined): Box | null {
  if (!paths) return null
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const p of paths) for (const [x, y] of p) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return minX === Infinity ? null : { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}
