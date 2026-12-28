import type { CutSettings, MediaPreset } from '../types'
import { MAT_SIZES, SPEED_MODES } from '../types'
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
          options={[{ value: 'pen', label: 'Stift (links)' }, { value: 'blade', label: 'Messer (rechts)' }]}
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
        <Field label={`Absenkung Z: ${settings.pressure === 0 ? 'Vorgabe' : `${settings.pressure} mm`}`}>
          <input
            type="range" min={0} max={18} step={0.5}
            value={settings.pressure}
            onChange={e => set('pressure', Number(e.target.value))}
            className="accent-blue-500"
          />
        </Field>
        <Field label={`Abheben beim Verfahren: ${settings.lift} mm`}>
          <input
            type="range" min={1} max={8} step={0.5}
            value={settings.lift}
            onChange={e => set('lift', Number(e.target.value))}
            className="accent-blue-500"
            title="So weit wird das Werkzeug zwischen zwei Linien angehoben. Zeichnet der Stift beim Verfahren Striche, höher stellen."
          />
        </Field>
      </Section>

      <Section title="Geschwindigkeit">
        <Segmented
          value={settings.speed_mode}
          options={SPEED_MODES.map(m => ({ value: m.value, label: SPEED_LABEL[m.value], title: `Faktor ${m.factor.toFixed(1)}` }))}
          onChange={v => set('speed_mode', v as CutSettings['speed_mode'])}
        />
      </Section>

      <Section title="Ablauf">
        <Field label="Durchgänge">
          <input
            type="number" min={1} max={8}
            value={settings.multipass}
            onChange={e => set('multipass', Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
            className={`${inputCls} w-20`}
          />
        </Field>
        <Field label="Reihenfolge">
          <select
            className={inputCls}
            value={settings.strategy}
            onChange={e => set('strategy', e.target.value as CutSettings['strategy'])}
          >
            <option value="mintravel">Kürzeste Leerfahrt</option>
            <option value="mintravelfull">Kürzeste Leerfahrt (gründlich)</option>
            <option value="matfree">Ohne Matte</option>
            <option value="zorder">Wie gezeichnet</option>
          </select>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.sw_clipping}
            onChange={e => set('sw_clipping', e.target.checked)}
            className="accent-blue-500"
          />
          Auf Mattengröße beschneiden
        </label>
      </Section>
    </div>
  )
}
