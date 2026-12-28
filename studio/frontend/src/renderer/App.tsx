import { useState, useCallback, useEffect, useMemo } from 'react'
import { loadSettings, saveSettings, loadUnit, saveUnit } from './settingsStorage'
import { formatLength, type Unit } from './view/units'
import type { CutSettings, PathList, MediaPreset } from './types'
import { api } from './api/client'
import { parseSvgToMmPaths } from './svg/parser'
import { bbox } from './view/viewport'
import { useDevice } from './hooks/useDevice'
import { useJob } from './hooks/useJob'
import { useImport } from './hooks/useImport'
import { TopBar } from './components/TopBar'
import { ToolRail } from './components/ToolRail'
import { MatCanvas } from './components/MatCanvas'
import { DesignPanel, MIN_SCALE, MAX_SCALE } from './components/DesignPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { MatPanel } from './components/MatPanel'
import { MotionTestPanel } from './components/MotionTestPanel'
import { ImportPanel } from './components/ImportPanel'
import { TeachPanel } from './components/TeachPanel'
import { useTeachPanel } from './hooks/useTeachPanel'

type Tab = 'design' | 'material' | 'machine'
const TABS: { id: Tab; label: string }[] = [
  { id: 'design', label: 'Design' },
  { id: 'material', label: 'Material' },
  { id: 'machine', label: 'Maschine' },
]
const PX_PER_MM_100 = 96 / 25.4

export default function App() {
  const [settings, setSettings] = useState<CutSettings>(() => loadSettings())
  useEffect(() => { saveSettings(settings) }, [settings])
  const [mediaPresets, setMediaPresets] = useState<MediaPreset[]>([])
  const [parsedPaths, setParsedPaths] = useState<PathList | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [svgWarning, setSvgWarning] = useState<string | null>(null)
  const [scale, setScale] = useState<number>(1.0)
  const [showImportPanel, setShowImportPanel] = useState(false)
  const [tab, setTab] = useState<Tab>('design')
  const [cursorMm, setCursorMm] = useState<[number, number] | null>(null)
  const [zoom, setZoom] = useState(1)
  const [fitToken, setFitToken] = useState(0)
  const [unit, setUnit] = useState<Unit>(() => loadUnit())
  useEffect(() => { saveUnit(unit) }, [unit])

  const { status: deviceStatus, loading: deviceLoading, error: deviceError, connect, disconnect } = useDevice()
  const { state: jobState, previewPaths, error: jobError, preview, send, cancel, reset } = useJob()
  const importHook = useImport()
  const [showTeachPanel, setShowTeachPanel] = useState(false)
  const teachPanelState = useTeachPanel(deviceStatus.connected)

  useEffect(() => {
    return window.electron.ipcRenderer.on('teach-panel:toggle', () => {
      setShowTeachPanel(s => !s)
    })
  }, [])

  useEffect(() => {
    api.listMedia().then(setMediaPresets).catch(() => {})
  }, [])

  const handleOpenFile = useCallback(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.svg,.png,.jpg,.jpeg'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return
      const ext = file.name.split('.').pop()?.toLowerCase()

      if (ext === 'svg') {
        let text = await file.text()
        setSvgWarning(null)
        let appHandledTextWarning = false

        if (/<text[\s>]/i.test(text)) {
          const result = await window.electron.ipcRenderer.invoke(
            'svg:flattenText', text,
          ) as { ok: boolean; svg?: string }
          if (result.ok && result.svg) {
            text = result.svg
            // Only suppress text warning if Inkscape actually removed all text nodes
            if (!/<text[\s>]/i.test(text)) {
              appHandledTextWarning = true
            }
          } else {
            setSvgWarning(
              'Hinweis: Text-Elemente wurden übersprungen — zum Schneiden bitte in Inkscape zu Pfaden konvertieren (Pfad → Objekt in Pfad umwandeln).',
            )
            appHandledTextWarning = true
          }
        }

        setFileName(file.name)
        const parsedSvg = parseSvgToMmPaths(
          text,
          undefined,
          (msg) => setSvgWarning(msg),
          appHandledTextWarning,
        )
        setParsedPaths(parsedSvg.paths)
        setScale(1.0)
        setTab('design')
        reset()
      } else if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') {
        setFileName(file.name)
        importHook.setFile(file)
        importHook.setParams({ ...importHook.params, media_width_mm: settings.media_width_mm })
        setShowImportPanel(true)
      }
    }
    input.click()
  }, [reset, importHook.setFile, importHook.setParams, importHook.params.media_width_mm, settings.media_width_mm])

  const handleImportAccept = useCallback((enabledColors?: Set<string>) => {
    const paths = importHook.accept(enabledColors)
    if (paths && paths.length > 0) {
      setParsedPaths(paths)
      setScale(1.0)
      setTab('design')
      reset()
    }
    setShowImportPanel(false)
    importHook.reset()
  }, [importHook.accept, importHook.reset, reset])

  const handleImportCancel = useCallback(() => {
    setShowImportPanel(false)
    importHook.reset()
  }, [importHook.reset])

  const handlePreview = useCallback(() => {
    if (!parsedPaths) return
    const scaled = parsedPaths.map(p => p.map(([x, y]) => [x * scale, y * scale] as [number, number]))
    preview({ paths: scaled, settings })
  }, [parsedPaths, settings, scale, preview])

  const handleSend = useCallback(() => {
    if (!parsedPaths) return
    const scaled = parsedPaths.map(p => p.map(([x, y]) => [x * scale, y * scale] as [number, number]))
    send({ paths: scaled, settings })
  }, [parsedPaths, settings, scale, send])

  const handleOffsetChange = useCallback((x: number, y: number) => {
    setSettings(s => ({ ...s, x_offset: Math.round(x * 10) / 10, y_offset: Math.round(y * 10) / 10 }))
    reset()
  }, [reset])

  const handleScaleChange = useCallback((s: number) => {
    setScale(Math.max(MIN_SCALE, Math.min(MAX_SCALE, Math.round(s * 1000) / 1000)))
    reset()
  }, [reset])

  const designBounds = useMemo(() => bbox(parsedPaths), [parsedPaths])
  const hasDesign = !!designBounds

  return (
    <div className="flex flex-col h-screen bg-neutral-950 text-neutral-100">
      <TopBar
        fileName={fileName}
        jobState={jobState}
        hasDesign={hasDesign}
        tool={settings.tool}
        device={deviceStatus}
        deviceLoading={deviceLoading}
        deviceError={deviceError}
        onOpenFile={handleOpenFile}
        onPreview={handlePreview}
        onSend={handleSend}
        onCancel={cancel}
        onConnect={connect}
        onDisconnect={disconnect}
      />

      {(svgWarning || jobError) && (
        <div className={`flex items-center gap-2 px-4 py-1.5 text-xs border-b ${
          jobError ? 'bg-red-950/70 text-red-300 border-red-900' : 'bg-amber-950/60 text-amber-300 border-amber-900'
        }`}>
          <span className="flex-1">{jobError ?? svgWarning}</span>
          {!jobError && (
            <button onClick={() => setSvgWarning(null)} className="hover:text-amber-100" aria-label="Meldung schließen">✕</button>
          )}
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        <ToolRail onOpenFile={handleOpenFile} onFit={() => setFitToken(t => t + 1)} />

        <MatCanvas
          paths={parsedPaths}
          previewPaths={previewPaths}
          scale={scale}
          xOffsetMm={settings.x_offset}
          yOffsetMm={settings.y_offset}
          matWidthMm={settings.media_width_mm}
          matHeightMm={settings.media_height_mm}
          onOffsetChange={handleOffsetChange}
          onScaleChange={handleScaleChange}
          onCursor={setCursorMm}
          onZoom={setZoom}
          fitToken={fitToken}
          unit={unit}
        />

        <aside className="w-72 flex-shrink-0 flex flex-col bg-neutral-900 border-l border-neutral-800">
          <div className="flex border-b border-neutral-800" role="tablist">
            {TABS.map(t => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`flex-1 py-2.5 text-sm ${
                  tab === t.id ? 'text-white border-b-2 border-blue-500' : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            {tab === 'design' && (
              <DesignPanel
                bounds={designBounds}
                scale={scale}
                xOffsetMm={settings.x_offset}
                yOffsetMm={settings.y_offset}
                matWidthMm={settings.media_width_mm}
                matHeightMm={settings.media_height_mm}
                onOffsetChange={handleOffsetChange}
                onScaleChange={handleScaleChange}
                unit={unit}
              />
            )}
            {tab === 'material' && (
              <SettingsPanel settings={settings} mediaPresets={mediaPresets} onChange={setSettings} />
            )}
            {tab === 'machine' && (
              <div className="flex flex-col gap-4">
                <MatPanel
                  deviceConnected={deviceStatus.connected}
                  jobBusy={jobState === 'sending'}
                  jobState={jobState}
                />
                <MotionTestPanel
                  deviceConnected={deviceStatus.connected}
                  jobBusy={jobState === 'sending'}
                />
              </div>
            )}
          </div>
        </aside>
      </div>

      <footer className="flex items-center gap-4 h-7 px-3 text-[11px] text-neutral-500 bg-neutral-900 border-t border-neutral-800">
        <span className="w-40">{cursorMm ? `X ${formatLength(cursorMm[0], unit)}  Y ${formatLength(cursorMm[1], unit)}` : ''}</span>
        <span>
          {designBounds
            ? `Design ${formatLength(designBounds.w * scale, unit)} × ${formatLength(designBounds.h * scale, unit)}`
            : 'Kein Design'}
        </span>
        <span>{settings.tool === 'pen' ? 'Stift' : 'Messer'} · {
          { slow: 'Langsam', normal: 'Normal', fast: 'Schnell' }[settings.speed_mode]
        }</span>
        <span className="flex-1" />
        <div className="flex rounded overflow-hidden border border-neutral-700" role="radiogroup" aria-label="Einheit">
          {(['in', 'cm'] as Unit[]).map(u => (
            <button key={u} role="radio" aria-checked={unit === u} onClick={() => setUnit(u)}
              className={`px-2 ${unit === u ? 'bg-neutral-700 text-neutral-100' : 'hover:bg-neutral-800'}`}>
              {u === 'in' ? 'Zoll' : 'cm'}
            </button>
          ))}
        </div>
        <span>Zoom {Math.round(zoom / PX_PER_MM_100 * 100)} %</span>
      </footer>

      {showImportPanel && importHook.file && (
        <ImportPanel
          file={importHook.file}
          params={importHook.params}
          onParamsChange={importHook.setParams}
          result={importHook.traceResult}
          loading={importHook.traceLoading}
          error={importHook.traceError}
          onAccept={handleImportAccept}
          onCancel={handleImportCancel}
        />
      )}

      {showTeachPanel && (
        <TeachPanel
          state={teachPanelState}
          deviceConnected={deviceStatus.connected}
          jobBusy={jobState === 'previewing' || jobState === 'sending'}
          onClose={() => setShowTeachPanel(false)}
        />
      )}
    </div>
  )
}
