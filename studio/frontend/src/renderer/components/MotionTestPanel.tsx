import { useCallback, useState } from 'react'
import { api } from '../api/client'
import type { MotionPattern } from '../types'

interface Props {
  deviceConnected: boolean
  jobBusy: boolean
}

const PATTERNS: { id: MotionPattern; label: string }[] = [
  { id: 'x', label: 'Nur X' },
  { id: 'y', label: 'Nur Y' },
  { id: 'diagonal', label: 'Schräg (gekoppelt)' },
  { id: 'stairs', label: 'Schräg als Treppe' },
]

export function MotionTestPanel({ deviceConnected, jobBusy }: Props) {
  const [pattern, setPattern] = useState<MotionPattern>('diagonal')
  const [feed, setFeed] = useState(1500)
  const [stepMm, setStepMm] = useState(0.5)
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const start = useCallback(async () => {
    setRunning(true)
    setMessage(null)
    setError(null)
    try {
      const res = await api.motionTest({ pattern, feed, step_mm: stepMm })
      setMessage(res.message)
    } catch (e: any) {
      setError(e?.response?.data?.detail ?? 'Test fehlgeschlagen')
    } finally {
      setRunning(false)
    }
  }, [pattern, feed, stepMm])

  const stop = useCallback(() => { api.cancelJob().catch(() => {}) }, [])

  const disabled = !deviceConnected || jobBusy || running

  return (
    <details className="w-full text-sm text-white">
      <summary className="font-semibold text-base cursor-pointer select-none">
        Motortest
      </summary>
      <div className="flex flex-col gap-2 mt-2">
        <p className="text-gray-500 text-xs">
          Hörtest ohne Material: fährt erst Home, dann 60 × 30 mm hin und zurück
          (Werkzeug oben, Matte draußen lassen).
        </p>

        <label className="flex flex-col gap-1 text-xs text-gray-400">
          Muster
          <select
            value={pattern}
            onChange={e => setPattern(e.target.value as MotionPattern)}
            className="bg-gray-700 rounded px-2 py-1 text-white"
          >
            {PATTERNS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>

        <label className="flex items-center gap-2 text-xs text-gray-400">
          <span className="flex-1">Feedrate (1500–5000)</span>
          <input
            type="number" min={1500} max={5000} step={500} value={feed}
            onChange={e => setFeed(Math.max(1500, Math.min(5000, Number(e.target.value) || 1500)))}
            className="w-20 bg-gray-700 rounded px-2 py-1 text-white"
          />
        </label>

        {pattern === 'stairs' && (
          <label className="flex items-center gap-2 text-xs text-gray-400">
            <span className="flex-1">Stufe (mm)</span>
            <input
              type="number" min={0.1} max={5} step={0.1} value={stepMm}
              onChange={e => setStepMm(Math.max(0.1, Math.min(5, Number(e.target.value) || 0.5)))}
              className="w-20 bg-gray-700 rounded px-2 py-1 text-white"
            />
          </label>
        )}

        <div className="flex gap-2">
          <button
            onClick={start}
            disabled={disabled}
            className="flex-1 px-2 py-2 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40"
          >
            {running ? 'Läuft…' : 'Start'}
          </button>
          <button
            onClick={stop}
            disabled={!running}
            className="px-3 py-2 rounded bg-red-700 hover:bg-red-600 disabled:opacity-40"
          >
            Stopp
          </button>
        </div>

        {message && <p className="text-green-400 text-xs">{message}</p>}
        {error && <p className="text-red-400 text-xs">{error}</p>}
      </div>
    </details>
  )
}
