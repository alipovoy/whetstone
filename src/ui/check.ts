import { checkErrors, type CheckRun } from '@/core/topics'
import type { Problem } from '@/content/schema'
import { RUN_LIMIT_MS, type TestResult } from '@/runner/types'
import type { Runner } from '@/runner/pyodide'

export type Check = Pick<Runner, 'test'>

// Runs the reference and the starter against the tests; the errors say why it is not served.
export async function checkProblem(runner: Check, problem: Problem): Promise<string[]> {
  const reference = checkRun(
    await runner.test(problem.reference_solution, problem.tests, [], RUN_LIMIT_MS),
  )
  const starter = checkRun(await runner.test(problem.starter_code, problem.tests, [], RUN_LIMIT_MS))
  return checkErrors(problem, reference, starter)
}

// Python failing to run says nothing about the problem.
function checkRun(result: TestResult): CheckRun {
  if (!result.ran) throw new Error(`Python could not run: ${result.error}`)
  return { tests: result.tests, error: result.error ?? result.loadError ?? result.testsError }
}
