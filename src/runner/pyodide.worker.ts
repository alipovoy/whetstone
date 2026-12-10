import { loadPyodide, type PyodideInterface } from 'pyodide'
import type { FromWorker, ToWorker } from './protocol'
import { errorText } from '@/core/errors'
import harness from './python/harness.py?raw'

const scope = self as unknown as {
  postMessage(message: FromWorker): void
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null
}

// A relative address names the build's own copy of Python.
const indexURL = new URL(PYODIDE_URL, import.meta.url).href

// A build that ships Python's files has no other packages to load.
const STANDARD_LIBRARY_ONLY = `
import sys

class StandardLibraryOnly:
    # Last on the path, so it sees only a top-level module that no other finder has.
    def find_spec(self, name, path=None, target=None):
        if path is None:
            raise ModuleNotFoundError(
                f"No module named '{name}'. Only Python's standard library is available here.",
                name=name,
            )

sys.meta_path.append(StandardLibraryOnly())
del StandardLibraryOnly
`

interface Harness {
  runCode(code: string): string
  runTests(code: string, tests: string, only: string): string
  py: PyodideInterface
}

async function init(): Promise<Harness> {
  scope.postMessage({ type: 'phase', text: 'starting the Python runtime' })
  const py = await (TARGET === 'artifact' ? loadShippedPython() : loadPyodide({ indexURL }))
  lockDown()
  scope.postMessage({ type: 'phase', text: 'loading the test runner' })
  py.runPython(harness)
  return { py, runCode: py.globals.get('run_code'), runTests: py.globals.get('run_tests') }
}

// The artifact ships the standard library as its sources (vite.config.ts), downloaded alongside
// Python. Pyodide still fetches its archive, so it gets a placeholder; the sources go where Python
// is told to look.
async function loadShippedPython(): Promise<PyodideInterface> {
  const library = fetch(new URL('python_stdlib.json', indexURL)).then((response) => {
    if (!response.ok) throw new Error(`Python's standard library did not load (${response.status})`)
    return response
  })
  const python = loadPyodide({
    indexURL,
    stdLibURL: new URL('python_stdlib.txt', indexURL).href,
    env: { PYTHONPATH: PYTHON_LIB },
    fsInit: async (FS) => {
      const sources = (await (await library).json()) as Record<string, string>
      for (const [name, text] of Object.entries(sources)) {
        const path = `${PYTHON_LIB}/${name}`
        FS.mkdirTree(path.slice(0, path.lastIndexOf('/')))
        FS.writeFile(path, text)
      }
    },
  })
  // A failed download is the error to report, not what Python makes of the missing library.
  const [py] = await Promise.all([python, library])
  py.runPython(STANDARD_LIBRARY_ONLY)
  return py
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
    if (TARGET === 'pages')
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
// So once Pyodide is loaded the worker drops the site's storage and the usual ways out. Removed
// from the prototypes too, where the originals live. fetch stays for packages: the page's policy
// limits it, and any import(), to the site and Python's files (vite.config.ts).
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
]

function lockDown() {
  for (const name of REMOVED) remove(self, name)
  remove(StorageManager.prototype, 'getDirectory')
}

function remove(target: object, name: string) {
  for (let o: object | null = target; o; o = Object.getPrototypeOf(o)) {
    if (Object.hasOwn(o, name)) delete (o as Record<string, unknown>)[name]
  }
}
