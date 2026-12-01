// Python could not run the code: it failed to load or stopped, which says nothing about the code.
export interface NotRun {
  ran: false
  error: string
}

// The code's error, its time limit among them, is `error`.
export type RunResult = NotRun | { ran: true; stdout: string; error?: string }

export interface TestCaseResult {
  name: string
  doc: string
  passed: boolean
  message?: string
  stdout: string
}

// The code's time limit is `error`; loading the code and the tests fail on their own.
export interface TestRun {
  ran: true
  tests: TestCaseResult[]
  stdout: string
  loadError?: string
  testsError?: string
  error?: string
}

export type TestResult = NotRun | TestRun

export interface RunnerStatus {
  state: 'idle' | 'loading' | 'ready' | 'failed'
  detail?: string
}

export const RUN_LIMIT_MS = 12_000
