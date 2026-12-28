import type { Box } from '../view/viewport'
import { NumberField, Section, btnCls } from './ui'
import { CUT_WIDTH_MM, UNITS, type Unit } from '../view/units'

interface Props {
  bounds: Box | null      // design bounds in mm before user scale
  scale: number
  xOffsetMm: number
  yOffsetMm: number
  matWidthMm: number
  matHeightMm: number
  onOffsetChange: (x: number, y: number) => void
  onScaleChange: (s: number) => void
  unit: Unit
}

export const MIN_SCALE = 0.1
export const MAX_SCALE = 5

/** Position and size of the design on the mat (tab "Design"). */
export function DesignPanel({
  bounds, scale, xOffsetMm, yOffsetMm, matWidthMm, matHeightMm, onOffsetChange, onScaleChange, unit,
}: Props) {
  if (!bounds || bounds.w <= 0 && bounds.h <= 0) {
    return <p className="text-sm text-neutral-400">Noch kein Design. Öffne eine SVG- oder Bilddatei.</p>
  }

  // Shown position = top-left corner of the scaled design on the mat.
  const x = xOffsetMm + bounds.x * scale
  const y = yOffsetMm + bounds.y * scale
  const w = bounds.w * scale
  const h = bounds.h * scale
  const setPos = (nx: number, ny: number) => onOffsetChange(nx - bounds.x * scale, ny - bounds.y * scale)
  // Scaling keeps the top-left corner in place.
  const setScaleKeepCorner = (s: number) => {
    const ns = Math.max(MIN_SCALE, Math.min(MAX_SCALE, s))
    onScaleChange(ns)
    onOffsetChange(x - bounds.x * ns, y - bounds.y * ns)
  }
  const usableW = Math.min(matWidthMm, CUT_WIDTH_MM)
  const fits = x >= -0.05 && y >= -0.05 && x + w <= usableW + 0.05 && y + h <= matHeightMm + 0.05
  // Fields show the display unit; values stay in mm.
  const u = UNITS[unit]
  const f = (mm: number) => Number((mm / u.mmPerField).toFixed(u.fieldDecimals))
  const mm = (v: number) => v * u.mmPerField
  const fieldProps = { step: u.fieldStep, suffix: u.fieldSuffix }
  const margin = unit === 'in' ? 6.35 : 10   // 1/4 inch or 1 cm from the corner

  return (
    <div className="flex flex-col gap-4">
      <Section title="Position">
        <div className="flex gap-2">
          <NumberField label="X" value={f(x)} {...fieldProps} onCommit={v => setPos(mm(v), y)} />
          <NumberField label="Y" value={f(y)} {...fieldProps} onCommit={v => setPos(x, mm(v))} />
        </div>
        <div className="flex gap-2">
          <button className={`${btnCls} flex-1 bg-neutral-700 hover:bg-neutral-600`}
            onClick={() => setPos(margin, margin)}>Oben links</button>
          <button className={`${btnCls} flex-1 bg-neutral-700 hover:bg-neutral-600`}
            onClick={() => setPos((usableW - w) / 2, (matHeightMm - h) / 2)}>Zentrieren</button>
        </div>
      </Section>

      <Section title="Größe (proportional)">
        <div className="flex gap-2">
          <NumberField label="Breite" value={f(w)} min={0.001} {...fieldProps}
            onCommit={v => bounds.w > 0 && setScaleKeepCorner(mm(v) / bounds.w)} />
          <NumberField label="Höhe" value={f(h)} min={0.001} {...fieldProps}
            onCommit={v => bounds.h > 0 && setScaleKeepCorner(mm(v) / bounds.h)} />
        </div>
        <NumberField label="Skalierung" value={scale * 100} step={1} suffix="%" min={MIN_SCALE * 100}
          onCommit={v => setScaleKeepCorner(v / 100)} />
        <div className="flex gap-2">
          <button className={`${btnCls} flex-1 bg-neutral-700 hover:bg-neutral-600`}
            onClick={() => setScaleKeepCorner(1)}>Originalgröße</button>
          <button className={`${btnCls} flex-1 bg-neutral-700 hover:bg-neutral-600`}
            onClick={() => setScaleKeepCorner(Math.min((usableW - 2 * margin) / bounds.w, (matHeightMm - 2 * margin) / bounds.h))}>
            Auf Matte einpassen
          </button>
        </div>
      </Section>

      {!fits && (
        <p className="text-xs text-amber-400">
          Das Design liegt teilweise außerhalb des nutzbaren Bereichs (11,5 in breit). Dieser Teil wird nicht gefahren.
        </p>
      )}
    </div>
  )
}
