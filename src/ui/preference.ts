import { useState } from 'react'

interface Preference<T, Loaded = T> {
  load(): Loaded
  save(value: T): void
}

// A preference of this browser, not practice data, so it lives in localStorage. A choice that
// fails to save holds until reload, over what is stored. `read` gives the value stored, or
// undefined for none; `fallback`, when given, stands in for none.
export function preference<T>(
  key: string,
  read: (stored: string) => T | undefined,
  write: (value: T) => string,
  fallback: T,
): Preference<T>
export function preference<T>(
  key: string,
  read: (stored: string) => T | undefined,
  write: (value: T) => string,
): Preference<T, T | undefined>
export function preference<T>(
  key: string,
  read: (stored: string) => T | undefined,
  write: (value: T) => string,
  fallback?: T,
): Preference<T, T | undefined> {
  let kept: T | undefined
  const stored = (): T | undefined => {
    try {
      const text = localStorage.getItem(key)
      return text === null ? undefined : read(text)
    } catch {
      return undefined
    }
  }
  return {
    load: () => kept ?? stored() ?? fallback,
    save(value: T): void {
      try {
        localStorage.setItem(key, write(value))
        kept = undefined
      } catch {
        kept = value
      }
    },
  }
}

// The preference as state; a change is saved and shown.
export function usePreference<T>(pref: Preference<T>) {
  const [value, setValue] = useState(pref.load)
  const set = (next: T) => {
    pref.save(next)
    setValue(next)
  }
  return [value, set] as const
}
