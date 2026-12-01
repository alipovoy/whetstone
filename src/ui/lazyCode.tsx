import { lazy, Suspense, type ComponentProps } from 'react'

// CodeMirror is about a third of the app, so it loads with the first view that shows code.
const Editor = lazy(() => import('./CodeEditor').then((m) => ({ default: m.CodeEditor })))
const Block = lazy(() => import('./CodeBlock').then((m) => ({ default: m.CodeBlock })))

export const CodeEditor = (props: ComponentProps<typeof Editor>) => (
  <Suspense>
    <Editor {...props} />
  </Suspense>
)

export const CodeBlock = (props: ComponentProps<typeof Block>) => (
  <Suspense>
    <Block {...props} />
  </Suspense>
)
