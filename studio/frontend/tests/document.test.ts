import { describe, it, expect } from 'vitest'
import { docReducer, emptyDoc, jobPaths, makeObject, place, unionBox, type DocState } from '../src/renderer/doc/document'

const square = (name = 'q') => makeObject(name, [[[10, 20], [20, 20], [20, 30], [10, 30], [10, 20]]])

function withTwo(): DocState {
  const a = square('a'), b = square('b')
  return docReducer(emptyDoc, { type: 'add', objects: [a, b] })
}

describe('document', () => {
  it('normalises new objects to their bounds', () => {
    const o = square()
    expect(o.paths[0][0]).toEqual([0, 0])
    expect(place(o).box).toEqual({ x: 0, y: 0, w: 10, h: 10 })
  })

  it('places with scale, rotation and position', () => {
    const o = { ...makeObject('r', [[[0, 0], [20, 0], [20, 10]]]), x: 5, y: 7, scale: 2, rotation: 90 }
    const p = place(o)
    expect(p.box.x).toBe(5)
    expect(p.box.y).toBe(7)
    expect(p.box.w).toBeCloseTo(20)   // 10 high * 2, turned by 90 degrees
    expect(p.box.h).toBeCloseTo(40)
  })

  it('job paths skip hidden objects', () => {
    let st = withTwo()
    st = docReducer(st, { type: 'update', patches: { [st.objects[0].id]: { visible: false } } })
    expect(jobPaths(st.objects)).toHaveLength(1)
  })

  it('add selects the new objects; remove drops them from the selection', () => {
    let st = withTwo()
    expect(st.selected).toEqual(st.objects.map(o => o.id))
    st = docReducer(st, { type: 'remove', ids: [st.objects[0].id] })
    expect(st.objects).toHaveLength(1)
    expect(st.selected).toEqual([st.objects[0].id])
  })

  it('undo and redo', () => {
    let st = withTwo()
    const id = st.objects[0].id
    st = docReducer(st, { type: 'update', patches: { [id]: { x: 50 } } })
    expect(st.objects[0].x).toBe(50)
    st = docReducer(st, { type: 'undo' })
    expect(st.objects[0].x).toBe(0)
    st = docReducer(st, { type: 'redo' })
    expect(st.objects[0].x).toBe(50)
    st = docReducer(st, { type: 'undo' })
    st = docReducer(st, { type: 'undo' })
    expect(st.objects).toHaveLength(0)
    expect(st.selected).toEqual([])
  })

  it('a drag is one undo step', () => {
    let st = withTwo()
    const id = st.objects[0].id
    const before = st.past.length
    st = docReducer(st, { type: 'checkpoint' })
    for (let x = 1; x <= 5; x++) st = docReducer(st, { type: 'update', patches: { [id]: { x } }, record: false })
    expect(st.past.length).toBe(before + 1)
    st = docReducer(st, { type: 'undo' })
    expect(st.objects[0].x).toBe(0)
  })

  it('a new change clears redo', () => {
    let st = withTwo()
    const id = st.objects[0].id
    st = docReducer(st, { type: 'update', patches: { [id]: { x: 1 } } })
    st = docReducer(st, { type: 'undo' })
    st = docReducer(st, { type: 'update', patches: { [id]: { y: 3 } } })
    expect(st.future).toHaveLength(0)
  })

  it('no-op update adds no history', () => {
    const st = withTwo()
    const same = docReducer(st, { type: 'update', patches: { [st.objects[0].id]: { x: 0 } } })
    expect(same).toBe(st)
  })

  it('duplicate offsets and selects the copies', () => {
    let st = withTwo()
    const a = st.objects[0]
    st = docReducer(st, { type: 'duplicate', ids: [a.id], offsetMm: 5 })
    const c = st.objects[2]
    expect(c.id).not.toBe(a.id)
    expect([c.x, c.y]).toEqual([5, 5])
    expect(st.selected).toEqual([c.id])
  })

  it('clamps scale and wraps rotation', () => {
    let st = withTwo()
    const id = st.objects[0].id
    st = docReducer(st, { type: 'update', patches: { [id]: { scale: 1000, rotation: -90 } } })
    expect(st.objects[0].scale).toBe(20)
    expect(st.objects[0].rotation).toBe(270)
  })

  it('reorder moves an object in the drawing order', () => {
    let st = withTwo()
    const [a, b] = st.objects
    st = docReducer(st, { type: 'reorder', id: a.id, delta: 1 })
    expect(st.objects.map(o => o.id)).toEqual([b.id, a.id])
  })

  it('union box', () => {
    expect(unionBox([{ x: 0, y: 0, w: 1, h: 1 }, { x: 5, y: -2, w: 1, h: 1 }])).toEqual({ x: 0, y: -2, w: 6, h: 3 })
    expect(unionBox([])).toBeNull()
  })
})
