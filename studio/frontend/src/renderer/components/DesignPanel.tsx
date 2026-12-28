import type { Box } from '../view/viewport'
import { NumberField, Section, btnCls } from './ui'

interface Props {
  bounds: Box | null      // design bounds in mm before user scale
  scale: number
  xOffsetMm: number
  yOffsetMm: number
  matWidthMm: number
  matHeightMm: number
  onOffsetChange: (x: number, y: number) => void
  onScaleChange: (s: number) => void
}

export const MIN_SCALE = 0.1
export const MAX_SCALE = 5

/** Position and size of the design on the mat (tab "Design"). */
export function DesignPanel({
  bounds, scale, xOffsetMm, yOffsetMm, matWidthMm, matHeightMm, onOffsetChange, onScaleChange,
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
  const fits = x >= 0 && y >= 0 && x + w <= matWidthMm && y + h <= matHeightMm

  return (
    <div className="flex flex-col gap-4">
      <Section title="Position">
        <div className="flex gap-2">
          <NumberField label="X" value={x} onCommit={v => setPos(v, y)} />
          <NumberField label="Y" value={y} onCommit={v => setPos(x, v)} />
        </div>
        <div className="flex gap-2">
          <button className={`${btnCls} flex-1 bg-neutral-700 hover:bg-neutral-600`}
            onClick={() => setPos(10, 10)}>Oben links</button>
          <button className={`${btnCls} flex-1 bg-neutral-700 hover:bg-neutral-600`}
            onClick={() => setPos((matWidthMm - w) / 2, (matHeightMm - h) / 2)}>Zentrieren</button>
        </div>
      </Section>

      <Section title="Größe (proportional)">
        <div className="flex gap-2">
          <NumberField label="Breite" value={w} min={0.1}
            onCommit={v => bounds.w > 0 && setScaleKeepCorner(v / bounds.w)} />
          <NumberField label="Höhe" value={h} min={0.1}
            onCommit={v => bounds.h > 0 && setScaleKeepCorner(v / bounds.h)} />
        </div>
        <NumberField label="Skalierung" value={scale * 100} step={1} suffix="%" min={MIN_SCALE * 100}
          onCommit={v => setScaleKeepCorner(v / 100)} />
        <div className="flex gap-2">
          <button className={`${btnCls} flex-1 bg-neutral-700 hover:bg-neutral-600`}
            onClick={() => setScaleKeepCorner(1)}>Originalgröße</button>
          <button className={`${btnCls} flex-1 bg-neutral-700 hover:bg-neutral-600`}
            onClick={() => setScaleKeepCorner(Math.min((matWidthMm - 20) / bounds.w, (matHeightMm - 20) / bounds.h))}>
            Auf Matte einpassen
          </button>
        </div>
      </Section>

      {!fits && (
        <p className="text-xs text-amber-400">Das Design ragt über die Matte hinaus.</p>
      )}
    </div>
  )
}
