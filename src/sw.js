// The build puts BUILD above this line: the version, the files of the build, Pyodide's address and
// the page's policy (vite.config.ts).
const scope = self.registration.scope
// Caches are shared by every site of the origin, as on GitHub Pages: names start with this site's
// address, and only those are cleaned.
const APP = `${scope} app ${BUILD.version}`
const PYTHON = `${scope} python ${BUILD.pyodide}`
// Kept files are named by their content or version, so headers the server varies on do not matter.
const MATCH = { ignoreVary: true }
// Python is fetched with the app, so a problem opens offline even if none was opened online.
const PYTHON_FILES = [
  'pyodide-lock.json',
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
]

// Past the browser's HTTP cache, which may still hold the page of the previous build.
const fresh = (url) => new Request(url, { cache: 'reload' })

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(APP).then((cache) => cache.addAll(BUILD.files.map(fresh))),
      // Python missing offline does not keep the app from installing.
      caches
        .open(PYTHON)
        .then((cache) => cache.addAll(PYTHON_FILES.map((file) => BUILD.pyodide + file)))
        .catch(() => undefined),
    ]).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((n) => n.startsWith(`${scope} `) && n !== APP && n !== PYTHON)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const kept = (key) => caches.match(key, { ...MATCH, cacheName: APP })
  if (request.mode === 'navigate') {
    // Online the page comes fresh, so a new build shows at once.
    event.respondWith(fetch(request).catch(() => kept(new URL('index.html', scope).href)))
  } else if (request.url.startsWith(BUILD.pyodide)) {
    // Packages are kept as Python first loads them; the address names the version.
    event.respondWith(
      caches.open(PYTHON).then(async (cache) => {
        const cached = await cache.match(request, MATCH)
        if (cached) return cached
        const response = await fetch(request)
        // Not keeping it, when the cache is full, does not fail the request.
        if (response.status === 200)
          event.waitUntil(cache.put(request, response.clone()).catch(() => undefined))
        return response
      }),
    )
  } else if (request.url.startsWith(scope)) {
    const response = kept(request).then((cached) => cached ?? fetch(request))
    event.respondWith(request.destination === 'worker' ? response.then(withPolicy) : response)
  }
})

// The Python worker started from its file takes its policy from the response, and the host sends
// none (runner/index.ts).
function withPolicy(response) {
  const headers = new Headers(response.headers)
  headers.set('Content-Security-Policy', BUILD.policy)
  const { status, statusText } = response
  return new Response(response.body, { status, statusText, headers })
}
