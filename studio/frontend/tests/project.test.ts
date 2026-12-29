import { describe, it, expect } from 'vitest'
import { makeObject } from '../src/renderer/doc/document'
import { parseProject, serializeProject, ProjectError } from '../src/renderer/doc/project'
import { DEFAULT_SETTINGS } from '../src/renderer/types'

describe('project files', () => {
  it('round-trips objects and settings', () => {
    const a = { ...makeObject('Gecko', [[[0, 0], [10.123456, 5]]]), x: 12.5, y: 3, scale: 1.5, rotation: 90, visible: false }
    const text = serializeProject([a], { ...DEFAULT_SETTINGS, tool: 'pen', speed_mode: 'slow' })
    const { objects, settings } = parseProject(text)
    expect(objects).toHaveLength(1)
    const o = objects[0]
    expect(o.id).not.toBe(a.id)
    expect(o.name).toBe('Gecko')
    expect(o.paths[0][1]).toEqual([10.123, 5])
    expect([o.x, o.y, o.scale, o.rotation, o.visible]).toEqual([12.5, 3, 1.5, 90, false])
    expect(settings.tool).toBe('pen')
    expect(settings.speed_mode).toBe('slow')
  })

  it('rejects other files with a clear message', () => {
    expect(() => parseProject('nope')).toThrow(ProjectError)
    expect(() => parseProject('{"format":"x"}')).toThrow(/kein Treecut/)
    expect(() => parseProject('{"format":"treecut-studio-project","version":99,"objects":[]}')).toThrow(/neueren/)
  })

  it('writes the Treecut format and still reads CutCutGo Studio projects', () => {
    expect(JSON.parse(serializeProject([], DEFAULT_SETTINGS)).format).toBe('treecut-studio-project')
    const old = parseProject('{"format":"cutcutgo-studio-project","version":1,"settings":{"tool":"pen"},"objects":[]}')
    expect(old.settings.tool).toBe('pen')
  })

  it('repairs bad object fields', () => {
    const { objects } = parseProject(JSON.stringify({
      format: 'cutcutgo-studio-project', version: 1,
      objects: [{ paths: [[[0, 0], [1, 'x'], [2, 2]], 'bad', [[1, 1]]], scale: -3 }],
    }))
    expect(objects[0].name).toBe('Objekt 1')
    expect(objects[0].paths).toEqual([[[0, 0], [2, 2]]])
    expect(objects[0].scale).toBe(1)
    expect(objects[0].visible).toBe(true)
  })
})
