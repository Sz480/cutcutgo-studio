import { describe, it, expect } from 'vitest'
import { bbox, fitView, rulerSteps, ticks, toMm, zoomAt } from '../src/renderer/view/viewport'

describe('viewport', () => {
  it('fits the whole mat centred', () => {
    const v = fitView(304.8, 304.8, 800, 600, 20)
    expect(v.scale).toBeCloseTo(560 / 304.8)
    const [x0, y0] = toMm(v, (800 - 304.8 * v.scale) / 2, 20)
    expect(x0).toBeCloseTo(0)
    expect(y0).toBeCloseTo(0)
  })

  it('keeps the point under the cursor when zooming', () => {
    const v = { scale: 2, ox: 30, oy: 40 }
    const before = toMm(v, 300, 200)
    const z = zoomAt(v, 2.5, 300, 200)
    expect(z.scale).toBe(5)
    const after = toMm(z, 300, 200)
    expect(after[0]).toBeCloseTo(before[0])
    expect(after[1]).toBeCloseTo(before[1])
  })

  it('clamps the zoom', () => {
    expect(zoomAt({ scale: 30, ox: 0, oy: 0 }, 10, 0, 0).scale).toBe(40)
    expect(zoomAt({ scale: 0.5, ox: 0, oy: 0 }, 0.01, 0, 0).scale).toBe(0.3)
  })

  it('chooses readable ruler steps', () => {
    expect(rulerSteps(2)).toEqual({ minor: 5, major: 50 })   // whole mat: labels every 5 cm
    expect(rulerSteps(10)).toEqual({ minor: 1, major: 5 })   // zoomed in
    const { minor, major } = rulerSteps(0.5)
    expect(minor * 0.5).toBeGreaterThanOrEqual(6)
    expect(major * 0.5).toBeGreaterThanOrEqual(50)
  })

  it('lists ticks inside a range', () => {
    expect(ticks(-3, 21, 10)).toEqual([0, 10, 20])
    expect(ticks(0.5, 2.5, 1)).toEqual([1, 2])
  })

  it('computes bounds', () => {
    expect(bbox([[[1, 2], [5, 9]], [[-1, 4]]])).toEqual({ x: -1, y: 2, w: 6, h: 7 })
    expect(bbox([])).toBeNull()
    expect(bbox(null)).toBeNull()
  })
})
