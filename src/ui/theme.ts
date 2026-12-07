import { useSyncExternalStore } from 'react'
import type { Appearance } from '@/core/backup'
import { preference } from './preference'

type ThemeChoice = 'system' | 'light' | 'dark'
export type Scheme =
  | 'slate'
  | 'mint'
  | 'sunset'
  | 'amber'
  | 'emerald'
  | 'rainbow'
  | 'matrix'
  | 'matrix-revolutions'
  | 'cyberpunk'

export const THEME_CHOICES: ThemeChoice[] = ['system', 'light', 'dark']
export const THEME_LABEL: Record<ThemeChoice, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
}
export const SCHEMES: Scheme[] = [
  'slate',
  'mint',
  'sunset',
  'amber',
  'emerald',
  'rainbow',
  'matrix',
  'matrix-revolutions',
  'cyberpunk',
]

// The Matrix schemes share the look and differ in palette.
export const isMatrix = (scheme: Scheme) => scheme.startsWith('matrix')

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

// One of `values`, the first until another is chosen.
function setting<T extends string>(key: string, values: T[]) {
  const stored = preference(key, (s) => values.find((v) => v === s), String)
  let value = values[0]
  return {
    get: () => value,
    load() {
      value = stored.load() ?? values[0]
    },
    set(next: T) {
      value = next
      stored.save(next)
      changed()
    },
  }
}

const theme = setting('whetstone.theme', THEME_CHOICES)
const scheme = setting('whetstone.scheme', SCHEMES)

const isDark = () => theme.get() === 'dark' || (theme.get() === 'system' && darkQuery().matches)

function changed() {
  const root = document.documentElement
  root.setAttribute('data-bs-theme', isDark() ? 'dark' : 'light')
  root.setAttribute('data-ws-scheme', scheme.get())
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const setThemeChoice = theme.set
export const setScheme = scheme.set

export const appearance = (): Appearance => ({ theme: theme.get(), scheme: scheme.get() })

// A value this version does not have is left as it is.
export function setAppearance(next: Appearance): void {
  const choice = THEME_CHOICES.find((c) => c === next.theme)
  if (choice) theme.set(choice)
  const named = SCHEMES.find((s) => s === next.scheme)
  if (named) scheme.set(named)
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, theme.get)
}

export function useScheme(): Scheme {
  return useSyncExternalStore(subscribe, scheme.get)
}

export function useDarkMode(): boolean {
  return useSyncExternalStore(subscribe, isDark)
}

export function applyTheme(): void {
  theme.load()
  scheme.load()
  changed()
  darkQuery().addEventListener('change', changed)
}
