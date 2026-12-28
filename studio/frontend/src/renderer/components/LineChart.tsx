import { useLayoutEffect, useMemo, useRef, useState } from 'react'

// Colours: the entity keeps its colour everywhere (X blue, Y orange); validated on the dark surface.
export const SERIES_COLOR = { x: '#338ced', y: '#e76624', reference: '#a3a3a3' } as const

export interface Series {
  name: string
  color: string
  values: number[]
  dashed?: boolean
}

interface Props {
  title: string
  unit: string                 // y unit for ticks and tooltip
  xMs: number[]                // shared x values (ms)
  series: Series[]
  height?: number
  decimals?: number
  /** Fixed y range; otherwise from the data (always including 0). */
  yDomain?: [number, number]
}

const PAD = { l: 44, r: 12, t: 8, b: 22 }

function niceStep(span: number, target: number): number {
  const raw = span / Math.max(1, target)
  const p = Math.pow(10, Math.floor(Math.log10(raw)))
  const m = raw / p
  return (m >= 5 ? 10 : m >= 2 ? 5 : m >= 1 ? 2 : 1) * p
}

/** Small line chart: thin lines, recessive grid, crosshair with a readout of every series. */
export function LineChart({ title, unit, xMs, series, height = 150, decimals = 2, yDomain }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(480)
  const [hover, setHover] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const [y0, y1] = useMemo(() => {
    if (yDomain) return yDomain
    let lo = 0, hi = 0
    for (const s of series) for (const v of s.values) { if (v < lo) lo = v; if (v > hi) hi = v }
    if (hi - lo < 1e-9) { hi += 1; lo -= 1 }
    const pad = (hi - lo) * 0.08
    return [lo - (lo < 0 ? pad : 0), hi + (hi > 0 ? pad : 0)]
  }, [series, yDomain])

  const n = xMs.length
  const xMax = n > 1 ? xMs[n - 1] : 1
  const iw = Math.max(10, width - PAD.l - PAD.r)
  const ih = height - PAD.t - PAD.b
  const sx = (ms: number) => PAD.l + (ms / xMax) * iw
  const sy = (v: number) => PAD.t + (1 - (v - y0) / (y1 - y0)) * ih

  const yStep = niceStep(y1 - y0, 4)
  const yTicks: number[] = []
  for (let v = Math.ceil(y0 / yStep) * yStep; v <= y1 + 1e-9; v += yStep) yTicks.push(Math.round(v / yStep) * yStep)
  const xStep = niceStep(xMax, 6)
  const xTicks: number[] = []
  for (let v = 0; v <= xMax + 1e-9; v += xStep) xTicks.push(v)

  const onMove = (e: React.PointerEvent) => {
    if (n === 0) return
    const r = (e.currentTarget as Element).getBoundingClientRect()
    const ms = ((e.clientX - r.left - PAD.l) / iw) * xMax
    let k = Math.round((ms / xMax) * (n - 1))
    k = Math.max(0, Math.min(n - 1, k))
    setHover(k)
  }

  const fmt = (v: number) => v.toFixed(decimals)
  const tipLeft = hover !== null ? Math.min(sx(xMs[hover]) + 10, width - 150) : 0

  return (
    <figure className="flex flex-col gap-1 min-w-0">
      <figcaption className="flex items-center gap-3 text-xs">
        <span className="text-neutral-300 font-medium">{title}</span>
        {series.length > 1 && series.map(s => (
          <span key={s.name} className="flex items-center gap-1 text-neutral-400">
            <svg width="16" height="6" aria-hidden>
              <line x1="0" y1="3" x2="16" y2="3" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? '4 3' : undefined} />
            </svg>
            {s.name}
          </span>
        ))}
      </figcaption>
      <div ref={ref} className="relative w-full" style={{ height }}>
        <svg width={width} height={height} onPointerMove={onMove} onPointerLeave={() => setHover(null)}
          role="img" aria-label={`${title}, ${series.map(s => s.name).join(', ')}`}>
          {yTicks.map(v => (
            <g key={`y${v}`}>
              <line x1={PAD.l} x2={PAD.l + iw} y1={sy(v)} y2={sy(v)}
                stroke={Math.abs(v) < 1e-9 ? '#525252' : '#2a2a2a'} strokeWidth={1} />
              <text x={PAD.l - 6} y={sy(v) + 3} textAnchor="end" fontSize={10} fill="#8a8a8a">
                {Number(v.toFixed(6))}
              </text>
            </g>
          ))}
          {xTicks.map(v => (
            <text key={`x${v}`} x={sx(v)} y={height - 6} textAnchor="middle" fontSize={10} fill="#8a8a8a">
              {v >= 1000 ? `${Number((v / 1000).toFixed(2))} s` : `${Math.round(v)} ms`}
            </text>
          ))}
          <text x={4} y={PAD.t + 8} fontSize={10} fill="#8a8a8a">{unit}</text>
          {series.map(s => (
            <polyline key={s.name} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round"
              strokeDasharray={s.dashed ? '5 4' : undefined}
              points={s.values.map((v, k) => `${sx(xMs[k])},${sy(v)}`).join(' ')} />
          ))}
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={sx(xMs[hover])} x2={sx(xMs[hover])} y1={PAD.t} y2={PAD.t + ih} stroke="#737373" strokeWidth={1} />
              {series.map(s => s.values[hover] !== undefined && (
                <circle key={s.name} cx={sx(xMs[hover])} cy={sy(s.values[hover])} r={4}
                  fill={s.color} stroke="#171717" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
        {hover !== null && (
          <div className="absolute top-1 pointer-events-none rounded border border-neutral-700 bg-neutral-900/95 px-2 py-1 text-[11px] text-neutral-200 shadow"
            style={{ left: tipLeft }}>
            <div className="text-neutral-400">{Math.round(xMs[hover])} ms</div>
            {series.map(s => (
              <div key={s.name} className="flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-full" style={{ background: s.color }} />
                <span className="text-neutral-400">{s.name}</span>
                <span className="ml-auto tabular-nums">{s.values[hover] !== undefined ? `${fmt(s.values[hover])} ${unit}` : '–'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </figure>
  )
}
