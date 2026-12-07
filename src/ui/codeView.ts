import { syntaxHighlighting } from '@codemirror/language'
import { Compartment, type Extension } from '@codemirror/state'
import { oneDark } from '@codemirror/theme-one-dark'
import { classHighlighter } from '@lezer/highlight'
import { EditorView } from 'codemirror'
import { useEffect, useState, type RefObject } from 'react'
import { isMatrix, useDarkMode, useScheme, type Scheme } from './theme'

// Matrix and Cyberpunk colour their code in app.css by the tok- classes; the dark flag picks
// CodeMirror's base colours for what app.css leaves alone, such as panels.
const TOKEN_CLASSES = syntaxHighlighting(classHighlighter)

function look(scheme: Scheme, dark: boolean): Extension {
  if (isMatrix(scheme) || scheme === 'cyberpunk')
    return [TOKEN_CLASSES, EditorView.darkTheme.of(dark)]
  return dark ? oneDark : []
}

// A CodeMirror view in `host`, made once per mount and themed with the page.
export function useCodeView(
  host: RefObject<HTMLDivElement | null>,
  doc: string,
  extensions: () => Extension,
): EditorView | null {
  const [view, setView] = useState<EditorView | null>(null)
  const [theme] = useState(() => new Compartment())
  const dark = useDarkMode()
  const scheme = useScheme()

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      doc,
      extensions: [extensions(), theme.of(look(scheme, dark))],
    })
    setView(editor)
    return () => editor.destroy()
    // Made once: a parent remounts it for other content, and later changes go through the view.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    view?.dispatch({ effects: theme.reconfigure(look(scheme, dark)) })
  }, [view, theme, scheme, dark])

  return view
}
