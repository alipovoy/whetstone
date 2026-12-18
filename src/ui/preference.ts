// A display preference of this browser, not practice data, so it lives in localStorage. Without
// storage a choice holds until reload. `read` gives the value stored, or undefined for none.
export function preference<T>(
  key: string,
  read: (stored: string) => T | undefined,
  write: (value: T) => string,
) {
  let kept: T | undefined
  return {
    load(): T | undefined {
      try {
        const stored = localStorage.getItem(key)
        return stored === null ? undefined : read(stored)
      } catch {
        return kept
      }
    },
    save(value: T): void {
      kept = value
      try {
        localStorage.setItem(key, write(value))
      } catch {
        // Not saved; kept until reload.
      }
    },
  }
}
