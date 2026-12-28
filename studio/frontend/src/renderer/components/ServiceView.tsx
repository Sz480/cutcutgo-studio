import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { api, errorText } from '../api/client'
import type { DeviceStatus, IoReading, ServoAxisParams, ServoSettings } from '../types'
import { STEP_SIZES, type TeachPanelState } from '../hooks/useTeachPanel'
import { Segmented, btnCls, inputCls } from './ui'

interface Props {
  device: DeviceStatus
  jobBusy: boolean
  machine: TeachPanelState
}

const smallBtn = `${btnCls} bg-neutral-700 hover:bg-neutral-600`
const AXIS_COLOR = { x: '#338ced', y: '#e76624' } as const
const primaryBtn = `${btnCls} bg-blue-600 hover:bg-blue-500 text-white`
// Jog pad key: no text padding, icon centred by flexbox (emoji glyphs carry extra line height).
const padBtn = 'w-11 h-11 p-0 flex items-center justify-center rounded bg-neutral-700 hover:bg-neutral-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const PadIcon = ({ children }: { children: string }) => (
  <span aria-hidden className="block text-[22px] leading-none select-none">{children}</span>
)

function Card({ title, children, right, collapsible, open = true, onToggle }: {
  title: string; children: ReactNode; right?: ReactNode
  collapsible?: boolean; open?: boolean; onToggle?: () => void
}) {
  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-4 flex flex-col gap-3 min-w-0">
      <header className="flex items-center gap-2">
        {collapsible ? (
          <button onClick={onToggle} aria-expanded={open}
            className="flex items-center gap-2 text-sm font-semibold text-neutral-100 hover:text-white">
            <svg viewBox="0 0 16 16" aria-hidden className={`w-3.5 h-3.5 text-neutral-400 transition-transform ${open ? 'rotate-90' : ''}`}>
              <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {title}
          </button>
        ) : (
          <h2 className="text-sm font-semibold text-neutral-100">{title}</h2>
        )}
        <div className="flex-1" />
        {open && right}
      </header>
      {open && children}
    </section>
  )
}

function Msg({ text, kind = 'error' }: { text: string | null; kind?: 'error' | 'info' }) {
  if (!text) return null
  return <p className={`text-xs ${kind === 'error' ? 'text-red-400' : 'text-neutral-400'}`}>{text}</p>
}

/** Service screen: machine control, servo settings, terminal. */
export function ServiceView({ device, jobBusy, machine }: Props) {
  const ready = device.connected && !jobBusy
  if (!device.connected) {
    return (
      <div className="flex-1 flex items-center justify-center text-neutral-400 text-sm">
        Für den Service-Bereich zuerst die Maschine verbinden (oben rechts).
      </div>
    )
  }
  return (
    <div className="flex-1 overflow-y-auto bg-neutral-950 p-4">
      <div className="grid gap-4 grid-cols-1 xl:grid-cols-[22rem_minmax(0,1fr)] max-w-[110rem] mx-auto">
        <div className="flex flex-col gap-4">
          <MachineCard machine={machine} disabled={!ready} />
          <SensorCard device={device} disabled={!ready || machine.busy} />
        </div>
        <div className="flex flex-col gap-4 min-w-0">
          <TerminalCard machine={machine} disabled={!ready} />
          {device.servo ? (
            <>
              <ServoCard disabled={!ready} />
            </>
          ) : (
            <Card title="Regelung">
              <p className="text-sm text-amber-400">
                Diese Firmware hat keinen Servoantrieb. Die Regelung braucht Firmware 1.0.0 oder neuer.
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}

// ── machine control ──────────────────────────────────────────────────────────

function MachineCard({ machine, disabled }: { machine: TeachPanelState; disabled: boolean }) {
  const { position, stepMm, busy, setStepMm, jog, home, setTool } = machine
  const off = disabled || busy
  const toolText = position.tool_state === 'up' ? 'oben' : position.tool_state === 'pen' ? 'Stift unten' : 'Messer unten'
  const pad = (label: string, dx: number, dy: number, title: string) => (
    <button className={padBtn} disabled={off} title={title} aria-label={title}
      onClick={() => jog(dx * stepMm, dy * stepMm)}><PadIcon>{label}</PadIcon></button>
  )
  return (
    <Card title="Maschine" right={<span className="text-xs text-neutral-400 tabular-nums">X {position.x_mm.toFixed(1)} · Y {position.y_mm.toFixed(1)} mm</span>}>
      <div className="flex gap-4 items-start">
        <div className="grid grid-cols-3 gap-1">
          <span />{pad('🔼', 0, 1, 'Y vor')}<span />
          {pad('◀️', -1, 0, 'X nach links')}
          <button className={padBtn} disabled={off} onClick={home} title="Referenzfahrt ($H)" aria-label="Home"><PadIcon>🏠</PadIcon></button>
          {pad('▶️', 1, 0, 'X nach rechts')}
          <span />{pad('🔽', 0, -1, 'Y zurück')}<span />
        </div>
        <div className="flex flex-col gap-2 flex-1">
          <span className="text-xs text-neutral-400">Schrittweite</span>
          <Segmented value={String(stepMm)} options={STEP_SIZES.map(s => ({ value: String(s), label: `${s} mm` }))}
            onChange={v => setStepMm(Number(v) as typeof stepMm)} />
          <span className="text-xs text-neutral-400 mt-1">Werkzeug: {toolText}</span>
          <div className="flex gap-1">
            <button className={`${smallBtn} flex-1 text-xs`} disabled={off} onClick={() => setTool('up')}>Hoch</button>
            <button className={`${smallBtn} flex-1 text-xs`} disabled={off} onClick={() => setTool('pen')}>Stift</button>
            <button className={`${smallBtn} flex-1 text-xs`} disabled={off} onClick={() => setTool('blade')}>Messer</button>
          </div>
        </div>
      </div>
    </Card>
  )
}

// ── sensor / inputs ($IO) ────────────────────────────────────────────────────

const SENSOR_KEY = 'cutcutgo.serviceSensor.v1'
const PORT_NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
/** Spread (max - min) of an analog input above which it counts as "changing". */
const ADC_CHANGING = 24

function changedBits(a: number, b: number): number[] {
  const out: number[] = []
  for (let i = 0; i < 32; i++) if (((a ^ b) >>> i) & 1) out.push(i)
  return out
}

/**
 * Live view of all port pins and analog inputs (firmware 1.1.0, '$IO'), to find
 * the carriage sensor: switch it on, then cover / uncover the sensor or move
 * the carriage and watch which value changes. Read-only, nothing is switched.
 */
function SensorCard({ device, disabled }: { device: DeviceStatus; disabled: boolean }) {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(SENSOR_KEY) === '1' } catch { return false } })
  const [io, setIo] = useState<IoReading | null>(null)
  const [base, setBase] = useState<IoReading | null>(null)
  // Port bits that changed at any time since start (or the last reset).
  const [toggled, setToggled] = useState<Record<string, number>>({})
  const [range, setRange] = useState<{ min: number[]; max: number[] } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const supported = !!device.mat_firmware

  const toggle = (v: boolean) => {
    setOn(v)
    try { localStorage.setItem(SENSOR_KEY, v ? '1' : '0') } catch { /* ignore */ }
  }
  const reset = () => { setBase(null); setRange(null); setToggled({}) }

  useEffect(() => {
    if (!on || disabled || !supported) return
    let stop = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      try {
        const r = await api.getIo()
        if (stop) return
        setIo(r)
        setBase(b => {
          if (b) {
            setToggled(t => {
              const n = { ...t }
              for (const k of Object.keys(r.ports)) {
                if (b.ports[k]) n[k] = (n[k] ?? 0) | ((b.ports[k].port ^ r.ports[k].port) >>> 0)
              }
              return n
            })
          }
          return b ?? r
        })
        setRange(g => g && g.min.length === r.adc.length
          ? { min: g.min.map((m, i) => Math.min(m, r.adc[i])), max: g.max.map((m, i) => Math.max(m, r.adc[i])) }
          : { min: [...r.adc], max: [...r.adc] })
        setMsg(null)
      } catch (e: any) {
        // 409: another command owns the port right now (jog, status); just try again.
        if (!stop && e?.response?.status !== 409) setMsg(errorText(e))
      }
      if (!stop) timer = setTimeout(tick, 500)
    }
    tick()
    return () => { stop = true; if (timer) clearTimeout(timer) }
  }, [on, disabled, supported])

  const toggleBox = (
    <label className="flex items-center gap-1.5 text-xs text-neutral-300 cursor-pointer select-none">
      <input type="checkbox" checked={on} disabled={!supported} onChange={e => toggle(e.target.checked)} />
      Sensor anzeigen
    </label>
  )

  return (
    <Card title="Sensor / Eingänge" right={toggleBox}>
      {!supported ? (
        <p className="text-xs text-amber-400">Braucht Firmware 1.1.0 oder neuer.</p>
      ) : !on ? (
        <p className="text-xs text-neutral-400">
          Zeigt alle Eingänge der Maschine live an. Einschalten, dann den Sensor am Werkzeugschlitten
          abdecken / freigeben und schauen, welcher Wert sich ändert.
        </p>
      ) : !io ? (
        <p className="text-xs text-neutral-400">{disabled ? 'Wartet, bis die Maschine frei ist …' : 'Lese …'}</p>
      ) : (
        <>
          <div>
            <div className="flex items-center text-xs text-neutral-400 mb-1">
              <span className="flex-1">Analog-Eingänge (0…1023, min–max seit Start)</span>
              <button className="text-blue-400 hover:text-blue-300" onClick={reset}>Zurücksetzen</button>
            </div>
            <div className="grid grid-cols-4 gap-1 text-[11px] tabular-nums">
              {io.adc.map((v, i) => {
                const lo = range?.min[i] ?? v
                const hi = range?.max[i] ?? v
                const changing = v >= 0 && hi - lo > ADC_CHANGING
                return (
                  <div key={i} title={v === -1 ? 'Pin wird digital oder als Ausgang genutzt, nicht gemessen' : v < 0 ? 'Messung fehlgeschlagen (ADC antwortet nicht)' : `min ${lo} · max ${hi}`}
                    className={`rounded px-1.5 py-1 ${changing ? 'bg-amber-500/20 text-amber-200' : 'bg-neutral-800 text-neutral-300'}`}>
                    <span className="text-neutral-500">AN{i}</span>{' '}
                    {v === -1 ? <span className="text-neutral-600">–</span> : v < 0 ? <span className="text-red-400">×</span> : <span>{v}</span>}
                    {changing && <span aria-hidden className="text-amber-300"> ↕</span>}
                  </div>
                )
              })}
            </div>
          </div>
          {(() => {
            const moving = io.adc.map((v, i) => ({ i, v, lo: range?.min[i] ?? v, hi: range?.max[i] ?? v }))
              .filter(a => a.v >= 0 && a.hi - a.lo > ADC_CHANGING)
            return moving.length > 0 && (
              <p className="text-xs text-amber-300 tabular-nums -mt-1">
                Bewegt: {moving.map(a => `AN${a.i} ${a.lo}–${a.hi}`).join(' · ')}
              </p>
            )
          })()}
          <div>
            <div className="text-xs text-neutral-400 mb-1">Digitale Ports (geänderte Pins seit Start)</div>
            <div className="flex flex-col gap-0.5 text-[11px] font-mono">
              {PORT_NAMES.filter(n => io.ports[n]).map(n => {
                const p = io.ports[n]
                const bits = changedBits(toggled[n] ?? 0, 0)
                return (
                  <div key={n} className="flex gap-2" title={`ANSEL ${p.ansel.toString(16).toUpperCase()} · TRIS ${p.tris.toString(16).toUpperCase()}`}>
                    <span className="text-neutral-500 w-10">R{n}</span>
                    <span className="text-neutral-300">{p.port.toString(16).toUpperCase().padStart(4, '0')}</span>
                    <span className={bits.length ? 'text-amber-300' : 'text-neutral-600'}>
                      {bits.length ? bits.map(b => `R${n}${b}`).join(', ') : '–'}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
          <Msg text={msg} />
        </>
      )}
      {!io && <Msg text={msg} />}
    </Card>
  )
}

// ── servo settings ───────────────────────────────────────────────────────────

const PARAMS: { key: keyof ServoAxisParams; label: string; help: string }[] = [
  { key: 'd0', label: 'd0', help: 'Grundansteuerung in % gegen die Haftreibung' },
  { key: 'kff', label: 'kff', help: 'Vorsteuerung: % Ansteuerung pro Count/ms Sollgeschwindigkeit' },
  { key: 'kp', label: 'kp', help: 'Proportionalanteil: % Ansteuerung pro Count Schleppfehler' },
  { key: 'ki', label: 'ki', help: 'Integralanteil (0 = aus)' },
]

const SERVO_OPEN_KEY = 'cutcutgo.serviceServoOpen.v1'

function ServoCard({ disabled }: { disabled: boolean }) {
  const [settings, setSettings] = useState<ServoSettings | null>(null)
  const [defaults, setDefaults] = useState<{ x: ServoAxisParams; y: ServoAxisParams } | null>(null)
  const [edit, setEdit] = useState<{ x: ServoAxisParams; y: ServoAxisParams } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  // Collapsed by default; remembered per computer.
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(SERVO_OPEN_KEY) === '1' } catch { return false } })
  const toggle = () => setOpen(o => {
    try { localStorage.setItem(SERVO_OPEN_KEY, o ? '0' : '1') } catch { /* ignore */ }
    return !o
  })

  const apply = (s: ServoSettings | null) => {
    setSettings(s)
    if (s) setEdit({ x: { ...s.x }, y: { ...s.y } })
  }
  const run = useCallback(async (fn: () => Promise<{ settings: ServoSettings | null }>) => {
    setBusy(true); setMsg(null)
    try { apply((await fn()).settings) } catch (e) { setMsg(errorText(e)) } finally { setBusy(false) }
  }, [])

  useEffect(() => {
    run(async () => {
      const r = await api.getServo()
      if (r.defaults) setDefaults(r.defaults)
      return r
    })
  }, [run])

  const changed = !!(settings && edit) &&
    (['x', 'y'] as const).some(a => PARAMS.some(p => edit[a][p.key] !== settings[a][p.key]))
  const off = disabled || busy

  return (
    <Card title="Regelung (Servo)" collapsible open={open} onToggle={toggle} right={
      <button className={`${smallBtn} text-xs`} disabled={off} onClick={() => run(api.getServo)}>Neu lesen</button>
    }>
      {edit && settings ? (
        <>
          <table className="text-sm w-full max-w-xl">
            <thead>
              <tr className="text-xs text-neutral-400">
                <th className="text-left font-normal py-1">Achse</th>
                {PARAMS.map(p => <th key={p.key} className="text-left font-normal" title={p.help}>{p.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {(['x', 'y'] as const).map(axis => (
                <tr key={axis}>
                  <td className="py-1 pr-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ background: AXIS_COLOR[axis] }} />
                      {axis.toUpperCase()}
                    </span>
                  </td>
                  {PARAMS.map(p => {
                    const isDefault = defaults && Math.abs(edit[axis][p.key] - defaults[axis][p.key]) < 1e-6
                    return (
                      <td key={p.key} className="pr-2">
                        <input type="number" step={p.key === 'd0' ? 0.5 : 0.01} min={0}
                          value={edit[axis][p.key]}
                          onChange={e => setEdit({ ...edit, [axis]: { ...edit[axis], [p.key]: Number(e.target.value) } })}
                          className={`${inputCls} w-20 ${isDefault ? '' : 'border-amber-600'}`}
                          title={isDefault ? p.help : `${p.help} (Standard: ${defaults?.[axis][p.key]})`} />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap gap-2 items-center">
            <button className={primaryBtn} disabled={off || !changed}
              onClick={() => run(() => api.setServo(edit))}>Übernehmen</button>
            <button className={smallBtn} disabled={off || !changed} onClick={() => apply(settings)}>Verwerfen</button>
            <button className={smallBtn} disabled={off} onClick={() => run(api.servoDefaults)}>Standardwerte</button>
            <span className="text-xs text-neutral-500">Gilt bis zum Ausschalten der Maschine. Orange = abweichend vom Standard.</span>
          </div>
          <div className="flex flex-wrap gap-6 text-sm text-neutral-300 items-center">
            <span>Geschwindigkeitsfaktor: <b className="tabular-nums">{settings.speed_factor.toFixed(2)}</b>
              <span className="text-neutral-500 text-xs"> (wird vor jedem Job aus „Material → Geschwindigkeit“ gesetzt)</span></span>
            <span className="flex items-center gap-2">
              Antrieb für Jobs:
              <Segmented value={settings.servo_enabled ? 'servo' : 'burst'}
                options={[{ value: 'servo', label: 'Servo' }, { value: 'burst', label: 'Alt (Burst)' }]}
                onChange={v => !off && run(() => api.setServoMode(v === 'servo'))} />
            </span>
          </div>
        </>
      ) : (
        <Msg text={busy ? 'Lese Einstellungen…' : null} kind="info" />
      )}
      <Msg text={msg} />
    </Card>
  )
}

// ── terminal ─────────────────────────────────────────────────────────────────

function TerminalCard({ machine, disabled }: { machine: TeachPanelState; disabled: boolean }) {
  const [cmd, setCmd] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const hist = useRef<{ list: string[]; pos: number; draft: string }>({ list: [], pos: 0, draft: '' })
  const logRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [machine.cmdLog])
  const send = async () => {
    const c = cmd.trim()
    if (!c) return
    setMsg(null)
    const h = hist.current
    if (h.list[h.list.length - 1] !== c) h.list.push(c)
    if (h.list.length > 100) h.list.shift()
    h.pos = h.list.length; h.draft = ''
    try { await api.sendRawCommand(c); setCmd('') } catch (e) { setMsg(errorText(e)) }
  }
  // Arrow up/down walks through the sent commands; below the newest is the unsent draft.
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const h = hist.current
    if (e.key === 'Enter') { send(); return }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    if (h.pos === h.list.length) h.draft = cmd
    const pos = Math.max(0, Math.min(h.list.length, h.pos + (e.key === 'ArrowUp' ? -1 : 1)))
    if (pos === h.pos) return
    h.pos = pos
    setCmd(pos === h.list.length ? h.draft : h.list[pos])
  }
  return (
    <Card title="Terminal">
      <div ref={logRef} className="h-96 overflow-y-auto rounded bg-black/60 border border-neutral-800 p-2 font-mono text-[11px] leading-4 text-neutral-300">
        {machine.cmdLog.slice(-300).map((l, i) => (
          <div key={i} className={l.includes('<  ') ? 'text-neutral-500' : ''}>{l}</div>
        ))}
      </div>
      <div className="flex gap-2">
        <input value={cmd} onChange={e => setCmd(e.target.value)} onKeyDown={onKey}
          placeholder="z. B. $I, $VG, $POS" className={`${inputCls} flex-1 font-mono`} disabled={disabled} />
        <button className={smallBtn} disabled={disabled || !cmd.trim()} onClick={send}>Senden</button>
      </div>
      <p className="text-[11px] text-neutral-500">↑/↓: letzte Befehle. Gesperrt: Ctrl-X, !, $X, $RST, T2.</p>
      <Msg text={msg} />
    </Card>
  )
}
