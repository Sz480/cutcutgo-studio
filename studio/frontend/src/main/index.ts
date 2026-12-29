import { app, BrowserWindow, shell, ipcMain, Menu, dialog, nativeTheme } from 'electron'
import { basename, join } from 'path'
import { execFile } from 'child_process'
import { writeFileSync, readFileSync, unlinkSync } from 'fs'
import { tmpdir } from 'os'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { startPythonBackend, stopPythonBackend } from './python_manager'
import { registerFontIpc } from './fonts'
import { openHandbook, registerHandbookIpc } from './handbook'

registerHandbookIpc()
registerFontIpc()

const INKSCAPE_CANDIDATES = [
  'inkscape',
  'C:\\Program Files\\Inkscape\\bin\\inkscape.exe',
  'C:\\Program Files (x86)\\Inkscape\\bin\\inkscape.exe',
  '/usr/bin/inkscape',
  '/usr/local/bin/inkscape',
  '/Applications/Inkscape.app/Contents/MacOS/inkscape',
]

function tryFlattenWithInkscape(svgContent: string, candidate: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const ts = Date.now()
    const tmpIn = join(tmpdir(), `ccg-${ts}-in.svg`)
    const tmpOut = join(tmpdir(), `ccg-${ts}-out.svg`)
    writeFileSync(tmpIn, svgContent, 'utf8')
    execFile(
      candidate,
      ['--actions=select-all;object-to-path', `--export-filename=${tmpOut}`, tmpIn],
      { timeout: 10000 },
      (err) => {
        try { unlinkSync(tmpIn) } catch { /* ignore */ }
        if (err) {
          try { unlinkSync(tmpOut) } catch { /* ignore */ }
          return reject(err)
        }
        try {
          const result = readFileSync(tmpOut, 'utf8')
          unlinkSync(tmpOut)
          resolve(result)
        } catch (e) {
          reject(e)
        }
      },
    )
  })
}

ipcMain.handle('svg:flattenText', async (_event, svgContent: string) => {
  for (const candidate of INKSCAPE_CANDIDATES) {
    try {
      const svg = await tryFlattenWithInkscape(svgContent, candidate)
      return { ok: true, svg }
    } catch {
      // try next candidate
    }
  }
  return { ok: false }
})

let mainWindow: BrowserWindow | null = null

// ── Project files ────────────────────────────────────────────────────────────
const PROJECT_FILTERS = [{ name: 'Treecut-Projekt', extensions: ['tcproj'] }]
// opening also accepts projects of CutCutGo Studio (the app's former name)
const OPEN_FILTERS = [{ name: 'Treecut-Projekt', extensions: ['tcproj', 'ccgproj'] }]

ipcMain.handle('project:save', async (_e, args: { content: string; path?: string | null; name?: string }) => {
  let target = args.path ?? null
  if (!target) {
    const r = await dialog.showSaveDialog(mainWindow!, {
      title: 'Projekt speichern',
      defaultPath: `${args.name || 'Projekt'}.tcproj`,
      filters: PROJECT_FILTERS,
    })
    if (r.canceled || !r.filePath) return { ok: false, canceled: true }
    target = r.filePath
  }
  try {
    writeFileSync(target, args.content, 'utf8')
    return { ok: true, path: target, name: basename(target) }
  } catch (e) {
    return { ok: false, error: String(e) }
  }
})

ipcMain.handle('project:open', async () => {
  const r = await dialog.showOpenDialog(mainWindow!, {
    title: 'Projekt öffnen',
    filters: OPEN_FILTERS,
    properties: ['openFile'],
  })
  if (r.canceled || r.filePaths.length === 0) return { ok: false, canceled: true }
  try {
    const path = r.filePaths[0]
    return { ok: true, path, name: basename(path), content: readFileSync(path, 'utf8') }
  } catch (e) {
    return { ok: false, error: String(e) }
  }
})

/** Menu entries are forwarded to the page, which decides (e.g. text undo inside a field). */
const send = (action: string) => () => mainWindow?.webContents.send('menu', action)
const setTheme = (mode: 'dark' | 'light' | 'system') => mainWindow?.webContents.send('theme:set', mode)

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'Treecut Studio',
    icon: join(__dirname, '../../resources', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor: '#0a0a14',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
    },
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.treecut.studio')
  app.on('browser-window-created', (_, w) => optimizer.watchWindowShortcuts(w))

  try {
    await startPythonBackend()
    console.log('[main] Python backend started successfully')
  } catch (e) {
    console.error('[main] Failed to start Python backend:', e)
    // Continue anyway — renderer will show "Backend not reachable"
  }

  createWindow()

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      // macOS: the first menu is always the app menu (named after the app)
      ...(process.platform === 'darwin' ? [{
        label: app.name,
        submenu: [
          { role: 'about' as const, label: 'Über Treecut Studio' },
          { type: 'separator' as const },
          { role: 'hide' as const, label: 'Treecut Studio ausblenden' },
          { role: 'hideOthers' as const, label: 'Andere ausblenden' },
          { role: 'unhide' as const, label: 'Alle einblenden' },
          { type: 'separator' as const },
          { role: 'quit' as const, label: 'Treecut Studio beenden' },
        ],
      }] : []),
      {
        label: 'Datei',
        submenu: [
          { label: 'Neues Projekt', accelerator: 'CmdOrCtrl+N', click: send('new') },
          { label: 'Projekt öffnen…', accelerator: 'CmdOrCtrl+O', click: send('open-project') },
          { label: 'Speichern', accelerator: 'CmdOrCtrl+S', click: send('save') },
          { label: 'Speichern unter…', accelerator: 'CmdOrCtrl+Shift+S', click: send('save-as') },
          { type: 'separator' },
          { label: 'Bild/SVG einfügen…', accelerator: 'CmdOrCtrl+I', click: send('import') },
          { type: 'separator' },
          { role: 'quit', label: 'Beenden' },
        ],
      },
      {
        label: 'Bearbeiten',
        submenu: [
          { label: 'Rückgängig', accelerator: 'CmdOrCtrl+Z', click: send('undo') },
          { label: 'Wiederholen', accelerator: 'CmdOrCtrl+Y', click: send('redo') },
          { label: 'Wiederholen', accelerator: 'CmdOrCtrl+Shift+Z', click: send('redo'), visible: false },
          { type: 'separator' },
          { role: 'cut', label: 'Ausschneiden' },
          { role: 'copy', label: 'Kopieren' },
          { role: 'paste', label: 'Einfügen' },
          { label: 'Alles auswählen', accelerator: 'CmdOrCtrl+A', click: send('select-all') },
          { label: 'Duplizieren', accelerator: 'CmdOrCtrl+D', click: send('duplicate') },
        ],
      },
      {
        // Own German View menu instead of Electron's default (zoom, full screen, developer tools).
        // The default Window menu (minimise, close) is dropped: the title bar does that.
        label: 'Ansicht',
        submenu: [
          {
            label: 'Farbschema',
            submenu: [
              { id: 'theme-dark', label: 'Dunkel', type: 'radio', checked: true, click: () => setTheme('dark') },
              { id: 'theme-light', label: 'Hell', type: 'radio', click: () => setTheme('light') },
              { id: 'theme-system', label: 'Wie System', type: 'radio', click: () => setTheme('system') },
            ],
          },
          { type: 'separator' },
          { role: 'zoomIn', label: 'Vergrößern' },
          { role: 'zoomOut', label: 'Verkleinern' },
          { role: 'resetZoom', label: 'Originalgröße' },
          { type: 'separator' },
          { role: 'togglefullscreen', label: 'Vollbild' },
          ...(is.dev ? [{ type: 'separator' as const }, { role: 'toggleDevTools' as const, label: 'Entwicklerwerkzeuge' }] : []),
        ],
      },
      {
        label: 'Extras',
        submenu: [
          {
            id: 'service',
            label: 'Service-Bereich',
            type: 'checkbox',
            accelerator: 'CmdOrCtrl+Shift+T',
            click: item => mainWindow?.webContents.send('service:set', item.checked),
          },
        ],
      },
      {
        label: 'Hilfe',
        submenu: [
          { label: 'Handbuch', accelerator: 'F1', click: () => openHandbook() },
          { type: 'separator' },
          { label: 'Über Treecut Studio', click: send('about') },
          { label: 'Über Treecut Firmware', click: send('about-firmware') },
        ],
      },
    ])
  )

  // the renderer owns the colour scheme; mirror it in the menu radio and in the native parts
  // (window background, scroll bars, dialogs)
  ipcMain.on('theme:state', (_e, mode: string, effective: string) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById(`theme-${mode}`)
    if (item) item.checked = true
    nativeTheme.themeSource = mode === 'light' || mode === 'dark' ? mode : 'system'
    mainWindow?.setBackgroundColor(effective === 'light' ? '#fafafa' : '#0a0a14')
  })

  // the renderer remembers whether the service area is on; mirror it in the menu
  ipcMain.on('service:state', (_e, on: boolean) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById('service')
    if (item) item.checked = !!on
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  stopPythonBackend()
  // Also on macOS: one window, and the backend is gone once it closes.
  app.quit()
})
