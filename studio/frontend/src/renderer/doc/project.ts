// Project files (*.ccgproj): the objects on the mat plus the job settings, as JSON.
import type { CutSettings, PathList } from '../types'
import { newId, type DocObject } from './document'

export const PROJECT_FORMAT = 'cutcutgo-studio-project'
export const PROJECT_VERSION = 1
export const PROJECT_EXT = 'ccgproj'

interface ProjectFile {
  format: string
  version: number
  settings: Partial<CutSettings>
  objects: {
    name: string
    paths: PathList
    x: number
    y: number
    scale: number
    rotation: number
    visible: boolean
  }[]
}

const r3 = (v: number) => Math.round(v * 1000) / 1000   // 1 µm is plenty, keeps files small

export function serializeProject(objects: DocObject[], settings: CutSettings): string {
  const file: ProjectFile = {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    settings,
    objects: objects.map(o => ({
      name: o.name,
      paths: o.paths.map(p => p.map(([x, y]) => [r3(x), r3(y)] as [number, number])),
      x: r3(o.x), y: r3(o.y), scale: o.scale, rotation: o.rotation, visible: o.visible,
    })),
  }
  return JSON.stringify(file)
}

export class ProjectError extends Error {}

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

/** Reads a project file; throws ProjectError with a German message on bad input. */
export function parseProject(text: string): { objects: DocObject[]; settings: Partial<CutSettings> } {
  let data: any
  try {
    data = JSON.parse(text)
  } catch {
    throw new ProjectError('Die Datei ist kein gültiges Projekt (kein JSON).')
  }
  if (!data || data.format !== PROJECT_FORMAT) throw new ProjectError('Die Datei ist kein CutCutGo-Studio-Projekt.')
  if (typeof data.version !== 'number' || data.version > PROJECT_VERSION) {
    throw new ProjectError('Das Projekt stammt aus einer neueren App-Version.')
  }
  if (!Array.isArray(data.objects)) throw new ProjectError('Das Projekt enthält keine Objekte.')
  const objects: DocObject[] = data.objects.map((o: any, i: number) => {
    const paths: PathList = Array.isArray(o?.paths)
      ? o.paths
        .filter((p: any) => Array.isArray(p))
        .map((p: any[]) => p.filter(pt => Array.isArray(pt) && pt.length >= 2 && pt.every(Number.isFinite))
          .map(pt => [pt[0], pt[1]] as [number, number]))
        .filter((p: PathList[number]) => p.length >= 2)
      : []
    return {
      id: newId(),
      name: typeof o?.name === 'string' && o.name ? o.name : `Objekt ${i + 1}`,
      paths,
      x: num(o?.x, 0),
      y: num(o?.y, 0),
      scale: num(o?.scale, 1) > 0 ? num(o?.scale, 1) : 1,
      rotation: num(o?.rotation, 0),
      visible: o?.visible !== false,
    }
  })
  const settings = data.settings && typeof data.settings === 'object' ? data.settings : {}
  return { objects, settings }
}
