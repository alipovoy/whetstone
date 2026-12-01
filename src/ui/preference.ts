// A display preference of this browser, not practice data, so it lives in localStorage. Without
// storage a choice holds until reload. `read` gives the value stored, or undefined for none.
export function preference<T>(
  key: string,
  read: (stored: string) => T | undefined,
  write: (value: T) => string,
) {
  return {
    load(): T | undefined {
      try {
        const stored = localStorage.getItem(key)
        return stored === null ? undefined : read(stored)
      } catch {
        return undefined
      }
    },
    save(value: T): void {
      try {
        localStorage.setItem(key, write(value))
      } catch {
        // Not saved; the page keeps the value.
      }
    },
  }
}
