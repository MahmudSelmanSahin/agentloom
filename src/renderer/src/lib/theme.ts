import { themeSourceSchema, type ThemeSource } from '@shared/ipc'

const STORAGE_KEY = 'agentloom.theme'

export function readThemeSource(): ThemeSource {
  const parsed = themeSourceSchema.safeParse(localStorage.getItem(STORAGE_KEY))
  return parsed.success ? parsed.data : 'system'
}

export function resolveTheme(source: ThemeSource, systemPrefersDark: boolean): 'light' | 'dark' {
  if (source === 'system') return systemPrefersDark ? 'dark' : 'light'
  return source
}

const media = (): MediaQueryList => window.matchMedia('(prefers-color-scheme: dark)')

export function applyTheme(source: ThemeSource): void {
  const theme = resolveTheme(source, media().matches)
  document.documentElement.classList.toggle('dark', theme === 'dark')
}

export function setThemeSource(source: ThemeSource): void {
  localStorage.setItem(STORAGE_KEY, source)
  applyTheme(source)
  void window.agentloom?.setThemeSource(source)
}

/** Apply the saved theme and follow the OS while the source is "system". */
export function initTheme(): void {
  applyTheme(readThemeSource())
  media().addEventListener('change', () => applyTheme(readThemeSource()))
}
