import { loadPyodide, version, type PyodideInterface } from 'pyodide'
import type { FromWorker, ToWorker } from './protocol'
import { errorText } from '@/core/errors'
import harness from './python/harness.py?raw'

const scope = self as unknown as {
  postMessage(message: FromWorker): void
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null
}

const indexURL = `https://cdn.jsdelivr.net/pyodide/v${version}/full/`

interface Harness {
  runCode(code: string): string
  runTests(code: string, tests: string, only: string): string
  py: PyodideInterface
}

async function init(): Promise<Harness> {
  scope.postMessage({ type: 'phase', text: 'starting the Python runtime' })
  const py = await loadPyodide({ indexURL })
  lockDown()
  scope.postMessage({ type: 'phase', text: 'loading the test runner' })
  py.runPython(harness)
  return { py, runCode: py.globals.get('run_code'), runTests: py.globals.get('run_tests') }
}

// Loading starts with the worker; the runner posts jobs once it is ready.
const ready = init()
ready.then(
  () => scope.postMessage({ type: 'ready' }),
  (error: unknown) => scope.postMessage({ type: 'fatal', error: errorText(error) }),
)

scope.onmessage = async (event) => {
  const message = event.data
  try {
    const { py, runCode, runTests } = await ready
    const tests = message.type === 'test' ? message.tests : ''
    // A package that fails to load surfaces later as an ordinary ImportError in the user's code.
    await py.loadPackagesFromImports(`${message.code}\n${tests}`).catch((error: unknown) => {
      if (isFatal(error)) throw error
    })
    scope.postMessage({ type: 'started', id: message.id })
    const json: string =
      message.type === 'run'
        ? runCode(message.code)
        : runTests(message.code, message.tests, JSON.stringify(message.only))
    scope.postMessage({ type: 'result', id: message.id, json })
  } catch (error) {
    // After a fatal error Pyodide refuses every later call, so the runner replaces this worker.
    if (isFatal(error)) scope.postMessage({ type: 'fatal', error: crashText(error) })
    else scope.postMessage({ type: 'result', id: message.id, error: errorText(error) })
  }
}

// Python the code left running, such as an asyncio task, can crash after its job has ended.
self.addEventListener('unhandledrejection', (event) => {
  if (isFatal(event.reason)) scope.postMessage({ type: 'fatal', error: crashText(event.reason) })
})

function isFatal(error: unknown): boolean {
  return !!(error as { pyodide_fatal_error?: boolean } | null)?.pyodide_fatal_error
}

// The WebAssembly stack runs out below Python's recursion limit, also when Python frees a long
// chain of linked objects, which no line of the code shows. Browsers word it differently.
function crashText(error: unknown): string {
  const text = errorText(error)
  return /call stack|too much recursion/i.test(text)
    ? `${text.replace(/\.$/, '')}. The code went too deep: recursion, or a long chain of linked objects.`
    : text
}

// Code pasted from a chat runs here, and Python reaches the worker's globals through `import js`.
// So once Pyodide is loaded the worker drops the site's storage and the usual ways out; fetch
// reaches only the pinned CDN, for packages. Removed from the prototypes too, where the originals
// live. A dynamic import() still reaches the network, which can send the code and tests being
// run, and nothing more: a worker of a static site has no header to forbid it.
const REMOVED = [
  'indexedDB',
  'caches',
  'XMLHttpRequest',
  'WebSocket',
  'WebTransport',
  'EventSource',
  'BroadcastChannel',
  'Worker',
  'SharedWorker',
  'importScripts',
  'fetch',
]

function lockDown() {
  const fetchPackage = fetch.bind(self)
  for (const name of REMOVED) remove(self, name)
  remove(StorageManager.prototype, 'getDirectory')
  Object.defineProperty(self, 'fetch', {
    value: (input: RequestInfo | URL, options?: RequestInit) => {
      const request = new Request(input, options)
      return request.url.startsWith(indexURL)
        ? fetchPackage(request)
        : Promise.reject(new TypeError(`Network access is blocked: ${request.url}`))
    },
  })
}

function remove(target: object, name: string) {
  for (let o: object | null = target; o; o = Object.getPrototypeOf(o)) {
    if (Object.hasOwn(o, name)) delete (o as Record<string, unknown>)[name]
  }
}
