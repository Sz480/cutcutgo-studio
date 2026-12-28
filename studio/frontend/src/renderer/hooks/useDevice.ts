import { useState, useEffect, useCallback, useRef } from 'react'
import { api } from '../api/client'
import type { DeviceStatus } from '../types'

const POLL_INTERVAL_MS = 2000
// Auto-connect after the app starts: try as soon as the backend answers, then
// every few seconds until the machine is switched on. The driver finds the
// machine by its USB id, so a failed try opens no port. Stops after the first
// connection or a manual connect/disconnect.
const AUTO_CONNECT_RETRY_MS = 5000

export function useDevice() {
  const [status, setStatus] = useState<DeviceStatus>({
    connected: false,
    status: 'not_found',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const auto = useRef({ lastTry: 0, active: true, busy: false })

  const connect = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)   // background tries must not flicker the button
    try {
      const s = await api.connectDevice()
      setStatus(s)
      setError(null)
    } catch (e: any) {
      if (!quiet) setError(e?.response?.data?.detail ?? 'Connection failed')
    } finally {
      setLoading(false)
    }
  }, [])

  const refresh = useCallback(async () => {
    let s: DeviceStatus
    try {
      s = await api.deviceStatus()
      setStatus(s)
      setError(null)
    } catch {
      setError('Backend not reachable')
      return
    }
    const a = auto.current
    if (!a.active) return
    if (s.connected) { a.active = false; return }
    const now = Date.now()
    if (a.busy || now - a.lastTry < AUTO_CONNECT_RETRY_MS) return
    a.busy = true; a.lastTry = now
    try { await connect(true) } finally { a.busy = false }
  }, [connect])

  useEffect(() => {
    refresh()
    const id = setInterval(refresh, POLL_INTERVAL_MS)
    return () => clearInterval(id)
  }, [refresh])

  const manualConnect = useCallback(() => { auto.current.active = false; return connect() }, [connect])

  const disconnect = useCallback(async () => {
    auto.current.active = false
    await api.disconnectDevice()
    await refresh()
  }, [refresh])

  return { status, loading, error, connect: manualConnect, disconnect, refresh }
}
