import { DEFAULT_SETTINGS } from './types'
import type { CutSettings } from './types'
import type { Unit } from './view/units'

// Job settings survive an app restart. Stored per browser profile (Electron userData).
const KEY = 'cutcutgo.settings.v1'

/** Saved settings merged over the defaults; unknown or wrongly typed fields are dropped. */
export function loadSettings(storage: Pick<Storage, 'getItem'> | null = safeStorage()): CutSettings {
  try {
    const raw = storage?.getItem(KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const saved = JSON.parse(raw) as Record<string, unknown>
    const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS }
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof CutSettings)[]) {
      if (k in saved && typeof saved[k] === typeof DEFAULT_SETTINGS[k]) merged[k] = saved[k]
    }
    if (!['slow', 'normal', 'fast'].includes(merged.speed_mode as string)) {
      merged.speed_mode = DEFAULT_SETTINGS.speed_mode
    }
    return merged as unknown as CutSettings
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(s: CutSettings, storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify(s))
  } catch {
    // storage full or blocked: settings simply are not remembered
  }
}

const UNIT_KEY = 'cutcutgo.unit.v1'

/** Display unit; inch by default, like the mats. */
export function loadUnit(storage: Pick<Storage, 'getItem'> | null = safeStorage()): Unit {
  try {
    return storage?.getItem(UNIT_KEY) === 'cm' ? 'cm' : 'in'
  } catch {
    return 'in'
  }
}

export function saveUnit(u: Unit, storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  try {
    storage?.setItem(UNIT_KEY, u)
  } catch {
    // not remembered
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
