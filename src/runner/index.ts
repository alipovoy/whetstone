import { PyodideRunner, type WorkerLike } from './pyodide'

export function createPyodideRunner(): PyodideRunner {
  return new PyodideRunner(
    () =>
      new Worker(new URL('./pyodide.worker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as WorkerLike,
  )
}
