import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// Each deployment is a build target; what its host cannot use is left out of its build.
// `--mode artifact` builds the claude.ai artifact, any other mode the GitHub Pages site.

const PYODIDE = 'node_modules/pyodide'
// The files loadPyodide fetches besides the standard library.
const PYODIDE_FILES = ['pyodide.asm.mjs', 'pyodide.asm.wasm', 'pyodide-lock.json']
const { version } = JSON.parse(readFileSync(`${PYODIDE}/package.json`, 'utf8'))
const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/v${version}/full/`
// Where the artifact's worker puts the standard library, by Pyodide's Python version.
const { python: pythonVersion } = JSON.parse(
  readFileSync(`${PYODIDE}/pyodide-lock.json`, 'utf8'),
).info
const PYTHON_LIB = `/lib/python${pythonVersion.split('.').slice(0, 2).join('.')}`
const PAGES_POLICY = policy(PYODIDE_CDN)

// Python in the worker reaches its globals through `import js`; the policy confines it to the
// site and Python's files, without eval. default-src also covers fonts: a worker has FontFace.
function policy(...python: string[]): string {
  const sources = (...more: string[]) => [`'self'`, ...more, ...python].join(' ')
  return [
    `default-src 'self'`,
    `script-src ${sources(`'wasm-unsafe-eval'`)}`,
    `connect-src ${sources()}`,
    `worker-src 'self' blob:`,
    // CodeMirror adds <style> elements; Bootstrap's icons are data: images.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data:`,
  ].join('; ')
}

function contentSecurityPolicy(content: string): Plugin {
  return {
    name: 'content-security-policy',
    // The dev server's own scripts and socket fall outside it.
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content },
        injectTo: 'head-prepend',
      },
    ],
  }
}

// The site's icons and manifest, and a service worker that gets the build's files to keep, a
// version that changes with any of them, Python's address and files, and the policy for the Python
// worker.
function installable(): Plugin {
  const link = (rel: string, href: string, type?: string) => ({
    tag: 'link',
    attrs: { rel, href, ...(type && { type }) },
    injectTo: 'head' as const,
  })
  return {
    name: 'installable',
    transformIndexHtml: () => [
      link('icon', './favicon.svg', 'image/svg+xml'),
      link('apple-touch-icon', './icon-192.png'),
      link('manifest', './manifest.webmanifest'),
    ],
    // After index.html is written.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256')
      const publicFiles = readdirSync('public')
      for (const file of publicFiles) hash.update(readFileSync(`public/${file}`))
      for (const item of Object.values(bundle))
        hash.update(item.type === 'chunk' ? item.code : item.source)
      const build = {
        version: hash.digest('hex').slice(0, 16),
        files: [...publicFiles, ...Object.keys(bundle)],
        pyodide: PYODIDE_CDN,
        python: [...PYODIDE_FILES, 'python_stdlib.zip'],
        policy: PAGES_POLICY,
      }
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const BUILD = ${JSON.stringify(build)}\n${readFileSync('src/sw.js', 'utf8')}`,
      })
    },
  }
}

// The artifact's host blocks fetch to the CDN, so Python's files ship with the build. It serves no
// zip files, so the standard library ships as its sources in one JSON file, and Pyodide's own fetch
// of the archive gets a placeholder (pyodide.worker.ts).
function pythonFiles(): Plugin {
  return {
    name: 'python-files',
    apply: 'build',
    generateBundle() {
      const emit = (fileName: string, source: string | Uint8Array) =>
        this.emitFile({ type: 'asset', fileName: `pyodide/${fileName}`, source })
      for (const file of PYODIDE_FILES) emit(file, readFileSync(`${PYODIDE}/${file}`))
      const text = new TextDecoder('utf-8', { fatal: true })
      const sources = Object.entries(unzipSync(readFileSync(`${PYODIDE}/python_stdlib.zip`)))
        .filter(([name]) => !name.endsWith('/'))
        .map(([name, data]) => [name, text.decode(data)])
      emit('python_stdlib.json', JSON.stringify(Object.fromEntries(sources)))
      emit('python_stdlib.txt', 'The standard library is in python_stdlib.json.\n')
    },
  }
}

// claude.ai finds an artifact by this description, which any viewer can read.
function searchDescription(): Plugin {
  const content = [
    'Interview practice: write Python solutions to coding problems, run them against tests in the',
    'browser, take hints and grade them, or take timed multiple-choice quizzes by topic.',
    'A code editor with test results, quiz pages and progress reports, in light or dark colour',
    'schemes. A LeetCode-style coding interview trainer.',
  ].join(' ')
  return {
    name: 'search-description',
    // Right after the title, where claude.ai asks for it.
    transformIndexHtml: (html) =>
      html.replace('</title>', `</title>\n    <meta name="claude:search" content="${content}" />`),
  }
}

export default defineConfig(({ mode }) => {
  const pages = mode !== 'artifact'
  return {
    // Relative asset paths: the same build works under /whetstone/ on GitHub Pages and on other
    // hosts.
    base: './',
    publicDir: pages ? 'public' : false,
    build: { outDir: pages ? 'dist' : 'dist-artifact' },
    // The worker runs as a module, and import.meta.url then names its file rather than the blob
    // that imports it.
    worker: { format: 'es' },
    define: {
      TARGET: JSON.stringify(pages ? 'pages' : 'artifact'),
      // The worker resolves it against its own file, which the build puts in assets/.
      PYODIDE_URL: JSON.stringify(pages ? PYODIDE_CDN : '../pyodide/'),
      PYTHON_LIB: JSON.stringify(PYTHON_LIB),
    },
    plugins: [
      react(),
      contentSecurityPolicy(pages ? PAGES_POLICY : policy()),
      ...(pages ? [installable()] : [pythonFiles(), searchDescription()]),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    test: {
      setupFiles: ['./src/test-setup.ts'],
      restoreMocks: true,
      // Only the interface has a DOM, so a test of core, content, storage or the runner fails if
      // it reaches for one.
      projects: [
        {
          extends: true,
          test: { name: 'ui', environment: 'jsdom', include: ['src/ui/**/*.test.{ts,tsx}'] },
        },
        {
          extends: true,
          test: {
            name: 'logic',
            environment: 'node',
            include: ['src/**/*.test.{ts,tsx}'],
            exclude: ['src/ui/**'],
          },
        },
      ],
    },
  }
})
