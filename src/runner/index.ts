// Vite gives the built worker's address as the default export, which the linter cannot see.
// oxlint-disable-next-line import/default
import workerFile from './pyodide.worker.ts?worker&url'
import { PyodideRunner, type WorkerLike } from './pyodide'

export function createPyodideRunner(): PyodideRunner {
  // A worker started from a file takes its CSP from the file's response, and a static host sends
  // none. One started from a blob: URL takes the page's, from index.html, so it starts from a
  // blob that imports the file.
  const start = `import ${JSON.stringify(new URL(workerFile, location.href).href)}`
  const url = URL.createObjectURL(new Blob([start], { type: 'text/javascript' }))
  return new PyodideRunner(() => new Worker(url, { type: 'module' }) as unknown as WorkerLike)
}
