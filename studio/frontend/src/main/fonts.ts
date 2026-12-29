// Outline fonts for text objects: the fonts shipped with the app (resources/fonts, free licences,
// in git; resources/fonts-local, personal-use fonts, NOT in git) and the installed ones (Windows:
// the font list in the registry). The renderer gets the list and may then read exactly these
// files, nothing else.
import { app, ipcMain } from 'electron'
import { execFile } from 'child_process'
import { readdirSync, readFileSync } from 'fs'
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

/** Fonts that come with the app: every .ttf/.otf below resources/fonts and resources/fonts-local.
 *  Variable fonts ("VariableFont") are skipped: the parser draws only their default weight. */
function bundledFonts(): InstalledFont[] {
  const fonts: InstalledFont[] = []
  const walk = (dir: string): void => {
    let entries: import('fs').Dirent[]
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const p = join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (FONT_EXT.has(extname(e.name).toLowerCase()) && !/VariableFont/i.test(e.name)) {
        fonts.push({ label: labelFromFile(e.name), path: p })
      }
    }
  }
  for (const sub of ['fonts', 'fonts-local']) walk(join(app.getAppPath(), 'resources', sub))
  return fonts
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

async function findFonts(): Promise<InstalledFont[]> {
  const bundled = bundledFonts()
  if (process.platform !== 'win32') return bundled
  const winFonts = join(process.env.WINDIR || 'C:\\Windows', 'Fonts')
  const userFonts = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Fonts')
  const key = 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'
  let fonts = [
    ...bundled,   // first: a bundled font wins over an installed one of the same name
    ...parseReg(await regQuery(`HKLM\\${key}`), winFonts),
    ...parseReg(await regQuery(`HKCU\\${key}`), userFonts),
  ]
  if (fonts.length === bundled.length) {
    // no registry access: fall back to the file names in the fonts folder
    try {
      fonts = readdirSync(winFonts)
        .filter(f => FONT_EXT.has(extname(f).toLowerCase()))
        .map(f => ({ label: f.replace(/\.[^.]+$/, ''), path: join(winFonts, f) }))
    } catch { /* ignore */ }
  }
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
