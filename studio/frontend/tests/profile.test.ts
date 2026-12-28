import { describe, it, expect } from 'vitest'
import { maxAbs, trapezoid, traceSeries } from '../src/renderer/service/profile'

describe('test move reference', () => {
  it('trapezoid: accelerate, cruise, brake', () => {
    // L 10 mm, v 25 mm/s, a 300 mm/s^2: t_acc 0.0833 s, d_acc 1.04 mm
    expect(trapezoid(0, 10, 25, 300)).toBe(0)
    expect(trapezoid(0.05, 10, 25, 300)).toBeCloseTo(0.375)
    expect(trapezoid(0.2, 10, 25, 300)).toBeCloseTo(1.0417 + 25 * (0.2 - 0.0833), 2)
    expect(trapezoid(10, 10, 25, 300)).toBe(10)
  })

  it('triangular when the speed is never reached', () => {
    const L = 1, a = 100           // v_peak = 10 < 50
    const tPeak = Math.sqrt(L / a)
    expect(trapezoid(tPeak, L, 50, a)).toBeCloseTo(0.5)
    expect(trapezoid(2 * tPeak, L, 50, a)).toBeCloseTo(1)
  })

  it('trace series for a move back to home', () => {
    const s = traceSeries([0, -10, -20], [0, -12.5, -5], 100, 10, -20, 10, 100)
    expect(s.tMs).toEqual([0, 100, 200])
    expect(s.actualMm.map(v => v + 0)).toEqual([0, -1, -2])
    expect(s.referenceMm[1]).toBeLessThan(0)
    expect(s.errorMm[0]).toBeCloseTo(0)
    expect(maxAbs([1, -3, 2])).toBe(3)
  })
})
