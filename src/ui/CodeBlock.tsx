import { json } from '@codemirror/lang-json'
import { python } from '@codemirror/lang-python'
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from 'codemirror'
import { useEffect, useRef, useState } from 'react'
import { Button } from 'react-bootstrap'
import { useCodeView } from './codeView'

const LANGUAGES = {
  json: () => json(),
  python: () => python(),
  text: () => [],
}

interface Props {
  value: string
  language: keyof typeof LANGUAGES
  label: string
  maxHeight?: string
}

export function CodeBlock({ value, language, label, maxHeight = '24rem' }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const view = useCodeView(host, value, () => [
    LANGUAGES[language](),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    EditorState.readOnly.of(true),
    // Wrapped Python reads as other code; it scrolls instead.
    language === 'python' ? [] : EditorView.lineWrapping,
    EditorView.theme({ '&': { maxHeight }, '.cm-scroller': { overflow: 'auto' } }),
    EditorView.contentAttributes.of({ 'aria-label': label }),
  ])

  useEffect(() => {
    if (view && view.state.doc.toString() !== value) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
    }
  }, [view, value])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(null), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => setCopied('Copied'),
      () => setCopied('Copy failed'),
    )

  return (
    <div className="position-relative border rounded small">
      <Button
        size="sm"
        variant="light"
        className="position-absolute top-0 end-0 m-1 border"
        style={{ zIndex: 1 }}
        aria-label={`Copy ${label}`}
        onClick={() => void copy()}
      >
        {copied ?? 'Copy'}
      </Button>
      <div ref={host} />
    </div>
  )
}
