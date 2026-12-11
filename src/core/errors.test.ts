import { describe, expect, it } from 'vitest'
import { errorText } from './errors'

describe('errorText', () => {
  it("tells an error's message, also of a host's rejection, which is not an Error", () => {
    expect(errorText(new Error('Disk full'))).toBe('Disk full')
    expect(errorText({ code: 'quota_exceeded', message: 'The database is full.' })).toBe(
      'The database is full.',
    )
    expect(errorText('offline')).toBe('offline')
  })
})
