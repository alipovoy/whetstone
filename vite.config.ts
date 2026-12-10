import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// Each deployment is a build target; what its host cannot use is left out of its build.
// `--mode artifact` builds the claude.ai artifact, any other mode the GitHub Pages site.
type Target = 'pages' | 'artifact'

const { version } = JSON.parse(readFileSync('node_modules/pyodide/package.json', 'utf8'))
const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/v${version}/full/`
// The files loadPyodide fetches. The artifact ships them, as its host blocks fetch to the CDN.
const PYODIDE_FILES = [
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
]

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
// version that changes with any of them, the address Pyodide loads from, and the policy for the
// Python worker.
function installable(pyodide: string, workerPolicy: string): Plugin {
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
        pyodide,
        policy: workerPolicy,
      }
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const BUILD = ${JSON.stringify(build)}\n${readFileSync('src/sw.js', 'utf8')}`,
      })
    },
  }
}

function pythonFiles(): Plugin {
  return {
    name: 'python-files',
    apply: 'build',
    generateBundle() {
      for (const file of PYODIDE_FILES)
        this.emitFile({
          type: 'asset',
          fileName: `pyodide/${file}`,
          source: readFileSync(`node_modules/pyodide/${file}`),
        })
    },
  }
}

export default defineConfig(({ mode }) => {
  const target: Target = mode === 'artifact' ? 'artifact' : 'pages'
  const pages = target === 'pages'
  const pagesPolicy = policy(PYODIDE_CDN)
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
      TARGET: JSON.stringify(target),
      // The worker resolves it against its own file, which the build puts in assets/.
      PYODIDE_URL: JSON.stringify(pages ? PYODIDE_CDN : '../pyodide/'),
    },
    plugins: [
      react(),
      contentSecurityPolicy(pages ? pagesPolicy : policy()),
      pages ? installable(PYODIDE_CDN, pagesPolicy) : pythonFiles(),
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
