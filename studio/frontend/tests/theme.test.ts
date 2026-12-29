import { describe, expect, it } from 'vitest'
import { isThemeMode, nextThemeMode, resolveTheme } from '../src/renderer/theme'

describe('theme', () => {
  it('resolves system to what the system prefers', () => {
    expect(resolveTheme('system', true)).toBe('light')
    expect(resolveTheme('system', false)).toBe('dark')
    expect(resolveTheme('dark', true)).toBe('dark')
    expect(resolveTheme('light', false)).toBe('light')
  })

  it('cycles dark -> light -> system -> dark', () => {
    expect(nextThemeMode('dark')).toBe('light')
    expect(nextThemeMode('light')).toBe('system')
    expect(nextThemeMode('system')).toBe('dark')
  })

  it('accepts only the three modes', () => {
    expect(isThemeMode('light')).toBe(true)
    expect(isThemeMode('blue')).toBe(false)
    expect(isThemeMode(null)).toBe(false)
  })
})
