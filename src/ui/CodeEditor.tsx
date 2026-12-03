import { indentWithTab } from '@codemirror/commands'
import { indentUnit } from '@codemirror/language'
import { json } from '@codemirror/lang-json'
import { python } from '@codemirror/lang-python'
import { Compartment, EditorState, Prec } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { basicSetup, EditorView } from 'codemirror'
import { useEffect, useId, useRef, useState } from 'react'
import { useCodeView } from './codeView'

interface Props {
  initialValue: string
  onChange: (value: string) => void
  label: string
  readOnly?: boolean
  language?: keyof typeof LANGUAGES
  className?: string
  // CodeMirror key names, such as Mod-Enter; the keys are read once, the actions on every press.
  shortcuts?: Record<string, () => void>
}

const LANGUAGES = {
  python: () => [python(), indentUnit.of('    ')],
  // Problems are long documents with long strings: wrapped, and scrolled within a fixed height.
  json: () => [
    json(),
    indentUnit.of('  '),
    EditorView.lineWrapping,
    EditorView.theme({ '&': { maxHeight: '28rem' }, '.cm-scroller': { overflow: 'auto' } }),
  ],
}

export function CodeEditor({
  initialValue,
  onChange,
  label,
  readOnly = false,
  language = 'python',
  className,
  shortcuts,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const actions = useRef(shortcuts)
  useEffect(() => {
    actions.current = shortcuts
  })
  const [editable] = useState(() => new Compartment())
  const hintId = useId()

  const view = useCodeView(host, initialValue, () => [
    basicSetup,
    LANGUAGES[language](),
    // Tab indents, so keyboard users leave the editor with Esc, then Tab (CodeMirror's escape hatch).
    keymap.of([indentWithTab]),
    // Above the default keymap, where Mod-Enter inserts a blank line.
    Prec.highest(
      keymap.of(
        Object.keys(shortcuts ?? {}).map((key) => ({
          key,
          run: () => {
            actions.current?.[key]?.()
            return true
          },
        })),
      ),
    ),
    editable.of(EditorState.readOnly.of(readOnly)),
    EditorView.contentAttributes.of({ 'aria-label': label, 'aria-describedby': hintId }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) onChange(update.state.doc.toString())
    }),
  ])

  useEffect(() => {
    view?.dispatch({ effects: editable.reconfigure(EditorState.readOnly.of(readOnly)) })
  }, [view, editable, readOnly])

  return (
    <div className={className}>
      <div ref={host} className="border rounded" />
      <div id={hintId} className="form-text">
        Tab indents. Press Esc, then Tab, to leave the editor.
      </div>
    </div>
  )
}
