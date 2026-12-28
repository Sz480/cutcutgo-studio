// The design document: several objects on the mat, a selection and undo/redo.
// Pure functions only; App.tsx holds the state with useReducer.
import type { Path, PathList, Point } from '../types'
import { bbox, type Box } from '../view/viewport'
import type { ShapeSpec } from '../design/shapes'
import type { TextSpec } from '../design/text'

/** What an editable object was made from; its paths are made again when this changes. */
export type ObjectSource =
  | { type: 'shape'; shape: ShapeSpec }
  | { type: 'text'; text: TextSpec }

export interface DocObject {
  id: string
  name: string
  /** Source paths in mm, top-left of their bounds at (0, 0). */
  paths: PathList
  /** Top-left corner of the placed (scaled, rotated) object on the mat, mm. */
  x: number
  y: number
  scale: number
  /** Degrees, clockwise (SVG y axis points down). */
  rotation: number
  visible: boolean
  /** Shapes and text keep their parameters; imported files have none. */
  source?: ObjectSource
}

export interface DocState {
  objects: DocObject[]
  selected: string[]
  past: DocObject[][]
  future: DocObject[][]
}

export const HISTORY_LIMIT = 100
export const MIN_SCALE = 0.05
export const MAX_SCALE = 20

export const emptyDoc: DocState = { objects: [], selected: [], past: [], future: [] }

export type ObjectPatch = Partial<Pick<DocObject, 'name' | 'x' | 'y' | 'scale' | 'rotation' | 'visible' | 'paths' | 'source'>>

export type DocAction =
  | { type: 'add'; objects: DocObject[] }
  /** Changes objects. record=false: live change while dragging (see 'checkpoint'). */
  | { type: 'update'; patches: Record<string, ObjectPatch>; record?: boolean }
  | { type: 'remove'; ids: string[] }
  | { type: 'duplicate'; ids: string[]; offsetMm: number }
  | { type: 'reorder'; id: string; delta: number }
  | { type: 'select'; ids: string[] }
  /** Stores the current state as one undo step before a drag starts. */
  | { type: 'checkpoint' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'load'; objects: DocObject[] }

let counter = 0
export function newId(): string {
  counter += 1
  return `o${Date.now().toString(36)}${counter.toString(36)}`
}

/** Moves paths so their bounds start at (0, 0). */
export function normalizePaths(paths: PathList): PathList {
  const b = bbox(paths)
  const dx = b ? b.x : 0
  const dy = b ? b.y : 0
  return paths.map(p => p.map(([px, py]) => [px - dx, py - dy] as Point))
}

/** A new object from paths in mm; the paths are moved so their bounds start at (0, 0). */
export function makeObject(name: string, paths: PathList, x = 0, y = 0, source?: ObjectSource): DocObject {
  return {
    id: newId(),
    name,
    paths: normalizePaths(paths),
    x, y, scale: 1, rotation: 0, visible: true,
    ...(source ? { source } : {}),
  }
}

const shapeCache = new WeakMap<PathList, Map<string, PathList>>()

/**
 * The object's shape without its position: scaled, rotated, bounds starting at (0, 0).
 * Cached per source paths, scale and rotation, so moving an object costs nothing.
 */
export function localShape(o: DocObject): PathList {
  let m = shapeCache.get(o.paths)
  if (!m) { m = new Map(); shapeCache.set(o.paths, m) }
  const key = `${o.scale}|${o.rotation}`
  let r = m.get(key)
  if (!r) {
    r = shapePaths(o)
    if (m.size > 20) m.clear()
    m.set(key, r)
  }
  return r
}

/** Scale, then rotate about the origin; returns paths whose bounds start at (0, 0). */
function shapePaths(o: DocObject): PathList {
  const a = (o.rotation * Math.PI) / 180
  const c = Math.cos(a), s = Math.sin(a)
  const out = o.paths.map(p => p.map(([px, py]) => {
    const sx = px * o.scale, sy = py * o.scale
    return [sx * c - sy * s, sx * s + sy * c] as Point
  }))
  const b = bbox(out)
  if (!b) return out
  return out.map(p => p.map(([px, py]) => [px - b.x, py - b.y] as Point))
}

export interface Placed {
  obj: DocObject
  /** Paths on the mat in mm. */
  paths: PathList
  box: Box
}

const placedCache = new WeakMap<DocObject, Placed>()

/** The object's paths at its place on the mat (cached per object version). */
export function place(o: DocObject): Placed {
  const hit = placedCache.get(o)
  if (hit) return hit
  const local = localShape(o)
  const paths = local.map(p => p.map(([px, py]) => [px + o.x, py + o.y] as Point))
  const lb = bbox(local) ?? { x: 0, y: 0, w: 0, h: 0 }
  const r: Placed = { obj: o, paths, box: { x: o.x, y: o.y, w: lb.w, h: lb.h } }
  placedCache.set(o, r)
  return r
}

/** All visible paths on the mat, in drawing order: what goes to the machine. */
export function jobPaths(objects: DocObject[]): PathList {
  const out: Path[] = []
  for (const o of objects) if (o.visible) out.push(...place(o).paths)
  return out
}

export function unionBox(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null
  const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y))
  const x1 = Math.max(...boxes.map(b => b.x + b.w)), y1 = Math.max(...boxes.map(b => b.y + b.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

function record(st: DocState): Pick<DocState, 'past' | 'future'> {
  return { past: [...st.past, st.objects].slice(-HISTORY_LIMIT), future: [] }
}

function clampPatch(p: ObjectPatch): ObjectPatch {
  const q = { ...p }
  if (q.scale !== undefined) q.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, q.scale))
  if (q.rotation !== undefined) q.rotation = ((q.rotation % 360) + 360) % 360
  return q
}

export function docReducer(st: DocState, a: DocAction): DocState {
  switch (a.type) {
    case 'add':
      if (a.objects.length === 0) return st
      return { ...st, ...record(st), objects: [...st.objects, ...a.objects], selected: a.objects.map(o => o.id) }

    case 'update': {
      let changed = false
      const objects = st.objects.map(o => {
        const p = a.patches[o.id]
        if (!p) return o
        const q = clampPatch(p)
        if (Object.entries(q).every(([k, v]) => (o as any)[k] === v)) return o
        changed = true
        return { ...o, ...q }
      })
      if (!changed) return st
      return a.record === false ? { ...st, objects } : { ...st, ...record(st), objects }
    }

    case 'remove': {
      const ids = new Set(a.ids)
      if (!st.objects.some(o => ids.has(o.id))) return st
      return {
        ...st, ...record(st),
        objects: st.objects.filter(o => !ids.has(o.id)),
        selected: st.selected.filter(id => !ids.has(id)),
      }
    }

    case 'duplicate': {
      const ids = new Set(a.ids)
      const copies = st.objects.filter(o => ids.has(o.id)).map(o => ({
        ...o, id: newId(), name: `${o.name} (Kopie)`, x: o.x + a.offsetMm, y: o.y + a.offsetMm,
      }))
      if (copies.length === 0) return st
      return { ...st, ...record(st), objects: [...st.objects, ...copies], selected: copies.map(o => o.id) }
    }

    case 'reorder': {
      const i = st.objects.findIndex(o => o.id === a.id)
      const j = Math.max(0, Math.min(st.objects.length - 1, i + a.delta))
      if (i < 0 || i === j) return st
      const objects = [...st.objects]
      const [o] = objects.splice(i, 1)
      objects.splice(j, 0, o)
      return { ...st, ...record(st), objects }
    }

    case 'select': {
      const valid = a.ids.filter(id => st.objects.some(o => o.id === id))
      if (valid.length === st.selected.length && valid.every((id, i) => id === st.selected[i])) return st
      return { ...st, selected: valid }
    }

    case 'checkpoint':
      return { ...st, ...record(st) }

    case 'undo': {
      if (st.past.length === 0) return st
      const objects = st.past[st.past.length - 1]
      return {
        objects,
        past: st.past.slice(0, -1),
        future: [st.objects, ...st.future],
        selected: st.selected.filter(id => objects.some(o => o.id === id)),
      }
    }

    case 'redo': {
      if (st.future.length === 0) return st
      const objects = st.future[0]
      return {
        objects,
        past: [...st.past, st.objects],
        future: st.future.slice(1),
        selected: st.selected.filter(id => objects.some(o => o.id === id)),
      }
    }

    case 'load':
      return { objects: a.objects, selected: [], past: [], future: [] }
  }
}
