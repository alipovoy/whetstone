import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// Code views render at once, as tests look for them right away; the browser tests load them lazily.
vi.mock('@/ui/lazyCode', async () => ({
  CodeEditor: (await import('@/ui/CodeEditor')).CodeEditor,
  CodeBlock: (await import('@/ui/CodeBlock')).CodeBlock,
}))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  // Preferences of one test must not reach the next.
  if (typeof localStorage !== 'undefined') localStorage.clear()
})

if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = (media: string) =>
    ({
      media,
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList
}
