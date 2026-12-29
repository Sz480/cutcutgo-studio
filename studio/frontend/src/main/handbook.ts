// Help > Handbuch: the Treecut handbook (docs/manual, plain HTML) in its own window. Links to the
// web open in the default browser, never inside the handbook window.
import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'

// Packaged app: resources/manual (copied by electron-builder). Development: the compiled output
// is studio/frontend/out/main -> 4 levels up to the repository root.
const HANDBOOK_DIR = app.isPackaged
  ? join(process.resourcesPath, 'manual')
  : join(__dirname, '..', '..', '..', '..', 'docs', 'manual')
const ICON = join(__dirname, '../../resources', process.platform === 'win32' ? 'icon.ico' : 'icon.png')

let win: BrowserWindow | null = null

/** "firmware.html#update-und-zurück" -> file and anchor; anything else -> the start page. */
export function handbookTarget(page?: string): { file: string; hash?: string } {
  const m = /^([a-z-]+\.html)(?:#([\p{L}\p{N}_-]+))?$/u.exec(page ?? '')
  const name = m && existsSync(join(HANDBOOK_DIR, m[1])) ? m[1] : 'index.html'
  return { file: join(HANDBOOK_DIR, name), hash: m?.[2] }
}

export function openHandbook(page?: string): void {
  const { file, hash } = handbookTarget(page)
  if (win && !win.isDestroyed()) {
    win.loadFile(file, hash ? { hash } : undefined)
    if (win.isMinimized()) win.restore()
    win.focus()
    return
  }
  win = new BrowserWindow({
    width: 1180,
    height: 860,
    minWidth: 480,
    minHeight: 400,
    title: 'Treecut Handbuch',
    icon: ICON,
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  win.setMenuBarVisibility(false)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (/^https?:/i.test(url)) {
      e.preventDefault()
      shell.openExternal(url)
    }
  })
  win.on('closed', () => { win = null })
  win.loadFile(file, hash ? { hash } : undefined)
}

export function registerHandbookIpc(): void {
  ipcMain.on('help:open', (_e, page?: string) => openHandbook(typeof page === 'string' ? page : undefined))
}
