import { useState, useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import { loadSettings, saveSettings, loadUnit, saveUnit } from './settingsStorage'
import { formatLength, type Unit } from './view/units'
import type { CutSettings, PathList, MediaPreset } from './types'
import { api } from './api/client'
import { parseSvgToMmPaths } from './svg/parser'
import { docReducer, emptyDoc, jobPaths, makeObject, normalizePaths, place, unionBox, type ObjectPatch, type ObjectSource } from './doc/document'
import { SHAPE_LABEL, defaultShape, shapePaths, type ShapeKind } from './design/shapes'
import { DEFAULT_SINGLE_FONT, listOutlineFonts, loadFont, type FontInfo, type FontRef } from './design/fonts'
import { DEFAULT_TEXT, layoutText } from './design/text'
import { CUT_WIDTH_MM } from './view/units'
import { parseProject, serializeProject, ProjectError } from './doc/project'
import { applyTheme, isThemeMode, loadThemeMode, saveThemeMode, type ThemeMode } from './theme'
import { AboutFirmware, AboutStudio, type AboutKind } from './brand/AboutDialog'
import { useDevice } from './hooks/useDevice'
import { useJob } from './hooks/useJob'
import { useImport } from './hooks/useImport'
import { TopBar } from './components/TopBar'
import { ToolRail } from './components/ToolRail'
import { MatCanvas } from './components/MatCanvas'
import { DesignPanel } from './components/DesignPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { MatPanel } from './components/MatPanel'
import { ImportPanel } from './components/ImportPanel'
import { ServiceView } from './components/ServiceView'
import { useTeachPanel } from './hooks/useTeachPanel'

// Design: what is drawn. Plotter: everything for the job (mat, tool, material, speed, advanced).
type Tab = 'design' | 'job'
const TABS: { id: Tab; label: string; title: string }[] = [
  { id: 'design', label: 'Design', title: 'Objekte, Position, Größe, Text und Formen' },
  { id: 'job', label: 'Plotter', title: 'Matte, Werkzeug, Material und Geschwindigkeit für das Zeichnen oder Schneiden' },
]
const PX_PER_MM_100 = 96 / 25.4
const SERVICE_KEY = 'treecut.serviceEnabled.v1'

/** Name of a text object: its first line, shortened. */
function textName(text: string): string {
  const line = text.split('\n').find(l => l.trim())?.trim() ?? ''
  return line ? (line.length > 24 ? `${line.slice(0, 23)}…` : line) : 'Text'
}

export default function App() {
  const [settings, setSettings] = useState<CutSettings>(() => loadSettings())
  useEffect(() => { saveSettings(settings) }, [settings])
  const [mediaPresets, setMediaPresets] = useState<MediaPreset[]>([])
  const [doc, dispatch] = useReducer(docReducer, emptyDoc)
  const [project, setProject] = useState<{ path: string | null; name: string | null }>({ path: null, name: null })
  // Objects as last saved or opened: anything else is an unsaved change.
  const [savedObjects, setSavedObjects] = useState(doc.objects)
  const dirty = doc.objects !== savedObjects && !(doc.objects.length === 0 && savedObjects.length === 0)
  const [fileName, setFileName] = useState<string | null>(null)
  const [svgWarning, setSvgWarning] = useState<string | null>(null)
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
  // 'service' = manual mode: machine control, servo settings and analysis.
  const [mode, setMode] = useState<'design' | 'service'>('design')
  const modeRef = useRef(mode)
  modeRef.current = mode
  const machineState = useTeachPanel(deviceStatus.connected)

  // The service area is optional: switched on in Extras (or the Maschine tab), remembered.
  const [serviceEnabled, setServiceEnabledState] = useState(() => {
    try { return localStorage.getItem(SERVICE_KEY) === '1' } catch { return false }
  })
  const setServiceEnabled = useCallback((on: boolean) => {
    setServiceEnabledState(on)
    try { localStorage.setItem(SERVICE_KEY, on ? '1' : '0') } catch { /* ignore */ }
    setMode(on ? 'service' : 'design')
  }, [])
  useEffect(() => {
    // keep the menu checkbox in step
    window.electron.ipcRenderer.send('service:state', serviceEnabled)
  }, [serviceEnabled])
  useEffect(() => {
    return window.electron.ipcRenderer.on('service:set', (_e: unknown, on: boolean) => setServiceEnabled(!!on))
  }, [setServiceEnabled])

  // Colour scheme: dark / light / follow the system. The menu (View > Farbschema) and the button in
  // the top bar both end here; the main process is told so the menu radio and the window follow.
  const [theme, setThemeState] = useState<ThemeMode>(loadThemeMode)
  const setTheme = useCallback((m: ThemeMode) => {
    setThemeState(m)
    saveThemeMode(m)
  }, [])
  useEffect(() => {
    const eff = applyTheme(theme)
    window.electron.ipcRenderer.send('theme:state', theme, eff)
    if (theme !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const onChange = () => window.electron.ipcRenderer.send('theme:state', theme, applyTheme(theme))
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [theme])
  useEffect(() => {
    return window.electron.ipcRenderer.on('theme:set', (_e: unknown, m: unknown) => { if (isThemeMode(m)) setTheme(m) })
  }, [setTheme])

  useEffect(() => {
    api.listMedia().then(setMediaPresets).catch(() => {})
  }, [])

  // Any change of the design makes an old preview wrong.
  const docRef = useRef(doc)
  docRef.current = doc
  useEffect(() => { reset() }, [doc.objects, reset])

  /** Adds an object next to the existing ones (left to right, then the next row). */
  const addObject = useCallback((name: string, paths: PathList, source?: ObjectSource) => {
    if (paths.length === 0) return
    const margin = unit === 'in' ? 6.35 : 10
    const gap = 5
    const o = makeObject(name, paths, 0, 0, source)
    const size = place(o).box
    const all = unionBox(docRef.current.objects.map(x => place(x).box))
    let x = margin, y = margin
    if (all) {
      const usable = Math.min(settings.media_width_mm, CUT_WIDTH_MM)
      if (all.x + all.w + gap + size.w <= usable) { x = all.x + all.w + gap; y = all.y }
      else { x = margin; y = all.y + all.h + gap }
    }
    dispatch({ type: 'add', objects: [{ ...o, x, y }] })
    setTab('design')
  }, [unit, settings.media_width_mm])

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
        addObject(file.name.replace(/\.svg$/i, ''), parsedSvg.paths)
      } else if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') {
        setFileName(file.name)
        importHook.setFile(file)
        importHook.setParams({ ...importHook.params, media_width_mm: settings.media_width_mm })
        setShowImportPanel(true)
      }
    }
    input.click()
  }, [addObject, importHook.setFile, importHook.setParams, importHook.params.media_width_mm, settings.media_width_mm])

  const handleImportAccept = useCallback((enabledColors?: Set<string>) => {
    const paths = importHook.accept(enabledColors)
    if (paths && paths.length > 0) {
      addObject((importHook.file?.name ?? 'Bild').replace(/\.(png|jpe?g)$/i, ''), paths)
    }
    setShowImportPanel(false)
    importHook.reset()
  }, [importHook.accept, importHook.reset, importHook.file, addObject])

  const handleImportCancel = useCallback(() => {
    setShowImportPanel(false)
    importHook.reset()
  }, [importHook.reset])

  // The job: all visible objects at their mat position. The offsets (advanced
  // settings) only correct the machine, e.g. when drawings come out shifted.
  const job = useCallback(() => ({
    paths: jobPaths(doc.objects),
    settings,
  }), [doc.objects, settings])

  const handlePreview = useCallback(() => { preview(job()) }, [job, preview])
  const handleSend = useCallback(async () => {
    // Without a loaded mat the job draws on the rollers: ask first.
    const mat = await api.getPosition().then(p => p.mat_state ?? 'unknown').catch(() => null)
    if (mat !== null && mat !== 'loaded'
      && !window.confirm('Die Matte ist nicht eingezogen.\n\nWirklich ohne eingezogene Matte starten?')) return
    send(job())
  }, [job, send])

  const update = useCallback((patches: Record<string, ObjectPatch>) => dispatch({ type: 'update', patches }), [])
  const liveUpdate = useCallback((patches: Record<string, ObjectPatch>) => dispatch({ type: 'update', patches, record: false }), [])
  const beginEdit = useCallback(() => dispatch({ type: 'checkpoint' }), [])

  // ── shapes and text ──
  const [outlineFonts, setOutlineFonts] = useState<FontInfo[]>([])
  useEffect(() => { listOutlineFonts().then(setOutlineFonts) }, [])

  /** Paths of an editable object; text needs its font loaded first. */
  const sourcePaths = useCallback(async (source: ObjectSource): Promise<PathList> =>
    source.type === 'shape'
      ? shapePaths(source.shape)
      : layoutText(source.text, await loadFont(source.text.font)), [])

  const addShape = useCallback((kind: ShapeKind) => {
    const shape = defaultShape(kind)
    addObject(SHAPE_LABEL[kind], shapePaths(shape), { type: 'shape', shape })
  }, [addObject])

  const addText = useCallback(async () => {
    // pen: single-line font; blade: an outline font (Arial if installed)
    let font: FontRef = DEFAULT_SINGLE_FONT
    if (settings.tool === 'blade') {
      const f = outlineFonts.find(x => x.label === 'Arial')
        ?? outlineFonts.find(x => x.label === 'Montserrat Regular')   // bundled, on every system
        ?? outlineFonts[0]
      if (f) font = { kind: f.kind, id: f.id }
    }
    const source: ObjectSource = { type: 'text', text: { ...DEFAULT_TEXT, font } }
    try {
      addObject(textName(source.text.text), await sourcePaths(source), source)
    } catch (e) {
      setSvgWarning(`Schrift konnte nicht geladen werden: ${e instanceof Error ? e.message : e}`)
    }
  }, [addObject, sourcePaths, settings.tool, outlineFonts])

  // Newest request wins, so a slow font load cannot overwrite later typing.
  const sourceSeq = useRef(new Map<string, number>())
  const setSource = useCallback(async (id: string, source: ObjectSource, record = true) => {
    const seq = (sourceSeq.current.get(id) ?? 0) + 1
    sourceSeq.current.set(id, seq)
    let paths: PathList
    try {
      paths = await sourcePaths(source)
    } catch (e) {
      setSvgWarning(`Schrift konnte nicht geladen werden: ${e instanceof Error ? e.message : e}`)
      return
    }
    if (sourceSeq.current.get(id) !== seq) return
    const patch: ObjectPatch = { source, paths: normalizePaths(paths) }
    // a text keeps its content as name, unless the user renamed it
    const old = docRef.current.objects.find(o => o.id === id)
    if (source.type === 'text' && old?.source?.type === 'text' && old.name === textName(old.source.text.text)) {
      patch.name = textName(source.text.text)
    }
    dispatch({ type: 'update', patches: { [id]: patch }, record })
  }, [sourcePaths])
  const select = useCallback((ids: string[]) => dispatch({ type: 'select', ids }), [])
  const duplicate = useCallback(() => dispatch({ type: 'duplicate', ids: docRef.current.selected, offsetMm: 5 }), [])
  const remove = useCallback(() => dispatch({ type: 'remove', ids: docRef.current.selected }), [])

  // Shortcuts: undo/redo, duplicate, delete, select all, arrows move (Shift: 10x).
  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return
      if (modeRef.current !== 'design') return
      const ctrl = e.ctrlKey || e.metaKey
      const st = docRef.current
      // Ctrl+Z/Y/A/D come through the application menu (see the 'menu' listener).
      if (ctrl) return
      if (e.key === 'Delete' || e.key === 'Backspace') remove()
      else if (e.key === 'Escape') dispatch({ type: 'select', ids: [] })
      else if (e.key.startsWith('Arrow') && st.selected.length > 0) {
        const step = (unit === 'in' ? 25.4 / 16 : 1) * (e.shiftKey ? 10 : 1)
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        const patches: Record<string, ObjectPatch> = {}
        for (const o of st.objects) if (st.selected.includes(o.id)) patches[o.id] = { x: o.x + dx, y: o.y + dy }
        dispatch({ type: 'update', patches })
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onShortcut)
    return () => window.removeEventListener('keydown', onShortcut)
  }, [duplicate, remove, unit])

  const confirmDiscard = useCallback(
    () => !dirty || window.confirm('Ungespeicherte Änderungen verwerfen?'),
    [dirty],
  )

  const saveProject = useCallback(async (saveAs: boolean) => {
    const st = docRef.current
    const res = await window.electron.ipcRenderer.invoke('project:save', {
      content: serializeProject(st.objects, settings),
      path: saveAs ? null : project.path,
      name: project.name?.replace(/\.(tcproj|ccgproj)$/i, '') ?? fileName ?? 'Projekt',
    }) as { ok: boolean; path?: string; name?: string; error?: string; canceled?: boolean }
    if (res.ok) {
      setProject({ path: res.path ?? null, name: res.name ?? null })
      setSavedObjects(st.objects)
    } else if (!res.canceled) {
      setSvgWarning(`Speichern fehlgeschlagen: ${res.error ?? 'unbekannter Fehler'}`)
    }
  }, [settings, project, fileName])

  const openProject = useCallback(async () => {
    if (!confirmDiscard()) return
    const res = await window.electron.ipcRenderer.invoke('project:open') as
      { ok: boolean; path?: string; name?: string; content?: string; error?: string; canceled?: boolean }
    if (!res.ok) {
      if (!res.canceled) setSvgWarning(`Öffnen fehlgeschlagen: ${res.error ?? 'unbekannter Fehler'}`)
      return
    }
    try {
      const p = parseProject(res.content ?? '')
      dispatch({ type: 'load', objects: p.objects })
      setSavedObjects(p.objects)
      // the offset belongs to this machine, not to the project
      setSettings(s => ({ ...s, ...p.settings, x_offset: s.x_offset, y_offset: s.y_offset }))
      setProject({ path: res.path ?? null, name: res.name ?? null })
      setFileName(null)
      setTab('design')
    } catch (e) {
      setSvgWarning(e instanceof ProjectError ? e.message : `Öffnen fehlgeschlagen: ${e}`)
    }
  }, [confirmDiscard])

  const newProject = useCallback(() => {
    if (!confirmDiscard()) return
    dispatch({ type: 'load', objects: [] })
    setSavedObjects([])
    setProject({ path: null, name: null })
    setFileName(null)
  }, [confirmDiscard])

  // Application menu (File / Edit). Inside a text field, undo and select-all act on the text.
  // Help > Über Treecut Studio
  const [aboutOpen, setAboutOpen] = useState<AboutKind | null>(null)
  const [appVersion, setAppVersion] = useState<string | null>(null)
  useEffect(() => { if (aboutOpen === 'studio') api.health().then(h => setAppVersion(h.version)).catch(() => {}) }, [aboutOpen])

  const menuActions = useRef<Record<string, () => void>>({})
  menuActions.current = {
    new: newProject,
    'open-project': openProject,
    save: () => saveProject(false),
    'save-as': () => saveProject(true),
    import: handleOpenFile,
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
    'select-all': () => dispatch({ type: 'select', ids: docRef.current.objects.map(o => o.id) }),
    duplicate,
    about: () => setAboutOpen('studio'),
    'about-firmware': () => setAboutOpen('firmware'),
  }
  useEffect(() => {
    return window.electron.ipcRenderer.on('menu', (_e: unknown, action: string) => {
      const t = document.activeElement as HTMLElement | null
      const inField = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')
      if (inField && (action === 'undo' || action === 'redo' || action === 'select-all')) {
        document.execCommand(action === 'select-all' ? 'selectAll' : action)
        return
      }
      if (action === 'about' || action === 'about-firmware') { menuActions.current[action]?.(); return }
      if (modeRef.current !== 'design' && ['undo', 'redo', 'select-all', 'duplicate'].includes(action)) return
      menuActions.current[action]?.()
    })
  }, [])

  const visibleBox = useMemo(
    () => unionBox(doc.objects.filter(o => o.visible).map(o => place(o).box)),
    [doc.objects],
  )
  const selectionBox = useMemo(
    () => unionBox(doc.objects.filter(o => doc.selected.includes(o.id)).map(o => place(o).box)),
    [doc.objects, doc.selected],
  )
  const hasDesign = !!visibleBox
  // name of the saved project; "Unbenannt" (in the top bar) until it is saved once
  const titleName = project.name?.replace(/\.(tcproj|ccgproj)$/i, '') ?? null

  return (
    <div className="flex flex-col h-screen bg-neutral-950 text-neutral-100">
      <TopBar
        fileName={titleName}
        dirty={dirty}
        onSave={() => saveProject(false)}
        jobState={jobState}
        hasDesign={hasDesign}
        tool={settings.tool}
        device={deviceStatus}
        deviceLoading={deviceLoading}
        deviceError={deviceError}
        onNew={newProject}
        onOpenProject={openProject}
        onPreview={handlePreview}
        onSend={handleSend}
        onCancel={cancel}
        onConnect={connect}
        onDisconnect={disconnect}
        mode={mode}
        onModeChange={setMode}
        serviceEnabled={serviceEnabled}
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

      {mode === 'service' && (
        <ServiceView device={deviceStatus} jobBusy={jobState === 'sending'} machine={machineState} />
      )}

      <div className={`flex flex-1 min-h-0 ${mode === 'design' ? '' : 'hidden'}`}>
        <ToolRail onOpenFile={handleOpenFile} onFit={() => setFitToken(t => t + 1)}
          onAddShape={addShape} onAddText={addText} />

        <MatCanvas
          objects={doc.objects}
          selected={doc.selected}
          previewPaths={previewPaths}
          matWidthMm={settings.media_width_mm}
          matHeightMm={settings.media_height_mm}
          onSelect={select}
          onBeginEdit={beginEdit}
          onLiveUpdate={liveUpdate}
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
                title={t.title}
                className={`flex-1 py-2.5 text-sm ${
                  tab === t.id ? 'text-neutral-50 border-b-2 border-blue-500' : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            {tab === 'design' && (
              <DesignPanel
                objects={doc.objects}
                selected={doc.selected}
                matWidthMm={settings.media_width_mm}
                matHeightMm={settings.media_height_mm}
                unit={unit}
                onUpdate={update}
                onSelect={select}
                onDuplicate={duplicate}
                onDelete={remove}
                onReorder={(id, delta) => dispatch({ type: 'reorder', id, delta })}
                tool={settings.tool}
                outlineFonts={outlineFonts}
                onSource={setSource}
                onBeginEdit={beginEdit}
              />
            )}
            {tab === 'job' && (
              <div className="flex flex-col gap-4">
                <MatPanel
                  deviceConnected={deviceStatus.connected}
                  jobBusy={jobState === 'sending'}
                  jobState={jobState}
                />
                <div className="border-t border-neutral-800 pt-3">
                  <SettingsPanel settings={settings} mediaPresets={mediaPresets} onChange={setSettings} />
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      <footer className={`${mode === 'design' ? 'flex' : 'hidden'} items-center gap-4 h-7 px-3 text-[11px] text-neutral-500 bg-neutral-900 border-t border-neutral-800`}>
        <span className="w-40">{cursorMm ? `X ${formatLength(cursorMm[0], unit)}  Y ${formatLength(cursorMm[1], unit)}` : ''}</span>
        <span>
          {selectionBox
            ? `Auswahl ${doc.selected.length} · ${formatLength(selectionBox.w, unit)} × ${formatLength(selectionBox.h, unit)}`
            : visibleBox
              ? `Design ${formatLength(visibleBox.w, unit)} × ${formatLength(visibleBox.h, unit)}`
              : 'Kein Design'}
        </span>
        <span>{settings.tool === 'pen' ? 'Stift (A)' : 'Messer (B)'} · {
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

      {aboutOpen === 'studio' && <AboutStudio appVersion={appVersion} onClose={() => setAboutOpen(null)} />}
      {aboutOpen === 'firmware' && (
        <AboutFirmware connected={deviceStatus.connected} version={deviceStatus.firmware_version ?? null}
          build={deviceStatus.firmware_build ?? null} onClose={() => setAboutOpen(null)} />
      )}
    </div>
  )
}
