import { Compartment, type Extension } from '@codemirror/state'
import { oneDark } from '@codemirror/theme-one-dark'
import { EditorView } from 'codemirror'
import { useEffect, useState, type RefObject } from 'react'
import { useDarkMode } from './theme'

// A CodeMirror view in `host`, made once per mount and themed with the page.
export function useCodeView(
  host: RefObject<HTMLDivElement | null>,
  doc: string,
  extensions: () => Extension,
): EditorView | null {
  const [view, setView] = useState<EditorView | null>(null)
  const [theme] = useState(() => new Compartment())
  const dark = useDarkMode()

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      doc,
      extensions: [extensions(), theme.of(dark ? oneDark : [])],
    })
    setView(editor)
    return () => editor.destroy()
    // Made once: a parent remounts it for other content, and later changes go through the view.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    view?.dispatch({ effects: theme.reconfigure(dark ? oneDark : []) })
  }, [view, theme, dark])

  return view
}
