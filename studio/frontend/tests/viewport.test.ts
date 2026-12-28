import { describe, it, expect } from 'vitest'
import { bbox, fitView, toMm, zoomAt } from '../src/renderer/view/viewport'
import { MM_PER_IN, isMultiple, rulerSpec, tickIndices } from '../src/renderer/view/units'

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

  it('inch rulers: fine fractions when zoomed in, inch labels', () => {
    const z = rulerSpec('in', 10)          // 10 px/mm: 1/16 in = 15.9 px
    expect(z.minor).toBeCloseTo(MM_PER_IN / 16)
    expect(z.major).toBeCloseTo(MM_PER_IN)
    const whole = rulerSpec('in', 2)       // whole mat
    expect(whole.minor * 2).toBeGreaterThanOrEqual(5)
    expect(whole.major).toBeCloseTo(MM_PER_IN)
  })

  it('cm rulers', () => {
    expect(rulerSpec('cm', 10)).toEqual({ minor: 1, mid: 5, major: 10 })
    expect(rulerSpec('cm', 1).major).toBe(50)
  })

  it('tick indices and multiples without float drift', () => {
    expect(tickIndices(-3, 21, 10)).toEqual([0, 1, 2])
    const k = tickIndices(0, 304.8, MM_PER_IN / 8)
    expect(k[k.length - 1]).toBe(96)
    expect(isMultiple(96 * MM_PER_IN / 8, MM_PER_IN)).toBe(true)
    expect(isMultiple(95 * MM_PER_IN / 8, MM_PER_IN)).toBe(false)
  })

  it('computes bounds', () => {
    expect(bbox([[[1, 2], [5, 9]], [[-1, 4]]])).toEqual({ x: -1, y: 2, w: 6, h: 7 })
    expect(bbox([])).toBeNull()
    expect(bbox(null)).toBeNull()
  })
})
