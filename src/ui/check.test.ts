import { describe, expect, it, vi } from 'vitest'
import { makeProblem } from '@/test-fixtures'
import type { TestResult } from '@/runner/types'
import { checkProblem } from './check'

describe('checkProblem', () => {
  it('fails, not the problem, when Python cannot run the reference or the starter', async () => {
    const ran: TestResult = { ran: true, tests: [], stdout: '' }
    const notRun: TestResult = {
      ran: false,
      error: 'Python crashed and is starting again: out of memory',
    }
    for (const results of [[notRun], [ran, notRun]]) {
      const test = vi.fn<() => Promise<TestResult>>()
      for (const r of results) test.mockResolvedValueOnce(r)
      await expect(checkProblem({ test }, makeProblem())).rejects.toThrow(
        'Python could not run: Python crashed and is starting again: out of memory',
      )
    }
  })
})
