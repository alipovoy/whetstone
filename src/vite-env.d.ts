/// <reference types="vite/client" />

// The build target, where Pyodide loads from and where its standard library goes, set in
// vite.config.ts.
declare const TARGET: 'pages' | 'artifact'
declare const PYODIDE_URL: string
declare const PYTHON_LIB: string

// The claude.ai host's capabilities; null where this view cannot use one.
interface Window {
  claude?: { use(name: string): Promise<unknown> }
}
