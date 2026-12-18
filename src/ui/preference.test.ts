import { describe, expect, it, vi } from 'vitest'
import { preference } from './preference'

describe('preference', () => {
  it('keeps a choice until reload when storage is unavailable', () => {
    const blocked = () => {
      throw new DOMException('Blocked', 'SecurityError')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    const shown = preference(
      'whetstone.test',
      (s) => s === 'on',
      (on) => (on ? 'on' : 'off'),
    )
    expect(shown.load()).toBeUndefined()
    shown.save(true)
    expect(shown.load()).toBe(true)
  })
})
