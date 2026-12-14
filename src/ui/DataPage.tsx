import { useState } from 'react'
import { Alert, Button, Form, Table } from 'react-bootstrap'
import {
  backupText,
  leaveOut,
  planImport,
  problemsToCheck,
  type ImportPlan,
  type Incoming,
  type Saved,
  type ToCheck,
} from '@/core/backup'
import { errorText } from '@/core/errors'
import { outdatedWork, type WorkIds } from '@/core/history'
import { topicFromFile, type TopicRecord } from '@/core/topics'
import { checkProblem, type Check } from './check'
import { plural, workCount } from './format'
import { useHold } from './route'
import { appearance } from './theme'
import { ask } from './Ask'
import { saveFile } from './saveFile'

interface Props {
  saved: Saved
  runner: Check
  onImport: (plan: ImportPlan) => void
  // The history listed in erased goes with the reset.
  onReset: (builtIns: TopicRecord[], erased: WorkIds) => void
}

interface Preview {
  text: string
  plan: ImportPlan
  failed: (ToCheck & { errors: string[] })[]
}

const STORES = [
  { key: 'topics', label: 'Topics', noun: 'topic', nouns: 'topics' },
  { key: 'attempts', label: 'Attempts', noun: 'attempt', nouns: 'attempts' },
  { key: 'quizzes', label: 'Quizzes', noun: 'quiz', nouns: 'quizzes' },
] as const

const count = ({ added, updated }: Incoming<unknown>) => added.length + updated.length

export function DataPage({ saved, runner, onImport, onReset }: Props) {
  const [progress, setProgress] = useState<string | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  // A new input forgets the file chosen.
  const [input, setInput] = useState(0)
  useHold(progress !== null)

  function exportFile() {
    setExportError(null)
    saveFile(backupText(saved, appearance()), `whetstone-${day(Date.now())}.json`).catch(
      (error: unknown) => setExportError(errorText(error)),
    )
  }

  // The same file can be chosen again.
  function fail(text: string) {
    setMessage({ ok: false, text })
    setInput((n) => n + 1)
  }

  async function read(file: File) {
    setPreview(null)
    setMessage(null)
    try {
      const text = await file.text()
      const plan = planImport(text, saved)
      if ('error' in plan) return fail(plan.error)
      const toCheck = problemsToCheck(plan, saved.topics)
      const failed: Preview['failed'] = []
      for (const [i, item] of toCheck.entries()) {
        setProgress(`Checking problem ${i + 1} of ${toCheck.length} in Python…`)
        const errors = await checkProblem(runner, item.problem)
        if (errors.length) failed.push({ ...item, errors })
      }
      setPreview({ text, plan: leaveOut(plan, failed, saved.topics), failed })
    } catch (error) {
      fail(errorText(error))
    } finally {
      setProgress(null)
    }
  }

  const restyles = (plan: ImportPlan) => {
    const current = appearance()
    return plan.appearance.theme !== current.theme || plan.appearance.scheme !== current.scheme
  }

  function close() {
    setPreview(null)
    setInput((n) => n + 1)
  }

  // Planned again: a quiz may have been submitted while the problems were checked.
  function importFile({ text, failed }: Preview) {
    const plan = planImport(text, saved)
    if ('error' in plan) return
    onImport(leaveOut(plan, failed, saved.topics))
    const counts = STORES.map(({ key, noun, nouns }) => plural(count(plan[key]), noun, nouns))
    close()
    setMessage({ ok: true, text: `Imported ${counts.join(', ')}.` })
  }

  return (
    <section aria-labelledby="data-page-title" className="d-grid gap-3">
      <h1 id="data-page-title" className="h3">
        Your data
      </h1>
      <section className="ws-panel p-4" aria-labelledby="export-title">
        <h2 id="export-title" className="h5">
          Export
        </h2>
        <p className="text-body-secondary">
          Saves {plural(saved.topics.length, 'topic')}, {plural(saved.attempts.length, 'attempt')},{' '}
          {plural(saved.quizzes.length, 'quiz', 'quizzes')}, the theme and the color scheme to a
          file.
        </p>
        <Button onClick={exportFile}>Export to a file</Button>
        {exportError && (
          <Alert variant="danger" className="mt-3 mb-0">
            {exportError}
          </Alert>
        )}
      </section>
      <section className="ws-panel p-4" aria-labelledby="import-title">
        <h2 id="import-title" className="h5">
          Import
        </h2>
        <p className="text-body-secondary">
          Adds what an exported file holds. A saved topic, attempt or quiz is replaced only by a
          newer copy. Problems new to this browser are run in Python first, and those that fail are
          left out.
        </p>
        <Form.Group controlId="import-file">
          <Form.Label>Exported file</Form.Label>
          <Form.Control
            key={input}
            type="file"
            accept=".json,application/json"
            disabled={progress !== null}
            onChange={(event) => {
              const file = (event.target as HTMLInputElement).files?.[0]
              if (file) void read(file)
            }}
          />
        </Form.Group>
        {progress && <p className="mt-3 mb-0">{progress}</p>}
        {message && (
          <Alert variant={message.ok ? 'success' : 'danger'} className="mt-3 mb-0">
            {message.text}
          </Alert>
        )}
        {preview && (
          <div className="mt-3">
            <Table size="sm" aria-label="What the file brings">
              <thead>
                <tr>
                  <th scope="col" />
                  <th scope="col">Added</th>
                  <th scope="col">Updated</th>
                  <th scope="col">Skipped</th>
                </tr>
              </thead>
              <tbody>
                {STORES.map(({ key, label }) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    <td>{preview.plan[key].added.length}</td>
                    <td>{preview.plan[key].updated.length}</td>
                    <td>{preview.plan[key].skipped}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <p className="text-body-secondary small">
              Skipped: saved here already, as they are or newer, or not readable by this version.
            </p>
            {preview.failed.length > 0 && (
              <>
                <h3 className="h6">Left out: these problems fail their check</h3>
                <ul>
                  {preview.failed.map(({ topic, problem, errors }) => (
                    <li key={`${topic.id}/${problem.id}`}>
                      {problem.wordings[0].title} in {topic.name}: {errors.join('; ')}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {restyles(preview.plan) && (
              <p>The theme and the color scheme are set as in the file.</p>
            )}
            {STORES.some(({ key }) => count(preview.plan[key]) > 0) || restyles(preview.plan) ? (
              <div className="d-flex gap-2">
                <Button onClick={() => importFile(preview)}>Import</Button>
                <Button variant="outline-secondary" onClick={close}>
                  Cancel
                </Button>
              </div>
            ) : (
              <p className="mb-0">Nothing to import: everything in the file is here already.</p>
            )}
          </div>
        )}
      </section>
      <ResetPanel saved={saved} onReset={onReset} />
    </section>
  )
}

function ResetPanel({ saved, onReset }: Pick<Props, 'saved' | 'onReset'>) {
  const [erase, setErase] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  async function reset() {
    setResult(null)
    try {
      const { builtInTopics } = await import('@/content')
      const now = Date.now()
      const builtIns = builtInTopics.map((file) => topicFromFile(file, now))
      const { attempts, quizzes } = saved
      const ids = <T extends { id: string }>(records: T[]) => records.map((r) => r.id)
      const erased = erase
        ? { attempts: ids(attempts), quizzes: ids(quizzes) }
        : outdatedWork(builtIns, attempts, quizzes)
      const are = (n: number) => (n === 1 ? 'is' : 'are')
      const keptAttempts = attempts.length - erased.attempts.length
      const keptQuizzes = quizzes.length - erased.quizzes.length
      const keptCount = keptAttempts + keptQuizzes
      const kept = keptCount
        ? ` ${workCount(keptAttempts, keptQuizzes)} ${are(keptCount)} kept.`
        : ''
      const goneCount = erased.attempts.length + erased.quizzes.length
      const why = erase ? '' : ' made for older built-in topics'
      const gone = goneCount
        ? ` ${workCount(erased.attempts.length, erased.quizzes.length)}${why} ${are(goneCount)} erased.`
        : ''
      const question = `Replace ${plural(saved.topics.length, 'topic')}, your own included, with the ${plural(builtIns.length, 'built-in topic')}?${kept}${gone}`
      if (!(await ask(question, 'Reset'))) return
      onReset(builtIns, erased)
      setResult({
        ok: true,
        text: erase
          ? 'Reset to the built-in topics; history erased.'
          : 'Reset to the built-in topics.',
      })
    } catch (error) {
      setResult({ ok: false, text: errorText(error) })
    }
  }

  return (
    <section className="ws-panel p-4" aria-labelledby="reset-title">
      <h2 id="reset-title" className="h5">
        Reset
      </h2>
      <p className="text-body-secondary">
        Replaces every topic, your own included, with the built-in set. Export first to keep a copy.
        Kept history stays readable in Reports.
      </p>
      <Form.Check
        id="reset-erase"
        label="Also erase history: attempts and quizzes"
        checked={erase}
        onChange={(event) => {
          setErase(event.target.checked)
          setResult(null)
        }}
        className="mb-3"
      />
      <Button variant="outline-danger" onClick={() => void reset()}>
        Reset
      </Button>
      {result && (
        <Alert variant={result.ok ? 'success' : 'danger'} className="mt-3 mb-0">
          {result.text}
        </Alert>
      )}
    </section>
  )
}

// The local date, as a file name sorts it.
function day(ms: number): string {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}
