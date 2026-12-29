/**
 * Rebranding CutCutGo Studio -> Treecut Studio (2026-12-29): the app's settings in localStorage
 * moved from `cutcutgo.*` to `treecut.*` keys. Copy each old value once, if the new key is still
 * empty, so nobody loses settings, mat, unit, theme or panel states. The old keys are left as they
 * are (an older app version can still read them).
 */
export const OLD_PREFIX = 'cutcutgo.'
export const NEW_PREFIX = 'treecut.'

export function migrateStorage(storage: Storage | undefined = globalThis.localStorage): number {
  if (!storage) return 0
  let moved = 0
  try {
    const keys: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (k && k.startsWith(OLD_PREFIX)) keys.push(k)
    }
    for (const k of keys) {
      const target = NEW_PREFIX + k.slice(OLD_PREFIX.length)
      const v = storage.getItem(k)
      if (v !== null && storage.getItem(target) === null) {
        storage.setItem(target, v)
        moved++
      }
    }
  } catch { /* storage unavailable */ }
  return moved
}
