// Display units. Everything is stored in mm; only the display changes.
export type Unit = 'in' | 'cm'

export const MM_PER_IN = 25.4

/** Carriage range used by the app: end stop at 345 mm (measured), jogging and jobs stop at 343 mm. */
export const X_JOG_MAX_MM = 343
/**
 * Usable width on the paper: what both tools reach (backend usable_width_mm: 343 mm minus the
 * tool's offset, pen 38 mm, blade 0), at most the mat. That covers the whole 12 inch mat.
 */
export const CUT_WIDTH_MM = X_JOG_MAX_MM - 38

export interface UnitSpec {
  unit: Unit
  /** mm per labelled ruler unit (1 inch or 1 cm). */
  mmPerUnit: number
  /** Field unit for numbers in panels. */
  fieldSuffix: string
  /** mm per field unit. */
  mmPerField: number
  fieldStep: number
  fieldDecimals: number
}

export const UNITS: Record<Unit, UnitSpec> = {
  in: { unit: 'in', mmPerUnit: MM_PER_IN, fieldSuffix: 'in', mmPerField: MM_PER_IN, fieldStep: 0.125, fieldDecimals: 3 },
  cm: { unit: 'cm', mmPerUnit: 10, fieldSuffix: 'mm', mmPerField: 1, fieldStep: 0.5, fieldDecimals: 1 },
}

/**
 * Ruler steps in mm for a zoom level (px per mm): minor tick, mid tick and labelled
 * major tick. Inch: subdivisions 1/16, 1/8, 1/4, 1/2 inch, labels every 1 or 2 inch.
 * Centimetre: 1 mm / 5 mm / 1 cm, coarser when zoomed out.
 */
export function rulerSpec(unit: Unit, pxPerMm: number): { minor: number; mid: number; major: number } {
  if (unit === 'in') {
    const fractions = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1]
    const minorIn = fractions.find(f => f * MM_PER_IN * pxPerMm >= 5) ?? 1
    const majorIn = MM_PER_IN * pxPerMm >= 40 ? 1 : 2
    return { minor: minorIn * MM_PER_IN, mid: Math.min(0.5, majorIn) * MM_PER_IN, major: majorIn * MM_PER_IN }
  }
  const minor = [1, 5, 10].find(s => s * pxPerMm >= 5) ?? 10
  const major = 10 * pxPerMm >= 30 ? 10 : 50
  return { minor, mid: Math.max(5, minor), major }
}

/** Integer tick positions k * step (mm) inside [fromMm, toMm]; k is returned to avoid float drift. */
export function tickIndices(fromMm: number, toMm: number, stepMm: number): number[] {
  const out: number[] = []
  for (let k = Math.ceil(fromMm / stepMm - 1e-9) + 0; k * stepMm <= toMm + 1e-9; k++) out.push(k)
  return out
}

/** True if mm is (numerically) a multiple of stepMm. */
export function isMultiple(mm: number, stepMm: number): boolean {
  const r = mm / stepMm
  return Math.abs(r - Math.round(r)) < 1e-6
}

export function formatLength(mm: number, unit: Unit): string {
  return unit === 'in' ? `${(mm / MM_PER_IN).toFixed(2)} in` : `${mm.toFixed(1)} mm`
}
