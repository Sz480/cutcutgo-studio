import type { DeviceStatus } from '../types'
import { THEME_MODES, nextThemeMode, type ThemeMode } from '../theme'
import { Segmented, btnCls } from './ui'

type JobState = 'idle' | 'previewing' | 'sending' | 'done' | 'error'

interface Props {
  fileName: string | null
  dirty: boolean
  onSave: () => void
  jobState: JobState
  hasDesign: boolean
  tool: 'pen' | 'blade'
  device: DeviceStatus
  deviceLoading: boolean
  deviceError: string | null
  onNew: () => void
  onOpenProject: () => void
  onPreview: () => void
  onSend: () => void
  onCancel: () => void
  onConnect: () => void
  onDisconnect: () => void
  mode: 'design' | 'service'
  onModeChange: (m: 'design' | 'service') => void
  /** The Design | Service switch is only shown when the service area is switched on. */
  serviceEnabled: boolean
  theme: ThemeMode
  onThemeChange: (m: ThemeMode) => void
}

const fileBtn = `${btnCls} flex items-center gap-1.5 bg-transparent hover:bg-neutral-800 text-neutral-200`
const FileIcon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
)

const STATE_TEXT: Record<string, string> = {
  ready: 'Bereit',
  moving: 'In Bewegung',
  unloaded: 'Matte frei',
  error: 'Fehler',
  unknown: 'Keine Antwort',
  not_found: 'Nicht verbunden',
}

const STATE_DOT: Record<string, string> = {
  ready: 'bg-green-500',
  moving: 'bg-yellow-400',
  unloaded: 'bg-orange-400',
  error: 'bg-red-500',
  unknown: 'bg-neutral-500',
  not_found: 'bg-neutral-500',
}

export function TopBar({
  fileName, dirty, onSave, jobState, hasDesign, tool, device, deviceLoading, deviceError,
  onNew, onOpenProject, onPreview, onSend, onCancel, onConnect, onDisconnect, mode, onModeChange, serviceEnabled, theme, onThemeChange,
}: Props) {
  const busy = jobState === 'previewing' || jobState === 'sending'
  const action = tool === 'pen' ? 'Zeichnen' : 'Schneiden'

  return (
    <header className="flex items-center gap-3 h-12 px-3 bg-neutral-900 border-b border-neutral-800 text-neutral-100">
      <span className="font-semibold tracking-tight">CutCutGo Studio</span>
      <div className="w-px h-6 bg-neutral-800" />

      {/* Project: name and the file actions that belong to it */}
      <div className="flex items-center gap-1" role="group" aria-label="Projekt">
        <span className="text-sm truncate max-w-[14rem] px-1" title={fileName ?? undefined}>
          <span className="text-neutral-500">Projekt: </span>
          {fileName ?? 'Unbenannt'}
          {dirty && <span className="text-amber-400" title="Ungespeicherte Änderungen"> •</span>}
        </span>
        <button onClick={onNew} className={fileBtn} title="Neues, leeres Projekt (Strg+N)">
          <FileIcon d="M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6" />Neu
        </button>
        <button onClick={onOpenProject} className={fileBtn} title="Gespeichertes Projekt (.ccgproj) öffnen (Strg+O)">
          <FileIcon d="M3 7h6l2 2h10v10H3z" />Öffnen
        </button>
        <button onClick={onSave} className={fileBtn} title="Projekt speichern (Strg+S), Speichern unter: Strg+Umschalt+S">
          <FileIcon d="M5 3h11l3 3v15H5zM8 3v5h8V3M8 21v-7h8v7" />Speichern
        </button>
      </div>

      <div className="flex-1" />

      {jobState === 'done' && <span className="text-sm text-green-400">Fertig</span>}
      {jobState === 'error' && <span className="text-sm text-red-400">Fehler – siehe Hinweis</span>}

      <button
        onClick={onPreview}
        disabled={!hasDesign || busy}
        className={`${btnCls} bg-neutral-800 hover:bg-neutral-700`}
        title="Zeigt die Fahrwege so, wie sie an die Maschine gehen"
      >
        {jobState === 'previewing' ? 'Berechne…' : 'Vorschau'}
      </button>

      {jobState === 'sending' ? (
        <button onClick={onCancel} className={`${btnCls} bg-red-700 hover:bg-red-600`}>
          Abbrechen
        </button>
      ) : (
        <button
          onClick={onSend}
          disabled={!hasDesign || !device.connected || busy}
          className={`${btnCls} bg-green-600 hover:bg-green-500 text-white`}
          title={!device.connected ? 'Erst die Maschine verbinden' : undefined}
        >
          {action}
        </button>
      )}

      <div className="w-px h-6 bg-neutral-800" />

      <button
        onClick={() => onThemeChange(nextThemeMode(theme))}
        className={`${btnCls} bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs`}
        title={`Farbschema: ${THEME_MODES.find(m => m.value === theme)?.label}. Klicken zum Wechseln (Dunkel, Hell, Wie System).`}
        aria-label="Farbschema wechseln">
        {THEME_MODES.find(m => m.value === theme)?.icon} {THEME_MODES.find(m => m.value === theme)?.label}
      </button>

      {serviceEnabled && (
        <div className="w-40">
          <Segmented value={mode} onChange={onModeChange}
            options={[{ value: 'design', label: 'Design' }, { value: 'service', label: 'Service', title: 'Manuelle Bedienung und Regelung' }]} />
        </div>
      )}

      <MachineBadge
        device={device}
        loading={deviceLoading}
        error={deviceError}
        onConnect={onConnect}
        onDisconnect={onDisconnect}
        busy={busy}
      />
    </header>
  )
}

function MachineBadge({
  device, loading, error, onConnect, onDisconnect, busy,
}: {
  device: DeviceStatus
  loading: boolean
  error: string | null
  onConnect: () => void
  onDisconnect: () => void
  busy: boolean
}) {
  const st = device.connected ? device.status : 'not_found'
  // Only the release X.Y.Z is shown; the build id stays in the tooltip.
  const fw = device.connected
    ? device.servo
      ? `Firmware ${device.firmware_version ?? 'Entwicklungsstand'}`
      : 'Alte Firmware – Geschwindigkeit ohne Wirkung'
    : null
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={`w-2.5 h-2.5 rounded-full ${STATE_DOT[st] ?? 'bg-neutral-500'}`} />
      <div className="flex flex-col leading-tight">
        <span>{STATE_TEXT[st] ?? st}{device.connected && device.port ? ` · ${device.port}` : ''}</span>
        {(fw || error) && (
          <span className={`text-[11px] ${error ? 'text-red-400' : device.servo ? 'text-neutral-500' : 'text-orange-400'}`}
            title={device.version ?? undefined}>
            {error ?? fw}
          </span>
        )}
      </div>
      {device.connected ? (
        <button onClick={onDisconnect} disabled={busy}
          className={`${btnCls} bg-neutral-800 hover:bg-neutral-700 text-xs`}>Trennen</button>
      ) : (
        <button onClick={onConnect} disabled={loading}
          className={`${btnCls} bg-blue-600 hover:bg-blue-500 text-white text-xs`}>
          {loading ? 'Verbinde…' : 'Verbinden'}
        </button>
      )}
    </div>
  )
}
