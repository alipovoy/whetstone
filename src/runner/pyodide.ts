import type { FromWorker, HarnessRun, HarnessTests, ToWorker } from './protocol'
import { RUN_LIMIT_MS, type RunnerStatus, type RunResult, type TestResult } from './types'
import { errorText } from '@/core/errors'

export interface WorkerLike {
  postMessage(message: ToWorker): void
  terminate(): void
  onmessage: ((event: { data: FromWorker }) => void) | null
  onerror: ((event: { message?: string }) => void) | null
}

const LOAD_TIMEOUT_MS = 60_000
const PACKAGE_TIMEOUT_MS = 90_000

type JobMessage =
  { type: 'run'; code: string } | { type: 'test'; code: string; tests: string; only: string[] }

type JobOutcome = { json: string } | { error: string; timedOut?: boolean }

interface Pending {
  id: number
  resolve(outcome: JobOutcome): void
  timer?: ReturnType<typeof setTimeout>
}

// Running Python cannot be interrupted from outside, so a job over its limit terminates the
// worker and a fresh one is started.
export type Runner = Pick<PyodideRunner, 'run' | 'test' | 'warmUp' | 'status' | 'subscribe'>

export class PyodideRunner {
  private worker: WorkerLike | null = null
  // The tests of the problem whose jobs the worker has run, null while it has run none. Code can
  // hook the worker for the jobs after it, by replacing its handler or patching the harness, so
  // the jobs of one problem share a worker and another problem's jobs get a fresh one.
  private scope: string | null = null
  private ready: Promise<void> | null = null
  private settleReady: { resolve(): void; reject(error: Error): void } | null = null
  private loadTimer: ReturnType<typeof setTimeout> | undefined
  private pending: Pending | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private nextId = 1
  private current: RunnerStatus = { state: 'idle' }
  private readonly listeners = new Set<() => void>()
  private readonly createWorker: () => WorkerLike

  constructor(createWorker: () => WorkerLike) {
    this.createWorker = createWorker
  }

  status = (): RunnerStatus => this.current

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  // Opening a problem replaces a worker another problem used, while the user reads.
  warmUp(tests?: string): void {
    if (tests !== undefined && this.isOtherProblem(tests) && !this.pending) this.discardWorker()
    this.start().catch(() => undefined)
  }

  // The tests name the problem the code is for.
  async run(code: string, tests: string): Promise<RunResult> {
    const outcome = await this.enqueue({ type: 'run', code }, tests)
    if ('error' in outcome)
      return outcome.timedOut
        ? { ran: true, stdout: '', error: outcome.error }
        : { ran: false, error: outcome.error }
    const result = JSON.parse(outcome.json) as HarnessRun
    return { ran: true, stdout: result.stdout, error: result.error ?? undefined }
  }

  async test(code: string, tests: string, only: string[]): Promise<TestResult> {
    const outcome = await this.enqueue({ type: 'test', code, tests, only }, tests)
    if ('error' in outcome)
      return outcome.timedOut
        ? { ran: true, tests: [], stdout: '', error: outcome.error }
        : { ran: false, error: outcome.error }
    const result = JSON.parse(outcome.json) as HarnessTests
    return {
      ran: true,
      stdout: result.stdout,
      loadError: result.load_error ?? undefined,
      testsError: result.tests_error ?? undefined,
      tests: result.tests.map((t) => ({
        name: t.name,
        doc: t.doc,
        passed: t.passed,
        message: t.error ?? undefined,
        stdout: t.stdout,
      })),
    }
  }

  private enqueue(message: JobMessage, tests: string): Promise<JobOutcome> {
    this.warmUp()
    const job = this.queue.then(() => this.execute(message, tests))
    this.queue = job.catch(() => undefined)
    return job
  }

  private async execute(message: JobMessage, tests: string): Promise<JobOutcome> {
    if (this.isOtherProblem(tests)) this.discardWorker()
    try {
      await this.start()
    } catch (error) {
      return { error: `Python failed to load: ${errorText(error)}` }
    }
    const worker = this.worker
    if (!worker) return { error: 'Interrupted' }
    this.scope = tests
    return new Promise<JobOutcome>((resolve) => {
      const id = this.nextId++
      const pending: Pending = {
        id,
        resolve: (outcome) => {
          clearTimeout(pending.timer)
          if (this.pending === pending) this.pending = null
          resolve(outcome)
        },
      }
      // Until the worker reports 'started' it is fetching packages, which does not count
      // against the run's time limit.
      pending.timer = setTimeout(
        () => this.stopJob(pending, 'Timed out while loading Python packages.', false),
        PACKAGE_TIMEOUT_MS,
      )
      this.pending = pending
      worker.postMessage({ ...message, id })
    })
  }

  // timedOut marks the solution's own time limit; a package download that never ends is not it.
  private stopJob(pending: Pending, reason: string, timedOut: boolean): void {
    if (this.pending !== pending) return
    this.discardWorker()
    pending.resolve(timedOut ? { error: reason, timedOut } : { error: reason })
    this.warmUp()
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready
    const ready = new Promise<void>((resolve, reject) => {
      this.settleReady = { resolve, reject }
    })
    this.ready = ready
    ready.catch(() => {
      if (this.ready === ready) this.ready = null
    })
    this.setStatus({ state: 'loading', detail: 'creating the worker' })
    try {
      const worker = this.createWorker()
      this.worker = worker
      worker.onmessage = (event) => this.onMessage(event.data)
      // A worker file the browser cannot load, such as one a deploy replaced, comes without a
      // message.
      worker.onerror = (event) =>
        this.fail(
          event.message ||
            'the browser could not run the Python worker. Reload the page; the site may have been updated.',
        )
      this.loadTimer = setTimeout(
        () => this.fail(`loading took longer than ${LOAD_TIMEOUT_MS / 1000} s`),
        LOAD_TIMEOUT_MS,
      )
    } catch (error) {
      this.fail(errorText(error))
    }
    return ready
  }

  private onMessage(message: FromWorker): void {
    switch (message.type) {
      case 'phase':
        this.setStatus({ state: 'loading', detail: message.text })
        return
      case 'ready':
        clearTimeout(this.loadTimer)
        this.setStatus({ state: 'ready' })
        this.settleReady?.resolve()
        this.settleReady = null
        return
      case 'fatal':
        this.fail(message.error)
        return
      case 'started': {
        const pending = this.pending
        if (pending?.id !== message.id) return
        clearTimeout(pending.timer)
        pending.timer = setTimeout(
          () =>
            this.stopJob(
              pending,
              `Time limit exceeded: stopped after ${RUN_LIMIT_MS / 1000} s. ` +
                'Check for an infinite loop or an inefficient algorithm.',
              true,
            ),
          RUN_LIMIT_MS,
        )
        return
      }
      case 'result':
        if (this.pending?.id !== message.id) return
        this.pending.resolve(
          message.json !== undefined
            ? { json: message.json }
            : { error: message.error ?? 'The run failed without a message.' },
        )
    }
  }

  private fail(reason: string): void {
    this.stopWorker()
    const loading = this.settleReady
    this.settleReady = null
    if (loading) {
      this.setStatus({ state: 'failed', detail: reason })
      loading.reject(new Error(reason))
      return
    }
    // A worker that crashed after loading is replaced at once, so the next run works.
    this.ready = null
    this.pending?.resolve({ error: `Python crashed and is starting again: ${reason}` })
    this.warmUp()
  }

  private isOtherProblem(tests: string): boolean {
    return this.scope !== null && this.scope !== tests
  }

  // The next job starts a new worker; a failed load instead keeps its rejection for the queue.
  private discardWorker(): void {
    this.stopWorker()
    this.ready = null
  }

  private stopWorker(): void {
    clearTimeout(this.loadTimer)
    this.scope = null
    if (!this.worker) return
    this.worker.onmessage = null
    this.worker.onerror = null
    this.worker.terminate()
    this.worker = null
  }

  private setStatus(status: RunnerStatus): void {
    this.current = status
    for (const listener of this.listeners) listener()
  }
}
