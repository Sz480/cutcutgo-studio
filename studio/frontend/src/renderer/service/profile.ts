// Reference of a $VS test move: the trapezoidal profile the firmware follows.

/** Distance along the path (mm) at time t (s) for length L, speed v and acceleration a. */
export function trapezoid(t: number, L: number, v: number, a: number): number {
  if (t <= 0 || L <= 0) return 0
  let tAcc = v / a
  let vPeak = v
  if (a * tAcc * tAcc > L) {           // never reaches v: triangular profile
    vPeak = Math.sqrt(a * L)
    tAcc = vPeak / a
  }
  const dAcc = 0.5 * a * tAcc * tAcc
  const tCruise = (L - 2 * dAcc) / vPeak
  const tEnd = 2 * tAcc + tCruise
  if (t < tAcc) return 0.5 * a * t * t
  if (t < tAcc + tCruise) return dAcc + vPeak * (t - tAcc)
  if (t < tEnd) {
    const td = tEnd - t
    return L - 0.5 * a * td * td
  }
  return L
}

export interface TraceSeries {
  tMs: number[]
  actualMm: number[]
  referenceMm: number[]
  errorMm: number[]
  drive: number[]
}

/** Position, reference, following error (reference - actual) and drive of one run. */
export function traceSeries(
  counts: number[], drive: number[], dtMs: number, countsPerMm: number,
  commandCounts: number, speed: number, accel: number,
): TraceSeries {
  const sign = commandCounts < 0 ? -1 : 1
  const L = Math.abs(commandCounts) / countsPerMm
  const tMs = counts.map((_, k) => k * dtMs)
  const actualMm = counts.map(c => c / countsPerMm)
  const referenceMm = tMs.map(t => sign * trapezoid(t / 1000, L, speed, accel))
  const errorMm = referenceMm.map((r, k) => r - actualMm[k])
  return { tMs, actualMm, referenceMm, errorMm, drive: drive.slice(0, counts.length) }
}

export function maxAbs(v: number[]): number {
  return v.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
}
