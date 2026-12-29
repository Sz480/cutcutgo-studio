import { useCallback, useEffect, useState } from 'react'
import { api } from '../api/client'
import { MAT_STATE_LABEL, nextMatAction } from '../mat'
import type { MatState } from '../types'

interface Props {
  deviceConnected: boolean
  jobBusy: boolean
  /** Changes whenever a job starts or ends, so the mat state is re-read. */
  jobState: string
}

export function MatPanel({ deviceConnected, jobBusy, jobState }: Props) {
  const [matState, setMatState] = useState<MatState>('unknown')
  const [loadMm, setLoadMm] = useState(10)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!deviceConnected) {
      setMatState('unknown')
      return
    }
    api.getPosition().then(p => setMatState(p.mat_state ?? 'unknown')).catch(() => {})
    // Firmware 1.1.0 reports loads/unloads done with the up/down button in its
    // status; the backend keeps that, so re-read it (no serial traffic).
    const t = setInterval(() => {
      api.getPosition().then(p => setMatState(p.mat_state ?? 'unknown')).catch(() => {})
    }, 2000)
    return () => clearInterval(t)
  }, [deviceConnected, jobState])

  const press = useCallback(async (action: 'load' | 'eject') => {
    setBusy(true)
    setError(null)
    try {
      const p = await api.matMove(action, loadMm)
      setMatState(p.mat_state ?? 'unknown')
    } catch (e: any) {
      setError(e?.response?.data?.detail ?? 'Matte konnte nicht bewegt werden')
    } finally {
      setBusy(false)
    }
  }, [loadMm])

  const recommended = nextMatAction(matState)
  const disabled = !deviceConnected || jobBusy || busy
  const btn = (action: 'load' | 'eject', label: string) => (
    <button
      onClick={() => press(action)}
      disabled={disabled}
      className={`flex-1 px-2 py-2 rounded disabled:opacity-40 ${
        recommended === action
          ? 'bg-blue-600 hover:bg-blue-500 text-white'
          : 'bg-gray-600 hover:bg-gray-500 text-neutral-100'
      }`}
    >
      {busy ? '…' : label}
    </button>
  )

  return (
    <aside className="w-full flex flex-col gap-2 text-sm text-neutral-100">
      <h2 className="font-semibold text-base">Matte</h2>
      <p className="text-xs text-gray-400">
        Status: <span className="text-gray-200">{MAT_STATE_LABEL[matState]}</span>
      </p>

      <div className="flex gap-2">
        {btn('load', '▲ Einziehen')}
        {btn('eject', '▼ Ausfahren')}
      </div>

      <label className="flex items-center gap-2 text-xs text-gray-400">
        <span className="flex-1">Einzug (mm)</span>
        <input
          type="number"
          min={1}
          max={50}
          step={1}
          value={loadMm}
          onChange={e => {
            const v = Number(e.target.value)
            if (v > 0 && v <= 50) setLoadMm(v)
          }}
          className="w-16 bg-gray-700 rounded px-2 py-1 text-neutral-100"
        />
      </label>

      {error && <p className="text-red-400 text-xs">{error}</p>}
    </aside>
  )
}
