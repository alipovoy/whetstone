// Vite gives the built worker's address as the default export, which the linter cannot see.
// oxlint-disable-next-line import/default
import workerFile from './pyodide.worker.ts?worker&url'
import { withFallback } from './fallback'
import { PyodideRunner, type WorkerLike } from './pyodide'

export function createPyodideRunner(): PyodideRunner {
  // A worker started from a file takes its CSP from the file's response, and a static host sends
  // none. One started from a blob: URL takes the page's, from index.html, so it starts from a
  // blob that imports the file. Firefox does not let the service worker serve a blob: worker, so
  // offline the import fails; then it starts from the file, which the service worker serves with
  // the page's policy (sw.js), if it controls the page.
  const file = new URL(workerFile, location.href).href
  const blob = URL.createObjectURL(
    new Blob([`import ${JSON.stringify(file)}`], { type: 'text/javascript' }),
  )
  const start = (url: string) => new Worker(url, { type: 'module' }) as unknown as WorkerLike
  return new PyodideRunner(() =>
    withFallback(
      () => start(blob),
      () => start(navigator.serviceWorker?.controller ? file : blob),
    ),
  )
}
