import { describe, expect, it } from 'vitest'
import { withFallback } from './fallback'
import type { WorkerLike } from './pyodide'

class FakeWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null
  onerror: WorkerLike['onerror'] = null
  readonly received: unknown[] = []
  terminated = false
  readonly name: string

  constructor(name: string) {
    this.name = name
  }

  postMessage(message: unknown): void {
    this.received.push(message)
  }

  terminate(): void {
    this.terminated = true
  }
}

function setup() {
  const started: FakeWorker[] = []
  const make = (name: string) => () => {
    const worker = new FakeWorker(name)
    started.push(worker)
    return worker
  }
  const worker = withFallback(make('first'), make('second'))
  const messages: unknown[] = []
  const errors: unknown[] = []
  worker.onmessage = (event) => messages.push(event.data)
  worker.onerror = (event) => errors.push(event.message)
  return { worker, started, messages, errors }
}

describe('withFallback', () => {
  it('uses the first worker when it starts', () => {
    const { worker, started, messages } = setup()
    started[0].onmessage?.({ data: { type: 'ready' } })
    worker.postMessage({ type: 'run', id: 1, code: 'x' })
    expect(started.map((w) => w.name)).toEqual(['first'])
    expect(messages).toEqual([{ type: 'ready' }])
    expect(started[0].received).toHaveLength(1)
  })

  it('starts the second when the first fails before saying anything', () => {
    const { worker, started, messages, errors } = setup()
    started[0].onerror?.({})
    expect(started[0].terminated).toBe(true)
    expect(errors).toEqual([])

    started[1].onmessage?.({ data: { type: 'ready' } })
    worker.postMessage({ type: 'run', id: 1, code: 'x' })
    worker.terminate()
    expect(messages).toEqual([{ type: 'ready' }])
    expect(started[1].received).toHaveLength(1)
    expect(started[1].terminated).toBe(true)
  })

  it('reports a failure of the second, and of the first once it has spoken', () => {
    const fallen = setup()
    fallen.started[0].onerror?.({})
    fallen.started[1].onerror?.({ message: 'gone' })
    expect(fallen.errors).toEqual(['gone'])

    const spoken = setup()
    spoken.started[0].onmessage?.({ data: { type: 'ready' } })
    spoken.started[0].onerror?.({ message: 'crash' })
    expect(spoken.started).toHaveLength(1)
    expect(spoken.errors).toEqual(['crash'])
  })
})
