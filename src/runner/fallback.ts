import type { WorkerLike } from './pyodide'

// Starts the first worker, and the second in its place if the first fails before it says anything.
export function withFallback(first: () => WorkerLike, second: () => WorkerLike): WorkerLike {
  let worker = first()
  let heard = false
  const like: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage: (message) => worker.postMessage(message),
    terminate: () => worker.terminate(),
  }
  const listen = (w: WorkerLike, onError: WorkerLike['onerror']) => {
    w.onmessage = (event) => {
      heard = true
      like.onmessage?.(event)
    }
    w.onerror = onError
  }
  listen(worker, (event) => {
    if (heard) return like.onerror?.(event)
    worker.terminate()
    worker = second()
    listen(worker, (e) => like.onerror?.(e))
  })
  return like
}
