import type { CutSettings, MediaPreset } from '../types'
import { useState, type ReactNode } from 'react'
import { DEFAULT_SETTINGS, MAT_SIZES, SPEED_MODES } from '../types'

// Path speed per choice: firmware 1.6.0+ / older firmware (factor x 25 mm/s).
const SPEED_HINT: Record<string, string> = {
  slow: '25 mm/s (ältere Firmware: 20 mm/s)',
  normal: '35 mm/s (ältere Firmware: 25 mm/s)',
  fast: '40 mm/s (ältere Firmware: 30 mm/s)',
}
import { Field, Section, Segmented, inputCls } from './ui'

interface Props {
  settings: CutSettings
  mediaPresets: MediaPreset[]
  onChange: (s: CutSettings) => void
}

const SPEED_LABEL: Record<string, string> = { slow: 'Langsam', normal: 'Normal', fast: 'Schnell' }

/** Material, tool and job options (tab "Material"). */
export function SettingsPanel({ settings, mediaPresets, onChange }: Props) {
  const set = <K extends keyof CutSettings>(key: K, value: CutSettings[K]) =>
    onChange({ ...settings, [key]: value })

  const selectedMatIdx = MAT_SIZES.findIndex(
    m => m.widthMm === settings.media_width_mm && m.heightMm === settings.media_height_mm,
  )

  return (
    <div className="flex flex-col gap-4">
      <Section title="Werkzeug">
        <Segmented
          value={settings.tool}
          options={[{ value: 'pen', label: 'Stift (Halter A)', title: 'Linker Halter, von Cricut mit A beschriftet' }, { value: 'blade', label: 'Messer (Halter B)', title: 'Rechter Halter, von Cricut mit B beschriftet' }]}
          onChange={v => set('tool', v as CutSettings['tool'])}
        />
      </Section>

      <Section title="Material">
        <Field label="Matte">
          <select
            className={inputCls}
            value={selectedMatIdx < 0 ? '' : selectedMatIdx}
            onChange={e => {
              if (e.target.value === '') return
              const m = MAT_SIZES[Number(e.target.value)]
              onChange({ ...settings, media_width_mm: m.widthMm, media_height_mm: m.heightMm })
            }}
          >
            {selectedMatIdx < 0 && (
              <option value="" disabled>
                Eigene ({settings.media_width_mm} × {settings.media_height_mm} mm)
              </option>
            )}
            {MAT_SIZES.map((m, i) => <option key={m.label} value={i}>{m.label}</option>)}
          </select>
        </Field>
        <Field label="Materialvorgabe">
          <select className={inputCls} value={settings.media} onChange={e => set('media', Number(e.target.value))}>
            {mediaPresets.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            {mediaPresets.length === 0 && <option value={1}>Laser Copy Paper</option>}
          </select>
        </Field>
      </Section>

      <Section title="Geschwindigkeit">
        <Segmented
          value={settings.speed_mode}
          options={SPEED_MODES.map(m => ({ value: m.value, label: SPEED_LABEL[m.value], title: SPEED_HINT[m.value] }))}
          onChange={v => set('speed_mode', v as CutSettings['speed_mode'])}
        />
      </Section>

      <Advanced settings={settings} set={set} onReset={() => onChange({ ...settings, ...advancedDefaults() })} />
    </div>
  )
}

// ── advanced settings ────────────────────────────────────────────────────────

const ADVANCED_KEYS = ['pressure', 'lift', 'x_offset', 'y_offset', 'multipass', 'strategy', 'sw_clipping'] as const
type AdvancedKey = typeof ADVANCED_KEYS[number]

function advancedDefaults(): Pick<CutSettings, AdvancedKey> {
  const d = {} as Pick<CutSettings, AdvancedKey>
  for (const k of ADVANCED_KEYS) (d as Record<string, unknown>)[k] = DEFAULT_SETTINGS[k]
  return d
}

const OPEN_KEY = 'treecut.settingsAdvancedOpen.v1'

/** Small (i) button; shows its explanation below the title while switched on. */
function InfoButton({ open, onClick, about }: { open: boolean; onClick: () => void; about: string }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open} aria-label={`Erklärung zu ${about}`}
      title={open ? 'Erklärung ausblenden' : 'Erklärung anzeigen'}
      className={`w-4 h-4 shrink-0 inline-flex items-center justify-center rounded-full border text-[10px] font-semibold leading-none italic ${
        open ? 'border-blue-400 bg-blue-500/20 text-blue-300' : 'border-neutral-500 text-neutral-400 hover:border-neutral-300 hover:text-neutral-200'
      }`}>i</button>
  )
}

const InfoText = ({ children }: { children: ReactNode }) =>
  <p className="text-xs text-neutral-300 leading-snug rounded bg-neutral-800/70 px-2 py-1.5">{children}</p>

/** Group heading with an (i) for a short explanation. */
function InfoSection({ title, info, children }: { title: string; info: string; children: ReactNode }) {
  const [show, setShow] = useState(false)
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">{title}</h3>
        <InfoButton open={show} onClick={() => setShow(v => !v)} about={title} />
      </div>
      {show && <InfoText>{info}</InfoText>}
      {children}
    </section>
  )
}

/** One setting: label with (i), optional explanation, then the control. */
function InfoField({ label, about, info, children }: { label: ReactNode; about: string; info: string; children: ReactNode }) {
  const [show, setShow] = useState(false)
  return (
    <div className="flex flex-col gap-1 text-sm text-neutral-200">
      <div className="flex items-center gap-1.5">
        <span className="text-neutral-400 text-xs">{label}</span>
        <InfoButton open={show} onClick={() => setShow(v => !v)} about={about} />
      </div>
      {show && <InfoText>{info}</InfoText>}
      {children}
    </div>
  )
}

function Advanced({ settings, set, onReset }: {
  settings: CutSettings
  set: <K extends keyof CutSettings>(key: K, value: CutSettings[K]) => void
  onReset: () => void
}) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(OPEN_KEY) === '1' } catch { return false } })
  const toggle = () => setOpen(o => {
    try { localStorage.setItem(OPEN_KEY, o ? '0' : '1') } catch { /* ignore */ }
    return !o
  })
  const changed = ADVANCED_KEYS.filter(k => settings[k] !== DEFAULT_SETTINGS[k]).length

  return (
    <section className="flex flex-col gap-3 border-t border-neutral-800 pt-3">
      <div className="flex items-center gap-2">
        <button onClick={toggle} aria-expanded={open} className="flex items-center gap-2 text-left group">
          <svg viewBox="0 0 16 16" aria-hidden className={`w-3.5 h-3.5 text-neutral-400 transition-transform ${open ? 'rotate-90' : ''}`}>
            <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-sm font-semibold text-neutral-100 group-hover:text-neutral-50 whitespace-nowrap">Erweiterte Einstellungen</span>
        </button>
        {changed > 0 && (
          <span className="ml-auto whitespace-nowrap text-[11px] px-1.5 py-0.5 rounded bg-amber-600/20 text-amber-300" title="Von der Vorgabe abweichende Werte">
            {changed} geändert
          </span>
        )}
      </div>
      {open && (
        <div className="flex flex-col gap-5 pl-1">
          <InfoSection title="Werkzeughöhe"
            info="Wie tief das Werkzeug beim Zeichnen oder Schneiden steht und wie weit es zwischen zwei Linien angehoben wird.">
            <InfoField about="Absenkung"
              label={`Absenkung: ${settings.pressure === 0 ? 'Vorgabe des Materials' : `${settings.pressure} mm`}`}
              info="Höher = Werkzeug weiter unten, mehr Druck. 0 nimmt den Wert der Materialvorgabe. Stift zu blass oder Schnitt nicht durch → erhöhen.">
              <input type="range" min={0} max={18} step={0.5} value={settings.pressure}
                onChange={e => set('pressure', Number(e.target.value))} className="accent-blue-500" aria-label="Absenkung" />
            </InfoField>
            <InfoField about="Abheben beim Verfahren" label={`Abheben beim Verfahren: ${settings.lift} mm`}
              info="So weit wird das Werkzeug zwischen zwei Linien angehoben. Zeichnet der Stift auf dem Weg zum nächsten Objekt Striche, diesen Wert erhöhen.">
              <input type="range" min={1} max={8} step={0.5} value={settings.lift}
                onChange={e => set('lift', Number(e.target.value))} className="accent-blue-500" aria-label="Abheben beim Verfahren" />
            </InfoField>
          </InfoSection>

          <InfoSection title="Versatz"
            info="Verschiebt den ganzen Job auf der Matte, ohne das Design zu ändern. Zum Ausgleichen, wenn Zeichnung oder Schnitt immer gleich verschoben neben der Stelle auf dem Bildschirm landen. Gilt für diese Maschine, nicht fürs Projekt.">
            <div className="flex gap-2">
              <OffsetField label="X (nach rechts)" about="Versatz X" value={settings.x_offset} onChange={v => set('x_offset', v)}
                info="Positiv = weiter nach rechts, negativ = nach links – so, wie die Matte auf dem Bildschirm liegt." />
              <OffsetField label="Y (nach unten)" about="Versatz Y" value={settings.y_offset} onChange={v => set('y_offset', v)}
                info="Positiv = weiter nach unten, negativ = nach oben – jeweils so, wie die Matte auf dem Bildschirm liegt." />
            </div>
          </InfoSection>

          <InfoSection title="Ablauf" info="Wie oft und in welcher Reihenfolge die Linien gefahren werden.">
            <InfoField about="Durchgänge" label="Durchgänge"
              info="Jede Linie wird so oft gefahren. Mehr als 1 nur für dickes Material, das in einem Schnitt nicht durchgeht.">
              <input type="number" min={1} max={8} value={settings.multipass}
                onChange={e => set('multipass', Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
                className={`${inputCls} w-20`} aria-label="Durchgänge" />
            </InfoField>
            <InfoField about="Reihenfolge" label="Reihenfolge"
              info="„Kürzeste Leerfahrt“ spart Zeit. „Wie gezeichnet“ hält die Reihenfolge der Objektliste ein. „Ohne Matte“ ist für Material, das ohne Schneidematte eingelegt wird.">
              <select className={inputCls} value={settings.strategy} aria-label="Reihenfolge"
                onChange={e => set('strategy', e.target.value as CutSettings['strategy'])}>
                <option value="mintravel">Kürzeste Leerfahrt</option>
                <option value="mintravelfull">Kürzeste Leerfahrt (gründlich)</option>
                <option value="matfree">Ohne Matte</option>
                <option value="zorder">Wie gezeichnet</option>
              </select>
            </InfoField>
            <InfoField about="Auf Mattengröße beschneiden"
              label={(
                <label className="flex items-center gap-2 text-sm text-neutral-200">
                  <input type="checkbox" checked={settings.sw_clipping}
                    onChange={e => set('sw_clipping', e.target.checked)} className="accent-blue-500" />
                  Auf Mattengröße beschneiden
                </label>
              )}
              info="Teile außerhalb der Matte werden nicht gefahren. Nur zum Testen ausschalten.">
              {null}
            </InfoField>
          </InfoSection>

          {changed > 0 && (
            <button onClick={onReset} className="self-start text-xs text-blue-400 hover:text-blue-300">
              Erweiterte Einstellungen auf Vorgabe zurücksetzen
            </button>
          )}
        </div>
      )}
    </section>
  )
}

/** Offset in mm, taken on blur or Enter; limited to plus/minus 20 mm. */
function OffsetField({ label, about, info, value, onChange }: {
  label: string; about: string; info: string; value: number; onChange: (v: number) => void
}) {
  const commit = (raw: string) => {
    const v = Number(raw.replace(',', '.'))
    if (Number.isFinite(v)) onChange(Math.max(-20, Math.min(20, Math.round(v * 100) / 100)))
  }
  return (
    <div className="flex-1 min-w-0">
      <InfoField label={label} about={about} info={info}>
        <div className="flex items-center gap-1">
          <input key={value} type="number" step={0.1} defaultValue={value} aria-label={about}
            onBlur={e => commit(e.currentTarget.value)}
            onKeyDown={e => { if (e.key === 'Enter') commit(e.currentTarget.value) }}
            className={`${inputCls} w-full`} />
          <span className="text-xs text-neutral-500">mm</span>
        </div>
      </InfoField>
    </div>
  )
}
