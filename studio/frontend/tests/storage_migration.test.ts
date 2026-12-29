import { describe, expect, it } from 'vitest'
import { migrateStorage } from '../src/renderer/storageMigration'

function memoryStorage(init: Record<string, string>): Storage {
  const m = new Map(Object.entries(init))
  return {
    get length() { return m.size },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v) },
    removeItem: (k: string) => { m.delete(k) },
    clear: () => m.clear(),
  }
}

describe('storage migration cutcutgo.* -> treecut.*', () => {
  it('copies old keys once and never overwrites new ones', () => {
    const s = memoryStorage({
      'cutcutgo.settings.v1': '{"tool":"pen"}',
      'cutcutgo.theme.v1': 'light',
      'treecut.theme.v1': 'dark',
      'other.key': 'x',
    })
    expect(migrateStorage(s)).toBe(1)
    expect(s.getItem('treecut.settings.v1')).toBe('{"tool":"pen"}')
    expect(s.getItem('treecut.theme.v1')).toBe('dark')
    expect(s.getItem('cutcutgo.settings.v1')).toBe('{"tool":"pen"}')   // old key kept
    expect(migrateStorage(s)).toBe(0)                                   // idempotent
  })
})
