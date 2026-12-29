import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PathList } from '../types'
import { fitView, toMm, zoomAt, type View } from '../view/viewport'
import { CUT_WIDTH_MM, MM_PER_IN, isMultiple, rulerSpec, tickIndices, type Unit } from '../view/units'
import { localShape, place, unionBox, type DocObject, type ObjectPatch } from '../doc/document'

const RULER = 22 // px
const CLICK_PX = 3 // movement below this is a click, not a drag

interface Props {
  objects: DocObject[]
  selected: string[]
  previewPaths: PathList | null   // optimised job paths, absolute mat coordinates
  matWidthMm: number
  matHeightMm: number
  onSelect: (ids: string[]) => void
  /** Called once before the first live change of a drag (one undo step per drag). */
  onBeginEdit: () => void
  /** Live changes while dragging (not recorded in the undo history). */
  onLiveUpdate: (patches: Record<string, ObjectPatch>) => void
  onCursor?: (mm: [number, number] | null) => void
  onZoom?: (pxPerMm: number) => void
  /** Increase to make the canvas fit the whole mat again. */
  fitToken?: number
  unit: Unit
}

type Drag =
  | { kind: 'move'; px: number; py: number; start: Record<string, { x: number; y: number }>; begun: boolean;
      clickSelect: string[] | null }
  | { kind: 'scale'; px: number; id: string; startScale: number; w: number; begun: boolean }
  | { kind: 'pan'; px: number; py: number; view: View; moved: boolean }

export function MatCanvas({
  objects, selected, previewPaths, matWidthMm, matHeightMm,
  onSelect, onBeginEdit, onLiveUpdate, onCursor, onZoom, fitToken = 0, unit,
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

  const placed = useMemo(() => objects.map(place), [objects])
  const selSet = new Set(selected)
  const selBoxes = placed.filter(p => selSet.has(p.obj.id)).map(p => p.box)
  const selBox = unionBox(selBoxes)
  const single = selected.length === 1 ? placed.find(p => p.obj.id === selected[0]) ?? null : null

  const local = (e: React.PointerEvent) => {
    const r = hostRef.current!.getBoundingClientRect()
    return [e.clientX - r.left - RULER, e.clientY - r.top - RULER] as const
  }

  /** Topmost visible object under the mat point. */
  const hit = (mx: number, my: number): string | null => {
    for (let i = placed.length - 1; i >= 0; i--) {
      const { box, obj } = placed[i]
      if (!obj.visible) continue
      const pad = 2 / view.scale   // 2 px tolerance for thin objects
      if (mx >= box.x - pad && mx <= box.x + box.w + pad && my >= box.y - pad && my <= box.y + box.h + pad) return obj.id
    }
    return null
  }

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const [px, py] = local(e)
    const [mx, my] = toMm(view, px, py)
    e.currentTarget.setPointerCapture(e.pointerId)
    const id = e.button === 0 ? hit(mx, my) : null
    if (!id) {
      setDrag({ kind: 'pan', px, py, view, moved: false })
      return
    }
    let sel = selected
    let clickSelect: string[] | null = null
    if (e.shiftKey || e.ctrlKey) {
      // Toggle on click (decided on release, so a drag does not toggle).
      clickSelect = selSet.has(id) ? selected.filter(s => s !== id) : [...selected, id]
      if (!selSet.has(id)) { sel = clickSelect; onSelect(sel); clickSelect = null }
    } else if (!selSet.has(id)) {
      sel = [id]
      onSelect(sel)
    } else if (selected.length > 1) {
      clickSelect = [id]   // plain click inside a multi-selection selects only this one
    }
    const start: Record<string, { x: number; y: number }> = {}
    for (const o of objects) if (sel.includes(o.id)) start[o.id] = { x: o.x, y: o.y }
    setDrag({ kind: 'move', px, py, start, begun: false, clickSelect })
  }

  const onHandleDown = (e: React.PointerEvent) => {
    if (!single) return
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    const [px] = local(e)
    setDrag({ kind: 'scale', px, id: single.obj.id, startScale: single.obj.scale, w: single.box.w, begun: false })
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const [px, py] = local(e)
    onCursor?.(toMm(view, px, py))
    if (!drag) return
    if (drag.kind === 'pan') {
      const moved = drag.moved || Math.hypot(px - drag.px, py - drag.py) > CLICK_PX
      setView({ ...drag.view, ox: drag.view.ox + px - drag.px, oy: drag.view.oy + py - drag.py })
      if (moved !== drag.moved) setDrag({ ...drag, moved })
      return
    }
    if (drag.kind === 'move') {
      if (!drag.begun && Math.hypot(px - drag.px, py - drag.py) <= CLICK_PX) return
      if (!drag.begun) { onBeginEdit(); setDrag({ ...drag, begun: true, clickSelect: null }) }
      const dx = (px - drag.px) / view.scale
      const dy = (py - drag.py) / view.scale
      const patches: Record<string, ObjectPatch> = {}
      for (const [id, p] of Object.entries(drag.start)) {
        patches[id] = { x: Math.round((p.x + dx) * 10) / 10, y: Math.round((p.y + dy) * 10) / 10 }
      }
      onLiveUpdate(patches)
      return
    }
    if (drag.kind === 'scale' && drag.w > 0) {
      if (!drag.begun) { onBeginEdit(); setDrag({ ...drag, begun: true }) }
      const w = Math.max(1, drag.w + (px - drag.px) / view.scale)
      onLiveUpdate({ [drag.id]: { scale: Math.round(drag.startScale * (w / drag.w) * 1000) / 1000 } })
    }
  }

  const endDrag = () => {
    if (drag?.kind === 'pan' && !drag.moved) onSelect([])            // click on empty mat
    if (drag?.kind === 'move' && !drag.begun && drag.clickSelect) onSelect(drag.clickSelect)
    setDrag(null)
  }

  const s = view.scale
  const plotW = Math.max(0, size.w - RULER)
  const plotH = Math.max(0, size.h - RULER)
  const cursor = drag?.kind === 'pan' && drag.moved ? 'grabbing' : drag?.kind === 'move' && drag.begun ? 'move' : 'default'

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
          <MatBackground w={matWidthMm} h={matHeightMm} unit={unit} />

          {objects.map(o => o.visible && (
            <g key={o.id} transform={`translate(${o.x} ${o.y})`}>
              <Shape paths={localShape(o)} selected={selSet.has(o.id)} />
            </g>
          ))}

          {previewPaths && (
            <g>
              {previewPaths.filter(p => p.length >= 2).map((p, i) => (
                <polyline key={i} points={p.map(pt => `${pt[0]},${pt[1]}`).join(' ')}
                  fill="none" stroke="#ef4444" strokeWidth={1.2} vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round" />
              ))}
            </g>
          )}

          <g pointerEvents="none">
            {selected.length > 1 && selBoxes.map((b, i) => (
              <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} fill="none" stroke="#93c5fd"
                strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="2 3" />
            ))}
            {selBox && (
              <rect x={selBox.x} y={selBox.y} width={selBox.w} height={selBox.h}
                fill="none" stroke="#3b82f6" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="5 4" />
            )}
          </g>
        </g>

        {single && (
          <rect
            x={view.ox + (single.box.x + single.box.w) * s - 6}
            y={view.oy + (single.box.y + single.box.h) * s - 6}
            width={12} height={12} rx={3}
            fill="#3b82f6" stroke="#fff" strokeWidth={2}
            style={{ cursor: 'nwse-resize' }}
            onPointerDown={onHandleDown}
          >
            <title>Ziehen zum Skalieren</title>
          </rect>
        )}
      </svg>

      <Rulers view={view} w={plotW} h={plotH} unit={unit} />
    </div>
  )
}

/** One object's polylines; memoised so moving other objects does not redraw it. */
const Shape = memo(function Shape({ paths, selected }: { paths: PathList; selected: boolean }) {
  return (
    <>
      {paths.filter(p => p.length >= 2).map((p, i) => (
        <polyline key={i} points={p.map(pt => `${pt[0]},${pt[1]}`).join(' ')}
          fill="none" stroke={selected ? '#1d4ed8' : '#1f2937'} strokeWidth={1.4} vectorEffect="non-scaling-stroke"
          strokeLinejoin="round" strokeLinecap="round" />
      ))}
    </>
  )
})

function MatBackground({ w, h, unit }: { w: number; h: number; unit: Unit }) {
  // Grid like the real mat: 1 inch squares (or 1 cm with a stronger line every 5 cm).
  const step = unit === 'in' ? MM_PER_IN : 10
  const strong = (mm: number) => (unit === 'in' ? true : isMultiple(mm, 50))
  const lines: JSX.Element[] = []
  for (let k = 1; k * step < w - 1e-6; k++) {
    const x = k * step
    lines.push(<line key={`x${k}`} x1={x} y1={0} x2={x} y2={h}
      stroke={strong(x) ? '#94a3b8' : '#d6dee8'} strokeWidth={strong(x) ? 0.9 : 0.6} vectorEffect="non-scaling-stroke" />)
  }
  for (let k = 1; k * step < h - 1e-6; k++) {
    const y = k * step
    lines.push(<line key={`y${k}`} x1={0} y1={y} x2={w} y2={y}
      stroke={strong(y) ? '#94a3b8' : '#d6dee8'} strokeWidth={strong(y) ? 0.9 : 0.6} vectorEffect="non-scaling-stroke" />)
  }
  const usableW = Math.min(w, CUT_WIDTH_MM)
  return (
    <g pointerEvents="none">
      <defs>
        <pattern id="noreach" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="4" stroke="#cbd5e1" strokeWidth="1.2" />
        </pattern>
      </defs>
      <rect x={-6} y={-6} width={w + 12} height={h + 12} rx={4} fill="#bfd4ea" />
      <rect x={0} y={0} width={w} height={h} fill="#f8fafc" />
      {lines}
      {usableW < w && (
        <g>
          <rect x={usableW} y={0} width={w - usableW} height={h} fill="url(#noreach)" opacity={0.9} />
          <line x1={usableW} y1={0} x2={usableW} y2={h} stroke="#f59e0b" strokeWidth={1}
            strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          <title>Rechts davon erreicht der Stift nichts mehr (Schlitten höchstens 343 mm)</title>
        </g>
      )}
      <rect x={0} y={0} width={w} height={h} fill="none" stroke="#64748b" strokeWidth={1} vectorEffect="non-scaling-stroke" />
    </g>
  )
}

function Rulers({ view, w, h, unit }: { view: View; w: number; h: number; unit: Unit }) {
  const { minor, mid, major } = rulerSpec(unit, view.scale)
  const unitMm = unit === 'in' ? MM_PER_IN : 10
  const [x0, y0] = toMm(view, 0, 0)
  const [x1, y1] = toMm(view, w, h)
  const len = (mm: number) => (isMultiple(mm, major) ? RULER : isMultiple(mm, mid) ? 10 : 5)
  const label = (mm: number) => `${Math.round(mm / unitMm)}`
  return (
    <svg className="absolute inset-0 pointer-events-none" width={w + RULER} height={h + RULER}>
      <rect x={0} y={0} width={w + RULER} height={RULER} className="fill-neutral-800" />
      <rect x={0} y={0} width={RULER} height={h + RULER} className="fill-neutral-800" />
      {tickIndices(x0, x1, minor).map(k => {
        const t = k * minor
        const x = RULER + view.ox + t * view.scale
        return (
          <g key={`rx${k}`}>
            <line x1={x} y1={RULER - len(t)} x2={x} y2={RULER} className="stroke-neutral-500" strokeWidth={1} />
            {isMultiple(t, major) && <text x={x + 3} y={10} fontSize={10} className="fill-neutral-400">{label(t)}</text>}
          </g>
        )
      })}
      {tickIndices(y0, y1, minor).map(k => {
        const t = k * minor
        const y = RULER + view.oy + t * view.scale
        return (
          <g key={`ry${k}`}>
            <line x1={RULER - len(t)} y1={y} x2={RULER} y2={y} className="stroke-neutral-500" strokeWidth={1} />
            {isMultiple(t, major) && (
              // Rotated like the X labels: the number starts just after its tick (below it).
              <text x={10} y={y + 3} fontSize={10} className="fill-neutral-400" textAnchor="end"
                transform={`rotate(-90 10 ${y + 3})`}>{label(t)}</text>
            )}
          </g>
        )
      })}
      <rect x={0} y={0} width={RULER} height={RULER} className="fill-neutral-900" />
      <text x={4} y={14} fontSize={9} className="fill-neutral-400">{unit}</text>
    </svg>
  )
}
