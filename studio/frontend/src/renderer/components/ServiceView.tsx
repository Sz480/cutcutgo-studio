import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, errorText } from '../api/client'
import type { DeviceStatus, ServoAxisParams, ServoSettings } from '../types'
import type { Counters, JobLog, TestMoveResult } from '../service/types'
import { maxAbs, traceSeries } from '../service/profile'
import { STEP_SIZES, type TeachPanelState } from '../hooks/useTeachPanel'
import { LineChart, SERIES_COLOR } from './LineChart'
import { MatPanel } from './MatPanel'
import { Segmented, btnCls, inputCls } from './ui'

interface Props {
  device: DeviceStatus
  jobBusy: boolean
  jobState: string
  machine: TeachPanelState
}

const smallBtn = `${btnCls} bg-neutral-700 hover:bg-neutral-600`
const primaryBtn = `${btnCls} bg-blue-600 hover:bg-blue-500 text-white`

function Card({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-900 p-4 flex flex-col gap-3 min-w-0">
      <header className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-neutral-100">{title}</h2>
        <div className="flex-1" />
        {right}
      </header>
      {children}
    </section>
  )
}

function Msg({ text, kind = 'error' }: { text: string | null; kind?: 'error' | 'info' }) {
  if (!text) return null
  return <p className={`text-xs ${kind === 'error' ? 'text-red-400' : 'text-neutral-400'}`}>{text}</p>
}

/** Service screen: machine control, servo settings, test move, job analysis, counters, terminal. */
export function ServiceView({ device, jobBusy, jobState, machine }: Props) {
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
          <MachineCard machine={machine} disabled={!ready} jobBusy={jobBusy} jobState={jobState} connected={device.connected} />
          <CountersCard disabled={!ready || !device.servo} />
          <TerminalCard machine={machine} disabled={!ready} />
        </div>
        <div className="flex flex-col gap-4 min-w-0">
          {device.servo ? (
            <>
              <ServoCard disabled={!ready} />
              <TestMoveCard disabled={!ready} />
              <JobLogCard jobState={jobState} />
            </>
          ) : (
            <Card title="Regelung">
              <p className="text-sm text-amber-400">
                Diese Firmware hat keinen Servoantrieb. Regelung, Testfahrt und Job-Analyse brauchen Firmware 26122724 oder neuer.
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}

// ── machine control ──────────────────────────────────────────────────────────

function MachineCard({ machine, disabled, jobBusy, jobState, connected }: {
  machine: TeachPanelState; disabled: boolean; jobBusy: boolean; jobState: string; connected: boolean
}) {
  const { position, stepMm, busy, setStepMm, jog, home, setTool } = machine
  const off = disabled || busy
  const toolText = position.tool_state === 'up' ? 'oben' : position.tool_state === 'pen' ? 'Stift unten' : 'Messer unten'
  const pad = (label: string, dx: number, dy: number, title: string) => (
    <button className={`${smallBtn} w-11 h-11 text-base`} disabled={off} title={title} aria-label={title}
      onClick={() => jog(dx * stepMm, dy * stepMm)}>{label}</button>
  )
  return (
    <Card title="Maschine" right={<span className="text-xs text-neutral-400 tabular-nums">X {position.x_mm.toFixed(1)} · Y {position.y_mm.toFixed(1)} mm</span>}>
      <div className="flex gap-4 items-start">
        <div className="grid grid-cols-3 gap-1">
          <span />{pad('▲', 0, -1, 'Y zurück')}<span />
          {pad('◀', -1, 0, 'X nach links')}
          <button className={`${smallBtn} w-11 h-11 text-xs`} disabled={off} onClick={home} title="Referenzfahrt ($H)">Home</button>
          {pad('▶', 1, 0, 'X nach rechts')}
          <span />{pad('▼', 0, 1, 'Y vor')}<span />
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
      <MatPanel deviceConnected={connected} jobBusy={jobBusy} jobState={jobState} />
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

function ServoCard({ disabled }: { disabled: boolean }) {
  const [settings, setSettings] = useState<ServoSettings | null>(null)
  const [defaults, setDefaults] = useState<{ x: ServoAxisParams; y: ServoAxisParams } | null>(null)
  const [edit, setEdit] = useState<{ x: ServoAxisParams; y: ServoAxisParams } | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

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
    <Card title="Regelung (Servo)" right={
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
                      <span className="w-2 h-2 rounded-full" style={{ background: SERIES_COLOR[axis] }} />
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

// ── test move ────────────────────────────────────────────────────────────────

function TestMoveCard({ disabled }: { disabled: boolean }) {
  const [axis, setAxis] = useState<'x' | 'y'>('x')
  const [dist, setDist] = useState(30)
  const [speed, setSpeed] = useState(25)
  const [accel, setAccel] = useState(300)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [result, setResult] = useState<TestMoveResult | null>(null)
  const maxMm = axis === 'x' ? 95 : 25

  const start = async () => {
    setBusy(true); setMsg(null)
    try {
      setResult(await api.testMove({ axis, distance_mm: Math.min(dist, maxMm), speed, accel }))
    } catch (e) { setMsg(errorText(e)) } finally { setBusy(false) }
  }

  const num = (label: string, value: number, set: (v: number) => void, min: number, max: number, unit: string) => (
    <label className="flex flex-col gap-1 text-xs text-neutral-400">
      {label}
      <span className="flex items-center gap-1">
        <input type="number" value={value} min={min} max={max} onChange={e => set(Number(e.target.value))}
          className={`${inputCls} w-20`} />
        <span className="text-neutral-500">{unit}</span>
      </span>
    </label>
  )

  return (
    <Card title="Testfahrt">
      <p className="text-xs text-neutral-400">
        Zuerst Referenzfahrt (Werkzeug hoch), dann eine Fahrt von Home weg und wieder zurück. Soll = berechnetes Fahrprofil, Ist = Encoder.
      </p>
      <div className="flex flex-wrap gap-4 items-end">
        <label className="flex flex-col gap-1 text-xs text-neutral-400">
          Achse
          <Segmented value={axis} options={[{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }]}
            onChange={v => setAxis(v as 'x' | 'y')} />
        </label>
        {num(`Strecke (max ${maxMm})`, dist, setDist, 1, maxMm, 'mm')}
        {num('Geschwindigkeit', speed, setSpeed, 2, 60, 'mm/s')}
        {num('Beschleunigung', accel, setAccel, 20, 2000, 'mm/s²')}
        <button className={primaryBtn} disabled={disabled || busy} onClick={start}>
          {busy ? 'Fährt…' : 'Testfahrt starten'}
        </button>
      </div>
      <Msg text={msg} />
      {result && <TestResult result={result} />}
    </Card>
  )
}

function TestResult({ result }: { result: TestMoveResult }) {
  const color = SERIES_COLOR[result.axis]
  const A = result.axis.toUpperCase()
  return (
    <div className="flex flex-col gap-4">
      {result.runs.map((run, i) => {
        const counts = result.axis === 'x' ? run.x_counts : run.y_counts
        const drive = result.axis === 'x' ? run.x_drive : run.y_drive
        const s = traceSeries(counts, drive, run.dt_ms, result.counts_per_mm, run.command_counts, result.speed, result.accel)
        const endErr = s.actualMm.length ? Math.abs(Math.abs(run.command_counts) / result.counts_per_mm - Math.abs(s.actualMm[s.actualMm.length - 1])) : 0
        return (
          <div key={i} className="flex flex-col gap-2 border-t border-neutral-800 pt-3">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span className="font-medium">{i === 0 ? 'Hinfahrt' : 'Rückfahrt'}</span>
              <span className={run.result === 1 ? 'text-green-400' : 'text-red-400'}>{run.result_text}</span>
              <Stat label="Dauer" value={`${run.duration_ms} ms`} />
              <Stat label="max. Schleppfehler" value={`${maxAbs(s.errorMm).toFixed(2)} mm`} />
              <Stat label="Endfehler" value={`${endErr.toFixed(3)} mm`} />
              <Stat label="max. Ansteuerung" value={`${maxAbs(s.drive).toFixed(0)} %`} />
            </div>
            <div className="grid gap-4 grid-cols-1 2xl:grid-cols-3">
              <LineChart title={`Position ${A}`} unit="mm" xMs={s.tMs} decimals={2} series={[
                { name: 'Soll', color: SERIES_COLOR.reference, values: s.referenceMm, dashed: true },
                { name: 'Ist', color, values: s.actualMm },
              ]} />
              <LineChart title={`Schleppfehler ${A} (Soll − Ist)`} unit="mm" xMs={s.tMs} decimals={3}
                series={[{ name: 'Fehler', color, values: s.errorMm }]} />
              <LineChart title={`Ansteuerung ${A}`} unit="%" xMs={s.tMs} decimals={1}
                series={[{ name: 'Ansteuerung', color, values: s.drive }]} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return <span className="text-neutral-400">{label}: <span className="text-neutral-100 tabular-nums">{value}</span></span>
}

// ── job analysis ─────────────────────────────────────────────────────────────

function JobLogCard({ jobState }: { jobState: string }) {
  const [armed, setArmed] = useState(false)
  const [last, setLast] = useState<JobLog | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await api.getJobLog()
      setArmed(r.armed); setLast(r.last)
    } catch (e) { setMsg(errorText(e)) }
  }, [])
  useEffect(() => { load() }, [load, jobState])

  const toggle = async () => {
    setMsg(null)
    try {
      const r = await api.armJobLog(!armed)
      setArmed(r.armed); setLast(r.last)
    } catch (e) { setMsg(errorText(e)) }
  }

  const series = useMemo(() => {
    const log = last?.log
    if (!log || log.n === 0) return null
    const t = Array.from({ length: log.n }, (_, k) => k * log.window_ms)
    const mm = (v: number[], axis: 'x' | 'y') => v.map(c => c / last!.counts_per_mm[axis])
    return { t, xm: mm(log.x_mean, 'x'), ym: mm(log.y_mean, 'y'), xx: mm(log.x_max, 'x'), yx: mm(log.y_max, 'y') }
  }, [last])

  return (
    <Card title="Job-Analyse" right={
      <button className={armed ? `${btnCls} bg-amber-600 hover:bg-amber-500 text-white` : primaryBtn} onClick={toggle}>
        {armed ? 'Aufzeichnung bereit – abbrechen' : 'Nächsten Job aufzeichnen'}
      </button>
    }>
      <p className="text-xs text-neutral-400">
        Zeichnet beim nächsten Job den Schleppfehler je 50 ms auf (Mittelwert und Maximum, die ersten 15 s) und zählt die Encoder-Fehler. Danach im Design-Bereich den Job starten.
      </p>
      <Msg text={msg} />
      {last ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span className="font-medium">Letzter Job {last.time.replace('T', ' ')}</span>
            {last.cancelled && <span className="text-amber-400">abgebrochen</span>}
            {last.encoder_errors && (
              <>
                <Stat label="Encoder-Fehler X" value={String(last.encoder_errors.x)} />
                <Stat label="Encoder-Fehler Y" value={String(last.encoder_errors.y)} />
              </>
            )}
            {series && (
              <>
                <Stat label="max. Fehler X" value={`${maxAbs(series.xx).toFixed(2)} mm`} />
                <Stat label="max. Fehler Y" value={`${maxAbs(series.yx).toFixed(2)} mm`} />
              </>
            )}
          </div>
          {series ? (
            <div className="grid gap-4 grid-cols-1 2xl:grid-cols-2">
              <LineChart title="Mittlerer Schleppfehler je 50 ms" unit="mm" xMs={series.t} decimals={3} series={[
                { name: 'X', color: SERIES_COLOR.x, values: series.xm },
                { name: 'Y', color: SERIES_COLOR.y, values: series.ym },
              ]} />
              <LineChart title="Größter Schleppfehler je 50 ms" unit="mm" xMs={series.t} decimals={3} series={[
                { name: 'X', color: SERIES_COLOR.x, values: series.xx },
                { name: 'Y', color: SERIES_COLOR.y, values: series.yx },
              ]} />
            </div>
          ) : <Msg text="Keine Regeldaten im letzten Job (nur Z-Bewegungen oder zu kurz)." kind="info" />}
        </div>
      ) : <Msg text="Noch kein Job aufgezeichnet." kind="info" />}
    </Card>
  )
}

// ── encoder error counters ───────────────────────────────────────────────────

function CountersCard({ disabled }: { disabled: boolean }) {
  const [c, setC] = useState<Counters | null>(null)
  const [first, setFirst] = useState<Counters | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const read = async () => {
    setMsg(null)
    try {
      const r = await api.counters()
      setC(r)
      if (r && !first) setFirst(r)
    } catch (e) { setMsg(errorText(e)) }
  }
  return (
    <Card title="Encoder-Fehler" right={
      <button className={`${smallBtn} text-xs`} disabled={disabled} onClick={read}>Lesen ($POS)</button>
    }>
      <p className="text-xs text-neutral-400">Verlorene Encoder-Schritte seit dem Einschalten. Wenige pro Job sind normal.</p>
      {c && (
        <div className="grid grid-cols-3 gap-2 text-sm">
          <span />
          <span className="text-xs text-neutral-400">gesamt</span>
          <span className="text-xs text-neutral-400">seit erstem Lesen</span>
          {(['x', 'y'] as const).map(a => (
            <Fragment key={a}>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: SERIES_COLOR[a] }} />{a.toUpperCase()}
              </span>
              <span className="tabular-nums">{c[`${a}_errors`]}</span>
              <span className="tabular-nums">{first ? c[`${a}_errors`] - first[`${a}_errors`] : 0}</span>
            </Fragment>
          ))}
        </div>
      )}
      <Msg text={msg} />
    </Card>
  )
}

// ── terminal ─────────────────────────────────────────────────────────────────

function TerminalCard({ machine, disabled }: { machine: TeachPanelState; disabled: boolean }) {
  const [cmd, setCmd] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const logRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [machine.cmdLog])
  const send = async () => {
    const c = cmd.trim()
    if (!c) return
    setMsg(null)
    try { await api.sendRawCommand(c); setCmd('') } catch (e) { setMsg(errorText(e)) }
  }
  return (
    <Card title="Terminal">
      <div ref={logRef} className="h-56 overflow-y-auto rounded bg-black/60 border border-neutral-800 p-2 font-mono text-[11px] leading-4 text-neutral-300">
        {machine.cmdLog.slice(-300).map((l, i) => (
          <div key={i} className={l.includes('<  ') ? 'text-neutral-500' : ''}>{l}</div>
        ))}
      </div>
      <div className="flex gap-2">
        <input value={cmd} onChange={e => setCmd(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') send() }}
          placeholder="z. B. $I, $VG, $POS" className={`${inputCls} flex-1 font-mono`} disabled={disabled} />
        <button className={smallBtn} disabled={disabled || !cmd.trim()} onClick={send}>Senden</button>
      </div>
      <p className="text-[11px] text-neutral-500">Gesperrt: Ctrl-X, !, $X, $RST, T2.</p>
      <Msg text={msg} />
    </Card>
  )
}
