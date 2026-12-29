// Outline fonts for text objects: the fonts shipped with the app (resources/fonts, the same on
// every system) and the installed ones (Windows: the font list in the registry; macOS and Linux:
// the usual font folders). The renderer gets the list and may then read exactly these files,
// nothing else.
import { app, ipcMain } from 'electron'
import { execFile } from 'child_process'
import { readdirSync, readFileSync } from 'fs'
import { homedir } from 'os'
import { extname, isAbsolute, join } from 'path'

export interface InstalledFont {
  label: string
  path: string
}

const FONT_EXT = new Set(['.ttf', '.otf'])   // .ttc collections are not supported by the parser

/** "Montserrat-SemiBoldItalic.ttf" -> "Montserrat Semi Bold Italic", "afrah-regular.otf" -> "Afrah Regular" */
function labelFromFile(file: string): string {
  return file.replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b([a-z])/g, c => c.toUpperCase())
    .trim()
}

/** Every .ttf/.otf below the given folders (recursive; missing folders are skipped).
 *  Variable fonts ("VariableFont") are skipped: the parser draws only their default weight. */
function fontsIn(dirs: string[]): InstalledFont[] {
  const fonts: InstalledFont[] = []
  const walk = (dir: string, depth: number): void => {
    let entries: import('fs').Dirent[]
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const p = join(dir, e.name)
      if (e.isDirectory()) { if (depth < 4) walk(p, depth + 1) }
      else if (FONT_EXT.has(extname(e.name).toLowerCase()) && !/VariableFont/i.test(e.name)) {
        fonts.push({ label: labelFromFile(e.name), path: p })
      }
    }
  }
  for (const d of dirs) walk(d, 0)
  return fonts
}

/** Fonts that come with the app: everything below resources/fonts. */
function bundledFonts(): InstalledFont[] {
  return fontsIn([join(app.getAppPath(), 'resources', 'fonts')])
}

/** Installed fonts on macOS and Linux, from the usual font folders. */
function folderFonts(): InstalledFont[] {
  const home = homedir()
  const dirs = process.platform === 'darwin'
    ? ['/System/Library/Fonts', '/Library/Fonts', join(home, 'Library', 'Fonts')]
    : ['/usr/share/fonts', '/usr/local/share/fonts', join(home, '.local', 'share', 'fonts'), join(home, '.fonts')]
  return fontsIn(dirs)
}

function regQuery(key: string): Promise<string> {
  return new Promise(resolve => {
    execFile('reg', ['query', key], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, out) => resolve(err ? '' : out))
  })
}

function parseReg(out: string, baseDir: string): InstalledFont[] {
  const fonts: InstalledFont[] = []
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^\s{2,}(.+?)\s{2,}REG_(?:EXPAND_)?SZ\s{2,}(.+?)\s*$/)
    if (!m) continue
    const file = m[2]
    if (!FONT_EXT.has(extname(file).toLowerCase())) continue
    const label = m[1].replace(/\s*\((TrueType|OpenType)\)\s*$/i, '').trim()
    fonts.push({ label, path: isAbsolute(file) ? file : join(baseDir, file) })
  }
  return fonts
}

async function windowsFonts(): Promise<InstalledFont[]> {
  const winFonts = join(process.env.WINDIR || 'C:\\Windows', 'Fonts')
  const userFonts = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Fonts')
  const key = 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'
  const fonts = [
    ...parseReg(await regQuery(`HKLM\\${key}`), winFonts),
    ...parseReg(await regQuery(`HKCU\\${key}`), userFonts),
  ]
  if (fonts.length > 0) return fonts
  // no registry access: fall back to the file names in the fonts folder
  try {
    return readdirSync(winFonts)
      .filter(f => FONT_EXT.has(extname(f).toLowerCase()))
      .map(f => ({ label: f.replace(/\.[^.]+$/, ''), path: join(winFonts, f) }))
  } catch { return [] }
}

async function findFonts(): Promise<InstalledFont[]> {
  const fonts = [
    ...bundledFonts(),   // first: a bundled font wins over an installed one of the same name
    ...(process.platform === 'win32' ? await windowsFonts() : folderFonts()),
  ]
  const seen = new Set<string>()
  return fonts
    .filter(f => { const k = f.label.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true })
    .sort((a, b) => a.label.localeCompare(b.label, 'de'))
}

let cached: Promise<InstalledFont[]> | null = null

export function registerFontIpc(): void {
  ipcMain.handle('fonts:list', () => {
    if (!cached) cached = findFonts()
    return cached
  })
  ipcMain.handle('fonts:read', async (_e, path: string) => {
    const list = await (cached ??= findFonts())
    if (!list.some(f => f.path === path)) return null
    try { return new Uint8Array(readFileSync(path)) } catch { return null }
  })
}
