import { describe, it, expect } from 'vitest'
import { loadSettings, saveSettings } from '../src/renderer/settingsStorage'
import { DEFAULT_SETTINGS } from '../src/renderer/types'

function memStore() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v) },
  }
}

describe('settings storage', () => {
  it('returns defaults when nothing is saved', () => {
    expect(loadSettings(memStore())).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS.speed_mode).toBe('normal')
  })

  it('round-trips saved settings', () => {
    const st = memStore()
    saveSettings({ ...DEFAULT_SETTINGS, speed_mode: 'slow', tool: 'pen', multipass: 2 }, st)
    const s = loadSettings(st)
    expect(s.speed_mode).toBe('slow')
    expect(s.tool).toBe('pen')
    expect(s.multipass).toBe(2)
  })

  it('fills fields missing in old saved data and drops bad values', () => {
    const st = memStore()
    st.setItem('cutcutgo.settings.v1', JSON.stringify({ tool: 'pen', speed_mode: 'turbo', multipass: 'x', foo: 1 }))
    const s = loadSettings(st)
    expect(s.tool).toBe('pen')
    expect(s.speed_mode).toBe('normal')
    expect(s.multipass).toBe(DEFAULT_SETTINGS.multipass)
    expect('foo' in s).toBe(false)
  })

  it('survives corrupt JSON', () => {
    const st = memStore()
    st.setItem('cutcutgo.settings.v1', '{nope')
    expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS)
  })
})

describe('unit preference', () => {
  it('defaults to inch and remembers cm', async () => {
    const { loadUnit, saveUnit } = await import('../src/renderer/settingsStorage')
    const m = new Map<string, string>()
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
    expect(loadUnit(st)).toBe('in')
    saveUnit('cm', st)
    expect(loadUnit(st)).toBe('cm')
  })
})
