import { useId, useRef, useSyncExternalStore } from 'react'
import { Button, Modal } from 'react-bootstrap'

// In the page rather than confirm(), which claude.ai refuses.

interface Asked {
  question: string
  action: string
  open: boolean
  answer: (yes: boolean) => void
}

// Kept once answered, so the dialog keeps its text while it fades out.
let asked: Asked = { question: '', action: '', open: false, answer: () => undefined }
const listeners = new Set<() => void>()
const show = (next: Asked) => {
  asked = next
  listeners.forEach((l) => l())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// One question at a time: another while one is open is answered no.
export function ask(question: string, action: string): Promise<boolean> {
  if (asked.open) return Promise.resolve(false)
  return new Promise((resolve) => {
    const answer = (yes: boolean) => {
      show({ question, action, open: false, answer })
      resolve(yes)
    }
    show({ question, action, open: true, answer })
  })
}

// A question of a page that is left is answered no.
export function dismiss(): void {
  if (asked.open) asked.answer(false)
}

export function AskDialog() {
  const { question, action, open, answer } = useSyncExternalStore(subscribe, () => asked)
  const titleId = useId()
  // Inside the app, so the dialog takes the section's colours.
  const here = useRef<HTMLDivElement>(null)
  return (
    <div ref={here}>
      <Modal
        show={open}
        onHide={() => answer(false)}
        centered
        aria-labelledby={titleId}
        container={here}
      >
        <Modal.Body>
          <h2 className="h6 mb-0" id={titleId}>
            {question}
          </h2>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => answer(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => answer(true)}>
            {action}
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  )
}
