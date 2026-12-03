import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

// The service worker gets the build's files to keep, a version that changes with any of them, and
// the address Pyodide loads from (the worker's indexURL).
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    // After index.html is written.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256')
      const publicFiles = readdirSync('public')
      for (const file of publicFiles) hash.update(readFileSync(`public/${file}`))
      for (const item of Object.values(bundle))
        hash.update(item.type === 'chunk' ? item.code : item.source)
      const { version } = JSON.parse(readFileSync('node_modules/pyodide/package.json', 'utf8'))
      const build = {
        version: hash.digest('hex').slice(0, 16),
        files: [...publicFiles, ...Object.keys(bundle)],
        pyodide: `https://cdn.jsdelivr.net/pyodide/v${version}/full/`,
      }
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const BUILD = ${JSON.stringify(build)}\n${readFileSync('src/sw.js', 'utf8')}`,
      })
    },
  }
}

export default defineConfig({
  // Relative asset paths: the same build works under /whetstone/ on GitHub Pages and on other hosts.
  base: './',
  plugins: [react(), serviceWorker()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    setupFiles: ['./src/test-setup.ts'],
    restoreMocks: true,
    // Only the interface has a DOM, so a test of core, content, storage or the runner fails if it
    // reaches for one.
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
})
