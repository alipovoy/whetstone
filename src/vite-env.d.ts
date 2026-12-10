/// <reference types="vite/client" />

// The build target and where Pyodide loads from, set in vite.config.ts.
declare const TARGET: 'pages' | 'artifact'
declare const PYODIDE_URL: string

// The claude.ai host's capabilities; null where this view cannot use one.
interface Window {
  claude?: { use(name: string): Promise<unknown> }
}
