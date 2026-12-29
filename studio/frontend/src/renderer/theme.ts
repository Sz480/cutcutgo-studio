/**
 * Colour scheme: dark, light or follow the system.
 *
 * The page colours are Tailwind's `neutral` / `gray` scales, defined as CSS variables in
 * `assets/main.css`. Dark is the original scale; with the class `light` on <html> the scale
 * is mirrored (950 <-> 50, 900 <-> 100, ...), so every existing `bg-neutral-900`, `text-neutral-400`
 * ... turns into its light counterpart without touching the components.
 */
export type ThemeMode = 'dark' | 'light' | 'system'
export type EffectiveTheme = 'dark' | 'light'

export const THEME_KEY = 'cutcutgo.theme.v1'
export const THEME_MODES: { value: ThemeMode; label: string; icon: string }[] = [
  { value: 'dark', label: 'Dunkel', icon: '☾' },
  { value: 'light', label: 'Hell', icon: '☀' },
  { value: 'system', label: 'Wie System', icon: '◐' },
]

export function isThemeMode(v: unknown): v is ThemeMode {
  return v === 'dark' || v === 'light' || v === 'system'
}

export function loadThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem(THEME_KEY)
    if (isThemeMode(v)) return v
  } catch { /* storage unavailable */ }
  return 'dark'
}

export function saveThemeMode(mode: ThemeMode): void {
  try { localStorage.setItem(THEME_KEY, mode) } catch { /* storage unavailable */ }
}

export function systemPrefersLight(): boolean {
  try { return window.matchMedia('(prefers-color-scheme: light)').matches } catch { return false }
}

export function resolveTheme(mode: ThemeMode, systemLight: boolean): EffectiveTheme {
  if (mode === 'system') return systemLight ? 'light' : 'dark'
  return mode
}

/** The next mode when the button in the top bar is pressed: dark -> light -> system -> dark. */
export function nextThemeMode(mode: ThemeMode): ThemeMode {
  return mode === 'dark' ? 'light' : mode === 'light' ? 'system' : 'dark'
}

export function applyTheme(mode: ThemeMode): EffectiveTheme {
  const eff = resolveTheme(mode, systemPrefersLight())
  document.documentElement.classList.toggle('light', eff === 'light')
  document.documentElement.style.colorScheme = eff
  return eff
}
