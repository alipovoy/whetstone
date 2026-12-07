import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FromWorker, HarnessRun, HarnessTests, ToWorker } from './protocol'
import { PyodideRunner, type WorkerLike } from './pyodide'

class FakeWorker implements WorkerLike {
  onmessage: ((event: { data: FromWorker }) => void) | null = null
  onerror: ((event: { message?: string }) => void) | null = null
  readonly received: ToWorker[] = []
  terminated = false

  postMessage(message: ToWorker): void {
    this.received.push(message)
  }

  terminate(): void {
    this.terminated = true
  }

  send(message: FromWorker): void {
    this.onmessage?.({ data: message })
  }

  get lastJob() {
    const job = this.received.at(-1)
    if (!job) throw new Error('no job was posted')
    return job
  }
}

function setup() {
  const workers: FakeWorker[] = []
  const runner = new PyodideRunner(() => {
    const worker = new FakeWorker()
    workers.push(worker)
    return worker
  })
  return { runner, workers, latest: () => workers.at(-1)! }
}

const settle = () => vi.advanceTimersByTimeAsync(0)

const runJson = (r: Partial<HarnessRun>) => JSON.stringify({ stdout: '', error: null, ...r })

beforeEach(() => {
  vi.useFakeTimers()
})

describe('PyodideRunner', () => {
  it('does nothing until it is used', () => {
    const { runner, workers } = setup()
    expect(runner.status()).toEqual({ state: 'idle' })
    expect(workers).toHaveLength(0)
  })

  it('loads the runtime on warm-up and reports progress', () => {
    const { runner, latest } = setup()
    const states: string[] = []
    runner.subscribe(() => states.push(runner.status().detail ?? runner.status().state))

    runner.warmUp()
    expect(latest().received).toEqual([])
    latest().send({ type: 'phase', text: 'starting the Python runtime' })
    latest().send({ type: 'ready' })

    expect(states).toEqual(['creating the worker', 'starting the Python runtime', 'ready'])
  })

  it('stops notifying after unsubscribing', () => {
    const { runner } = setup()
    const listener = vi.fn()
    runner.subscribe(listener)()
    runner.warmUp()
    expect(listener).not.toHaveBeenCalled()
  })

  it('runs code and returns the output', async () => {
    const { runner, latest } = setup()
    const result = runner.run('print(1)', 'p')
    latest().send({ type: 'ready' })
    await settle()
    expect(latest().lastJob).toMatchObject({ type: 'run', code: 'print(1)' })

    latest().send({ type: 'started', id: latest().lastJob.id })
    latest().send({
      type: 'result',
      id: latest().lastJob.id,
      json: runJson({ stdout: '1\n' }),
    })
    expect(await result).toEqual({ ran: true, stdout: '1\n', error: undefined })
  })

  it('returns the user error from a run', async () => {
    const { runner, latest } = setup()
    const result = runner.run('1/0', 'p')
    latest().send({ type: 'ready' })
    await settle()
    latest().send({
      type: 'result',
      id: latest().lastJob.id,
      json: runJson({ error: 'ZeroDivisionError: division by zero' }),
    })
    expect(await result).toMatchObject({
      ran: true,
      error: 'ZeroDivisionError: division by zero',
    })
  })

  it('runs tests and maps the results', async () => {
    const { runner, latest } = setup()
    const result = runner.test('code', 'tests', ['test_a'])
    latest().send({ type: 'ready' })
    await settle()
    expect(latest().lastJob).toMatchObject({
      type: 'test',
      code: 'code',
      tests: 'tests',
      only: ['test_a'],
    })

    const harness: HarnessTests = {
      load_error: null,
      tests_error: null,
      stdout: 'loaded\n',
      tests: [
        { name: 'test_a', doc: 'Scenario A', passed: true, error: null, stdout: '', ms: 0.5 },
        { name: 'test_b', doc: '', passed: false, error: 'AssertionError', stdout: 'x\n', ms: 2 },
      ],
    }
    latest().send({ type: 'result', id: latest().lastJob.id, json: JSON.stringify(harness) })

    expect(await result).toEqual({
      ran: true,
      stdout: 'loaded\n',
      loadError: undefined,
      testsError: undefined,
      tests: [
        {
          name: 'test_a',
          doc: 'Scenario A',
          passed: true,
          message: undefined,
          stdout: '',
        },
        {
          name: 'test_b',
          doc: '',
          passed: false,
          message: 'AssertionError',
          stdout: 'x\n',
        },
      ],
    })
  })

  it('stops code that exceeds its limit, then works again with a fresh worker', async () => {
    const { runner, workers, latest } = setup()
    const first = runner.run('while True: pass', 'p')
    workers[0].send({ type: 'ready' })
    await settle()
    workers[0].send({ type: 'started', id: workers[0].lastJob.id })

    await vi.advanceTimersByTimeAsync(11_999)
    expect(workers[0].terminated).toBe(false)
    await vi.advanceTimersByTimeAsync(1)

    expect(workers[0].terminated).toBe(true)
    expect(await first).toEqual({
      ran: true,
      stdout: '',
      error:
        'Time limit exceeded: stopped after 12 s. Check for an infinite loop or an inefficient algorithm.',
    })
    expect(workers).toHaveLength(2)
    expect(runner.status().state).toBe('loading')

    const second = runner.run('print(2)', 'p')
    latest().send({ type: 'ready' })
    await settle()
    latest().send({ type: 'result', id: latest().lastJob.id, json: runJson({ stdout: '2\n' }) })
    expect(await second).toMatchObject({ ran: true, stdout: '2\n' })
  })

  it('counts tests over the time limit as run, with the time-limit error', async () => {
    const { runner, workers } = setup()
    const result = runner.test('while True: pass', 'tests', [])
    workers[0].send({ type: 'ready' })
    await settle()
    workers[0].send({ type: 'started', id: workers[0].lastJob.id })
    await vi.advanceTimersByTimeAsync(12_000)
    expect(await result).toMatchObject({
      ran: true,
      tests: [],
      error: expect.stringContaining('Time limit exceeded'),
    })
  })

  it('reports a job the worker could not run', async () => {
    const { runner, latest } = setup()
    const result = runner.run('print(1)', 'p')
    latest().send({ type: 'ready' })
    await settle()
    latest().send({ type: 'result', id: latest().lastJob.id, error: 'Out of memory' })
    expect(await result).toEqual({ ran: false, error: 'Out of memory' })
  })

  it('does not count time spent fetching packages against the run limit', async () => {
    const { runner, latest } = setup()
    const result = runner.run('import numpy', 'p')
    latest().send({ type: 'ready' })
    await settle()

    await vi.advanceTimersByTimeAsync(30_000)
    expect(latest().terminated).toBe(false)
    latest().send({ type: 'started', id: latest().lastJob.id })
    latest().send({ type: 'result', id: latest().lastJob.id, json: runJson({}) })
    expect(await result).toMatchObject({ ran: true, error: undefined })
  })

  it('gives up when packages never finish loading', async () => {
    const { runner, latest } = setup()
    const result = runner.run('import numpy', 'p')
    latest().send({ type: 'ready' })
    await settle()
    await vi.advanceTimersByTimeAsync(90_000)
    expect(await result).toEqual({
      ran: false,
      error: 'Timed out while loading Python packages.',
    })
  })

  it("runs one problem's jobs in one worker, and another problem's in a fresh one", async () => {
    const { runner, workers } = setup()
    // Fits a run and a test job alike.
    const json = JSON.stringify({ stdout: '', error: null, tests: [] })
    const answer = (worker: FakeWorker) =>
      worker.send({ type: 'result', id: worker.lastJob.id, json })

    const first = runner.run('a', 'tests')
    workers[0].send({ type: 'ready' })
    await settle()
    answer(workers[0])
    await first
    const second = runner.test('b', 'tests', [])
    await settle()
    answer(workers[0])
    await second
    expect(workers).toHaveLength(1)

    const other = runner.test('c', 'other tests', [])
    await settle()
    expect(workers[0].terminated).toBe(true)
    expect(runner.status().state).toBe('loading')
    workers[1].send({ type: 'ready' })
    await settle()
    expect(workers[1].lastJob).toMatchObject({ code: 'c' })
    answer(workers[1])
    await other
    expect(workers.map((w) => w.received.length)).toEqual([2, 1])
  })

  it('replaces a worker another problem used when a problem opens, not during a job', async () => {
    const { runner, workers } = setup()
    const job = runner.run('a', 'tests')
    workers[0].send({ type: 'ready' })
    await settle()
    runner.warmUp('other tests')
    expect(workers).toHaveLength(1)
    workers[0].send({ type: 'result', id: workers[0].lastJob.id, json: runJson({}) })
    await job

    runner.warmUp('tests')
    runner.warmUp()
    expect(workers).toHaveLength(1)
    runner.warmUp('other tests')
    expect(workers[0].terminated).toBe(true)
    expect(workers).toHaveLength(2)
    expect(runner.status().state).toBe('loading')
  })

  it('runs one job at a time, in order', async () => {
    const { runner, latest } = setup()
    const first = runner.run('a', 'p')
    const second = runner.run('b', 'p')
    latest().send({ type: 'ready' })
    await settle()

    expect(latest().received).toHaveLength(1)
    latest().send({ type: 'result', id: latest().lastJob.id, json: runJson({ stdout: 'a' }) })
    await settle()
    expect(latest().lastJob).toMatchObject({ code: 'b' })
    latest().send({ type: 'result', id: latest().lastJob.id, json: runJson({ stdout: 'b' }) })

    expect([await first, await second]).toMatchObject([{ stdout: 'a' }, { stdout: 'b' }])
  })

  it('ignores a result for a job that was already stopped', async () => {
    const { runner, workers } = setup()
    const first = runner.run('slow', 'p')
    workers[0].send({ type: 'ready' })
    await settle()
    const staleId = workers[0].lastJob.id
    workers[0].send({ type: 'started', id: staleId })
    await vi.advanceTimersByTimeAsync(12_000)
    await first

    const second = runner.run('next', 'p')
    workers[1].send({ type: 'ready' })
    await settle()
    workers[1].send({ type: 'result', id: staleId, json: runJson({ stdout: 'stale' }) })
    workers[1].send({
      type: 'result',
      id: workers[1].lastJob.id,
      json: runJson({ stdout: 'fresh' }),
    })
    expect(await second).toMatchObject({ ran: true, stdout: 'fresh' })
  })

  it('reports a failed load and tries again on the next run', async () => {
    const { runner, workers } = setup()
    const first = runner.run('print(1)', 'p')
    workers[0].send({ type: 'fatal', error: 'network error' })
    expect(await first).toEqual({ ran: false, error: 'Python failed to load: network error' })
    expect(runner.status()).toEqual({ state: 'failed', detail: 'network error' })
    expect(workers[0].terminated).toBe(true)

    const second = runner.run('print(1)', 'p')
    await settle()
    expect(workers).toHaveLength(2)
    workers[1].send({ type: 'ready' })
    await settle()
    workers[1].send({ type: 'result', id: workers[1].lastJob.id, json: runJson({ stdout: '1\n' }) })
    expect(await second).toMatchObject({ ran: true, stdout: '1\n' })
  })

  it('fails the load when it takes too long', async () => {
    const { runner } = setup()
    const result = runner.run('print(1)', 'p')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await result).toEqual({
      ran: false,
      error: 'Python failed to load: loading took longer than 60 s',
    })
  })

  it.each([
    [
      'the browser stops the worker',
      (worker: FakeWorker) => worker.onerror?.({ message: 'out of memory' }),
    ],
    [
      'Python fails for good',
      (worker: FakeWorker) => worker.send({ type: 'fatal', error: 'out of memory' }),
    ],
  ])('starts a fresh worker at once when %s during a run', async (_case, crash) => {
    const { runner, workers } = setup()
    const first = runner.run('crash', 'p')
    workers[0].send({ type: 'ready' })
    await settle()
    crash(workers[0])
    expect(await first).toEqual({
      ran: false,
      error: 'Python crashed and is starting again: out of memory',
    })
    expect(workers[0].terminated).toBe(true)
    expect(workers).toHaveLength(2)
    expect(runner.status()).toEqual({ state: 'loading', detail: 'creating the worker' })

    const second = runner.run('print(1)', 'p')
    await settle()
    workers[1].send({ type: 'ready' })
    await settle()
    workers[1].send({ type: 'result', id: workers[1].lastJob.id, json: runJson({ stdout: 'ok' }) })
    expect(await second).toMatchObject({ ran: true, stdout: 'ok' })
  })
})
