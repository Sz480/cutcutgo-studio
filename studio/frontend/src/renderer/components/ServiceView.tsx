import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { api, errorText } from '../api/client'
import type { DeviceStatus, GeometryInfo, SensorReading, ServoAxisParams, ServoSettings } from '../types'
import { STEP_SIZES, type TeachPanelState } from '../hooks/useTeachPanel'
import { X_JOG_MAX_MM } from '../view/units'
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
// compact buttons for the narrow machine card (btnCls sets text-sm, which would win over text-xs)
const cardBtn = 'px-2 py-1.5 rounded text-xs font-medium bg-neutral-700 hover:bg-neutral-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const cardPrimary = 'px-2 py-1.5 rounded text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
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
            className="flex items-center gap-2 text-sm font-semibold text-neutral-100 hover:text-neutral-50">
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
          <GeometryCard />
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

/**
 * The four buttons of the machine as on its panel. The firmware reports the ones held down in its
 * status ('Pn:' H pause, S logo, U mat, O power, 1.3.0+); a held button lights up here.
 */
const MACHINE_BUTTONS: { code: string; icon: string; name: string; does: string }[] = [
  { code: 'O', icon: '⏻', name: 'Power', does: 'Ein/Aus (lang drücken). Beim Ausschalten wird die Matte ausgeworfen.' },
  { code: 'U', icon: '⇕', name: 'Matte', does: 'Matte einziehen oder auswerfen.' },
  { code: 'S', icon: 'C', name: 'Logo', does: 'Noch ohne Funktion.' },
  { code: 'H', icon: '⏸', name: 'Pause', does: 'Noch ohne Funktion.' },
]

function MachineButtons({ pressed }: { pressed: string | null }) {
  return (
    <div className="mt-3 pt-3 border-t border-neutral-800 flex flex-col gap-2">
      <span className="text-xs text-neutral-400"
        title={pressed === null ? 'Diese Firmware meldet die Tasten nicht (ab 1.3.0)' : 'Eine Taste leuchtet, solange sie gedrückt ist'}>
        Tasten an der Maschine
      </span>
      <div className="grid grid-cols-4 gap-1.5">
        {MACHINE_BUTTONS.map(b => {
          const on = !!pressed && pressed.includes(b.code)
          return (
            <span key={b.code} title={`${b.name}: ${b.does}`}
              className={`flex flex-col items-center gap-0.5 rounded border py-1 text-[11px] transition-colors ${
                on ? 'border-amber-500 bg-amber-500/20 text-amber-300' : 'border-neutral-700 text-neutral-400'} ${pressed === null ? 'opacity-50' : ''}`}>
              <span aria-hidden className="text-base leading-none font-semibold">{b.icon}</span>{b.name}
            </span>
          )
        })}
      </div>
    </div>
  )
}

function MachineCard({ machine, disabled }: { machine: TeachPanelState; disabled: boolean }) {
  const { position, stepMm, busy, setStepMm, jog, moveTo, home, setTool } = machine
  const off = disabled || busy
  // "Position anfahren": absolute target in machine coordinates, prefilled from the measured position
  const [target, setTarget] = useState<{ x: string; y: string }>({ x: '', y: '' })
  const [moveMsg, setMoveMsg] = useState<string | null>(null)
  const here = (): { x: string; y: string } => ({
    x: (position.enc_x_mm ?? position.x_mm).toFixed(1),
    y: (position.enc_y_mm ?? position.y_mm).toFixed(1),
  })
  const go = async () => {
    const x = Number(target.x.replace(',', '.')), y = Number(target.y.replace(',', '.'))
    if (!Number.isFinite(x) || !Number.isFinite(y) || target.x === '' || target.y === '') {
      setMoveMsg('Bitte X und Y als Zahl eingeben')
      return
    }
    setMoveMsg(await moveTo(x, y))
  }
  const toolText = position.tool_state === 'up' ? 'oben' : position.tool_state === 'pen' ? 'Stift unten' : 'Messer unten'
  const pad = (label: string, dx: number, dy: number, title: string) => (
    <button className={padBtn} disabled={off} title={title} aria-label={title}
      onClick={() => jog(dx * stepMm, dy * stepMm)}><PadIcon>{label}</PadIcon></button>
  )
  return (
    <Card title="Maschine" right={<span className="text-xs text-neutral-400 tabular-nums">
      {position.enc_x_mm != null && position.enc_y_mm != null ? (
        // measured: the encoders of the motors (firmware 1.3.0+)
        <span title="Gemessene Position aus den Encodern der Motoren">
          X {position.enc_x_mm.toFixed(2)} · Y {position.enc_y_mm.toFixed(2)} mm
        </span>
      ) : (
        // older firmware: only what the app added up from its own moves
        <span title="Geschätzt aus den gesendeten Fahrbefehlen (diese Firmware meldet keine Encoder-Position)">
          X ≈ {position.x_mm.toFixed(1)} · Y ≈ {position.y_mm.toFixed(1)} mm
        </span>
      )}
    </span>}>
      {/* 1. jog: pad left, tool right, step size below */}
      <div className="flex gap-4 items-start">
        <div className="grid grid-cols-3 gap-1 flex-shrink-0">
          <span />{pad('🔼', 0, 1, 'Y vor')}<span />
          {pad('◀️', -1, 0, 'X nach links')}
          <button className={padBtn} disabled={off} onClick={home} title="Referenzfahrt ($H)" aria-label="Home"><PadIcon>🏠</PadIcon></button>
          {pad('▶️', 1, 0, 'X nach rechts')}
          <span />{pad('🔽', 0, -1, 'Y zurück')}<span />
        </div>
        <div className="flex flex-col gap-1.5 flex-1 min-w-0">
          <span className="text-xs text-neutral-400">Werkzeug: {toolText}</span>
          <button className={cardBtn} disabled={off} onClick={() => setTool('up')}>Hoch</button>
          <button className={cardBtn} disabled={off} onClick={() => setTool('pen')}>Stift ab</button>
          <button className={cardBtn} disabled={off} onClick={() => setTool('blade')}>Messer ab</button>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-neutral-400">Schrittweite beim Tippen</span>
        <Segmented value={String(stepMm)} options={STEP_SIZES.map(s => ({ value: String(s), label: `${s} mm` }))}
          onChange={v => setStepMm(Number(v) as typeof stepMm)} />
      </div>

      {/* 2. move to an entered position */}
      <form className="mt-3 pt-3 border-t border-neutral-800 flex flex-col gap-2"
        onSubmit={e => { e.preventDefault(); if (!off) go() }}>
        <span className="text-xs text-neutral-400">Position anfahren (mm)</span>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex items-center gap-1.5 text-xs text-neutral-400">
            X
            <input className={`${inputCls} w-full min-w-0 text-xs`} inputMode="decimal" value={target.x} placeholder="0"
              title={`Schlitten, 0 bis ${X_JOG_MAX_MM} mm ab Home`}
              onChange={e => setTarget({ ...target, x: e.target.value })} />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-neutral-400">
            Y
            <input className={`${inputCls} w-full min-w-0 text-xs`} inputMode="decimal" value={target.y} placeholder="0"
              title="Matte, ab der Position bei Home (vor = positiv)"
              onChange={e => setTarget({ ...target, y: e.target.value })} />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="submit" className={cardPrimary} disabled={off}>Anfahren</button>
          <button type="button" className={cardBtn} disabled={off} title="Die gemessene aktuelle Position in die Felder übernehmen"
            onClick={() => { setTarget(here()); setMoveMsg(null) }}>Ist-Position</button>
        </div>
        {moveMsg && <span className="text-xs text-red-400">{moveMsg}</span>}
      </form>

      {/* 3. the buttons of the machine */}
      <MachineButtons pressed={position.buttons ?? null} />
    </Card>
  )
}

// ── geometry: offsets and travel ─────────────────────────────────────────────

const mm1 = (v: number) => v.toFixed(1)

/** Where the tools and the colour sensor sit, from studio/backend/geometry.py (read only). */
function GeometryCard() {
  const [g, setG] = useState<GeometryInfo | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => { api.getGeometry().then(setG).catch(e => setMsg(errorText(e))) }, [])
  const row = (name: string, sub: string, x: string, y: string, note?: string) => (
    <tr className="border-t border-neutral-800">
      <td className="py-1.5 pr-2"><div className="text-neutral-200">{name}</div><div className="text-[11px] text-neutral-500">{sub}</div></td>
      <td className="py-1.5 px-2 text-right tabular-nums text-neutral-200">{x}{note && <sup className="text-amber-400">{note}</sup>}</td>
      <td className="py-1.5 pl-2 text-right tabular-nums text-neutral-200">{y}</td>
    </tr>
  )
  return (
    <Card title="Offsets und Fahrweg">
      {!g ? <Msg text={msg ?? 'Lese Werte…'} kind={msg ? 'error' : 'info'} /> : (
        <div className="flex flex-col gap-3 text-xs">
          <p className="text-neutral-400">
            Position von Schlitten (X) und Matte (Y) ab Home, bei der ein Werkzeug über der Ecke oben links der Matte steht.
          </p>
          <table className="w-full">
            <thead>
              <tr className="text-neutral-500"><th className="text-left font-normal pb-1">mm</th><th className="text-right font-normal px-2 pb-1">X</th><th className="text-right font-normal pl-2 pb-1">Y</th></tr>
            </thead>
            <tbody>
              {row('Messer', 'rechter Halter', mm1(g.tools.blade.x_mm), mm1(g.tools.blade.y_mm))}
              {row('Stift', 'linker Halter', mm1(g.tools.pen.x_mm), mm1(g.tools.pen.y_mm))}
              {row('Farbsensor', 'am Schlitten', mm1(g.sensor.x_mm), g.sensor.y_mm == null ? '–' : mm1(g.sensor.y_mm), g.sensor.measured ? undefined : '*')}
            </tbody>
          </table>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt className="text-neutral-400">Stift → Messer</dt>
            <dd className="text-neutral-200">{mm1(g.pen_to_blade_mm)} mm, der Stift sitzt links vom Messer</dd>
            <dt className="text-neutral-400">Messer → Sensor</dt>
            <dd className="text-neutral-200">≈ {mm1(g.sensor_to_blade_mm)} mm, der Sensor sitzt rechts vom Messer</dd>
            <dt className="text-neutral-400">Fahrweg X</dt>
            <dd className="text-neutral-200">0 … {mm1(g.x_travel_mm)} mm bis zum Anschlag, genutzt bis {mm1(g.x_jog_max_mm)} mm</dd>
            <dt className="text-neutral-400">Arbeitsbreite</dt>
            <dd className="text-neutral-200">{mm1(Math.min(g.tools.blade.usable_width_mm, g.tools.pen.usable_width_mm))} mm (ganze 12-Zoll-Matte, Stift und Messer)</dd>
          </dl>
          {!g.sensor.measured && (
            <p className="text-amber-400/90">
              * Sensor: Wert von {g.sensor.source}, an dieser Maschine noch nicht gemessen; Y unbekannt.
              Er erreicht die Matte erst ab {mm1(-g.sensor.x_mm)} mm vom linken Rand.
            </p>
          )}
        </div>
      )}
    </Card>
  )
}

// ── colour sensor ($SN) ──────────────────────────────────────────────────────

const SENSOR_KEY = 'treecut.serviceSensor.v1'
const SN_MAX = 65535

/**
 * Carriage colour sensor (ISL29125, firmware 1.2.0, '$SN') and the light
 * under the carriage ('$LIGHT'). With "Sensor anzeigen" on, red / green / blue
 * are read twice a second; the backend skips a reading while the machine moves.
 */
function SensorCard({ device, disabled }: { device: DeviceStatus; disabled: boolean }) {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(SENSOR_KEY) === '1' } catch { return false } })
  const [sn, setSn] = useState<SensorReading | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const sensor = !!device.sensor_firmware

  const toggle = (v: boolean) => {
    setOn(v)
    try { localStorage.setItem(SENSOR_KEY, v ? '1' : '0') } catch { /* ignore */ }
    // The light is only useful while the sensor is watched: switch it off with it.
    if (!v && sn?.light) api.setLight(false).catch(() => {})
    if (!v) setSn(null)
  }
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true); setMsg(null)
    try { await fn() } catch (e) { setMsg(errorText(e)) } finally { setBusy(false) }
  }

  useEffect(() => {
    if (!on || disabled || !sensor) return
    let stop = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      try {
        const r = await api.getSensor()
        if (!stop) { setSn(r); setMsg(null) }
      } catch (e: any) {
        if (!stop && e?.response?.status !== 409) setMsg(errorText(e))
      }
      if (!stop) timer = setTimeout(tick, 500)
    }
    tick()
    return () => { stop = true; if (timer) clearTimeout(timer) }
  }, [on, disabled, sensor])

  const toggleBox = (
    <label className="flex items-center gap-1.5 text-xs text-neutral-300 cursor-pointer select-none">
      <input type="checkbox" checked={on} disabled={!sensor} onChange={e => toggle(e.target.checked)} />
      Sensor anzeigen
    </label>
  )
  // Colour swatch: the three channels scaled to the brightest one.
  const peak = sn ? Math.max(sn.red, sn.green, sn.blue, 1) : 1
  const swatch = sn ? `rgb(${Math.round(255 * sn.red / peak)},${Math.round(255 * sn.green / peak)},${Math.round(255 * sn.blue / peak)})` : 'transparent'
  const bar = (label: string, v: number, color: string) => (
    <div className="flex items-center gap-2 text-[11px] tabular-nums">
      <span className="w-8 text-neutral-400">{label}</span>
      <div className="flex-1 h-2 rounded bg-neutral-800 overflow-hidden">
        <div className="h-full rounded" style={{ width: `${Math.min(100, 100 * v / SN_MAX)}%`, background: color }} />
      </div>
      <span className="w-12 text-right text-neutral-200">{v}</span>
    </div>
  )

  return (
    <Card title="Farbsensor" right={toggleBox}>
      {!sensor ? (
        <p className="text-xs text-amber-400">Braucht Firmware 1.2.0 oder neuer.</p>
      ) : !on ? (
        <p className="text-xs text-neutral-400">
          Zeigt den Farbsensor unter dem Werkzeugschlitten live an (Rot, Grün, Blau) und schaltet die Lampe darunter.
        </p>
      ) : (
        <>
          {!sensor ? (
            <p className="text-xs text-amber-400">Farbsensor und Lampe brauchen Firmware 1.2.0 oder neuer.</p>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button className={`${btnCls} text-xs ${sn?.light ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-neutral-700 hover:bg-neutral-600'}`}
                  disabled={disabled || busy || !sn} onClick={() => act(async () => {
                    const r = await api.setLight(!sn?.light)
                    setSn(s => s ? { ...s, light: r.on } : s)
                  })}>
                  {sn?.light ? '💡 Lampe aus' : '💡 Lampe an'}
                </button>
                <div className="flex-1" />
                <span className="text-xs text-neutral-400">Bereich</span>
                <Segmented value={sn?.range_lux === 10000 ? 'hi' : 'lo'}
                  options={[{ value: 'lo', label: 'fein' }, { value: 'hi', label: 'hell' }]}
                  onChange={v => { if (!disabled && !busy) act(async () => setSn(await api.setSensorRange(v === 'hi'))) }} />
              </div>
              {sn ? (
                <div className="flex gap-3 items-center">
                  <div className="w-10 h-10 rounded border border-neutral-700 shrink-0" style={{ background: swatch }}
                    title="Farbton (auf den hellsten Kanal skaliert)" />
                  <div className="flex-1 flex flex-col gap-1">
                    {bar('Rot', sn.red, '#e5484d')}
                    {bar('Grün', sn.green, '#30a46c')}
                    {bar('Blau', sn.blue, '#3e8ff0')}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-neutral-400">{disabled ? 'Wartet, bis die Maschine frei ist …' : 'Lese …'}</p>
              )}
              <p className="text-[11px] text-neutral-500">
                0…65535 je Kanal. „fein“ = bis 375 lx (für die Lampe), „hell“ = bis 10 000 lx.
              </p>
            </>
          )}
          <Msg text={msg} />
        </>
      )}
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

const SERVO_OPEN_KEY = 'treecut.serviceServoOpen.v1'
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
              <span className="text-neutral-500 text-xs"> (wird vor jedem Job aus „Plotter → Geschwindigkeit“ gesetzt)</span></span>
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
