import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PathList } from '../types'
import { bbox, fitView, rulerSteps, ticks, toMm, zoomAt, type View } from '../view/viewport'

const RULER = 22 // px

interface Props {
  paths: PathList | null          // design in mm, before user scale and offset
  previewPaths: PathList | null   // optimised job paths (already scaled), drawn at the offset
  scale: number                   // user scale of the design
  xOffsetMm: number               // design origin on the mat
  yOffsetMm: number
  matWidthMm: number
  matHeightMm: number
  onOffsetChange: (x: number, y: number) => void
  onScaleChange: (s: number) => void
  onCursor?: (mm: [number, number] | null) => void
  onZoom?: (pxPerMm: number) => void
  /** Increase to make the canvas fit the whole mat again. */
  fitToken?: number
}

type Drag =
  | { kind: 'move'; px: number; py: number; ox: number; oy: number }
  | { kind: 'scale'; px: number; startScale: number; w: number }
  | { kind: 'pan'; px: number; py: number; view: View }

export function MatCanvas({
  paths, previewPaths, scale, xOffsetMm, yOffsetMm, matWidthMm, matHeightMm,
  onOffsetChange, onScaleChange, onCursor, onZoom, fitToken = 0,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })  // real size comes from the ResizeObserver
  const [view, setView] = useState<View>({ scale: 2, ox: 40, oy: 40 })
  const [drag, setDrag] = useState<Drag | null>(null)
  const fittedFor = useRef<string>('')

  // Track the available size.
  useLayoutEffect(() => {
    const el = hostRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  // Fit the mat on first layout, when the mat size changes or on request.
  useEffect(() => {
    const key = `${matWidthMm}x${matHeightMm}#${fitToken}`
    if (size.w < 50 || size.h < 50 || fittedFor.current === key) return
    fittedFor.current = key
    setView(fitView(matWidthMm, matHeightMm, size.w - RULER, size.h - RULER))
  }, [size, matWidthMm, matHeightMm, fitToken])

  useEffect(() => { onZoom?.(view.scale) }, [view.scale, onZoom])

  // Wheel zoom needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const factor = Math.exp(-e.deltaY * 0.0015)
      setView(v => zoomAt(v, factor, e.clientX - r.left - RULER, e.clientY - r.top - RULER))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const b = bbox(paths)
  const design = b
    ? { x: xOffsetMm + b.x * scale, y: yOffsetMm + b.y * scale, w: b.w * scale, h: b.h * scale }
    : null

  const local = (e: React.PointerEvent) => {
    const r = hostRef.current!.getBoundingClientRect()
    return [e.clientX - r.left - RULER, e.clientY - r.top - RULER] as const
  }

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const [px, py] = local(e)
    const [mx, my] = toMm(view, px, py)
    e.currentTarget.setPointerCapture(e.pointerId)
    const onDesign = design && e.button === 0 &&
      mx >= design.x && mx <= design.x + design.w && my >= design.y && my <= design.y + design.h
    if (onDesign) {
      setDrag({ kind: 'move', px, py, ox: xOffsetMm, oy: yOffsetMm })
    } else {
      setDrag({ kind: 'pan', px, py, view })
    }
  }

  const onHandleDown = (e: React.PointerEvent) => {
    if (!design || !b) return
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    const [px] = local(e)
    setDrag({ kind: 'scale', px, startScale: scale, w: b.w })
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const [px, py] = local(e)
    onCursor?.(toMm(view, px, py))
    if (!drag) return
    if (drag.kind === 'move') {
      const nx = drag.ox + (px - drag.px) / view.scale
      const ny = drag.oy + (py - drag.py) / view.scale
      onOffsetChange(Math.round(nx * 10) / 10, Math.round(ny * 10) / 10)
    } else if (drag.kind === 'pan') {
      setView({ ...drag.view, ox: drag.view.ox + px - drag.px, oy: drag.view.oy + py - drag.py })
    } else if (drag.kind === 'scale' && drag.w > 0) {
      onScaleChange(drag.startScale + (px - drag.px) / view.scale / drag.w)
    }
  }

  const endDrag = () => setDrag(null)

  const s = view.scale
  const plotW = Math.max(0, size.w - RULER)
  const plotH = Math.max(0, size.h - RULER)
  const cursor = drag?.kind === 'pan' ? 'grabbing' : drag?.kind === 'move' ? 'move' : 'default'

  return (
    <div ref={hostRef} className="relative flex-1 overflow-hidden bg-neutral-800 select-none">
      <svg
        className="absolute"
        style={{ left: RULER, top: RULER, cursor }}
        width={plotW}
        height={plotH}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => onCursor?.(null)}
      >
        <g transform={`translate(${view.ox} ${view.oy}) scale(${s})`}>
          <MatBackground w={matWidthMm} h={matHeightMm} scale={s} />

          {paths && (
            <g transform={`translate(${xOffsetMm} ${yOffsetMm}) scale(${scale})`}>
              {paths.filter(p => p.length >= 2).map((p, i) => (
                <polyline key={i} points={p.map(pt => `${pt[0]},${pt[1]}`).join(' ')}
                  fill="none" stroke="#1f2937" strokeWidth={1.4} vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round" strokeLinecap="round" />
              ))}
            </g>
          )}

          {previewPaths && (
            <g transform={`translate(${xOffsetMm} ${yOffsetMm})`}>
              {previewPaths.filter(p => p.length >= 2).map((p, i) => (
                <polyline key={i} points={p.map(pt => `${pt[0]},${pt[1]}`).join(' ')}
                  fill="none" stroke="#ef4444" strokeWidth={1.2} vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round" />
              ))}
            </g>
          )}

          {design && (
            <g pointerEvents="none">
              <rect x={design.x} y={design.y} width={design.w} height={design.h}
                fill="none" stroke="#3b82f6" strokeWidth={1} vectorEffect="non-scaling-stroke"
                strokeDasharray="5 4" />
            </g>
          )}
        </g>

        {design && (
          <rect
            x={view.ox + (design.x + design.w) * s - 6}
            y={view.oy + (design.y + design.h) * s - 6}
            width={12} height={12} rx={3}
            fill="#3b82f6" stroke="#fff" strokeWidth={2}
            style={{ cursor: 'nwse-resize' }}
            onPointerDown={onHandleDown}
          >
            <title>Ziehen zum Skalieren</title>
          </rect>
        )}
      </svg>

      <Rulers view={view} w={plotW} h={plotH} />
    </div>
  )
}

function MatBackground({ w, h, scale }: { w: number; h: number; scale: number }) {
  const minor = scale * 10 >= 8 ? 10 : 50
  const lines: JSX.Element[] = []
  for (let x = minor; x < w; x += minor) {
    const major = x % 50 === 0
    lines.push(<line key={`x${x}`} x1={x} y1={0} x2={x} y2={h}
      stroke={major ? '#94a3b8' : '#cbd5e1'} strokeWidth={major ? 1 : 0.6} vectorEffect="non-scaling-stroke" />)
  }
  for (let y = minor; y < h; y += minor) {
    const major = y % 50 === 0
    lines.push(<line key={`y${y}`} x1={0} y1={y} x2={w} y2={y}
      stroke={major ? '#94a3b8' : '#cbd5e1'} strokeWidth={major ? 1 : 0.6} vectorEffect="non-scaling-stroke" />)
  }
  return (
    <g pointerEvents="none">
      <rect x={-6} y={-6} width={w + 12} height={h + 12} rx={4} fill="#bfd4ea" />
      <rect x={0} y={0} width={w} height={h} fill="#f8fafc" />
      {lines}
      <rect x={0} y={0} width={w} height={h} fill="none" stroke="#64748b" strokeWidth={1} vectorEffect="non-scaling-stroke" />
    </g>
  )
}

function Rulers({ view, w, h }: { view: View; w: number; h: number }) {
  const { minor, major } = rulerSteps(view.scale)
  const [x0] = toMm(view, 0, 0)
  const [x1, y1] = toMm(view, w, h)
  const [, y0] = toMm(view, 0, 0)
  const label = (mm: number) => (major >= 10 ? `${mm / 10}` : `${mm}`)
  const unit = major >= 10 ? 'cm' : 'mm'
  const tickLen = (t: number) => (t % major === 0 ? RULER : t % (minor * 5) === 0 ? 10 : 5)
  return (
    <svg className="absolute inset-0 pointer-events-none" width={w + RULER} height={h + RULER}>
      <rect x={0} y={0} width={w + RULER} height={RULER} fill="#262626" />
      <rect x={0} y={0} width={RULER} height={h + RULER} fill="#262626" />
      {ticks(x0, x1, minor).map(t => {
        const x = RULER + view.ox + t * view.scale
        return (
          <g key={`rx${t}`}>
            <line x1={x} y1={RULER - tickLen(t)} x2={x} y2={RULER} stroke="#737373" strokeWidth={1} />
            {t % major === 0 && <text x={x + 3} y={10} fontSize={10} fill="#a3a3a3">{label(t)}</text>}
          </g>
        )
      })}
      {ticks(y0, y1, minor).map(t => {
        const y = RULER + view.oy + t * view.scale
        return (
          <g key={`ry${t}`}>
            <line x1={RULER - tickLen(t)} y1={y} x2={RULER} y2={y} stroke="#737373" strokeWidth={1} />
            {t % major === 0 && (
              <text x={10} y={y + 3} fontSize={10} fill="#a3a3a3" transform={`rotate(-90 10 ${y + 3})`}>{label(t)}</text>
            )}
          </g>
        )
      })}
      <rect x={0} y={0} width={RULER} height={RULER} fill="#1f1f1f" />
      <text x={3} y={14} fontSize={9} fill="#737373">{unit}</text>
    </svg>
  )
}
