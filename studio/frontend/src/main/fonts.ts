// Installed outline fonts for text objects (Windows: the font list in the registry).
// The renderer gets the list and may then read exactly these files, nothing else.
import { ipcMain } from 'electron'
import { execFile } from 'child_process'
import { readdirSync, readFileSync } from 'fs'
import { extname, isAbsolute, join } from 'path'

export interface InstalledFont {
  label: string
  path: string
}

const FONT_EXT = new Set(['.ttf', '.otf'])   // .ttc collections are not supported by the parser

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
  if (process.platform !== 'win32') return []
  const winFonts = join(process.env.WINDIR || 'C:\\Windows', 'Fonts')
  const userFonts = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Windows', 'Fonts')
  const key = 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts'
  let fonts = [
    ...parseReg(await regQuery(`HKLM\\${key}`), winFonts),
    ...parseReg(await regQuery(`HKCU\\${key}`), userFonts),
  ]
  if (fonts.length === 0) {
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
