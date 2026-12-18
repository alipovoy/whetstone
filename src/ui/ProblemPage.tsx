import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { Alert, Badge, Button, ListGroup } from 'react-bootstrap'
import {
  earnsConcepts,
  gradeAttempt,
  isPractice,
  openAttempt,
  passedCount,
  remainingMs,
  startAttempt,
  type Attempt,
  type Grade,
} from '@/core/attempt'
import { problemStatus } from '@/core/problems'
import { failureText, hintCap, MAX_HINTS } from '@/core/scoring'
import type { Problem, Topic } from '@/content/schema'
import type { Runner } from '@/runner/pyodide'
import {
  type RunnerStatus,
  type RunResult,
  type TestCaseResult,
  type TestResult,
} from '@/runner/types'
import { CodeEditor } from './lazyCode'
import { Countdown } from './Countdown'
import { Icon } from './icons'
import { Link } from './Link'
import { preference } from './preference'
import { conceptsHidden, PracticeTag, practiceDays, StatusPill, TestMarks } from './progress'
import { useHold, type Route } from './route'
import { SplitView } from './SplitView'
import { Statement } from './Statement'

type Outcome =
  | { kind: 'run'; result: RunResult }
  | { kind: 'tests'; result: TestResult }
  | { kind: 'failed'; error: string }

interface Props {
  topic: Topic
  problem: Problem
  // Without an attempt, a new one starts.
  initial?: Attempt
  // The latest graded attempt: its score shows, and the reference solution with it.
  last?: Attempt
  // A saved attempt solved the problem or opened a hint, so hidden concepts show.
  conceptsEarned: boolean
  // Saved attempts, which decide whether a grade is practice.
  attempts: Attempt[]
  runner: Runner
  onSave: (attempt: Attempt) => void
  back: Route
}

// Hidden-tab time is not counted; a longer gap between ticks means the page was asleep.
const TICK_MS = 1000
const MAX_TICK_MS = 2 * TICK_MS

const resultsShown = preference(
  'whetstone.results',
  (stored) => stored !== 'collapsed',
  (shown) => (shown ? 'shown' : 'collapsed'),
)

// Hints, grades, new attempts and opening the reference are saved at once; code once typing
// pauses, and at least every 10 s while it goes on; the clock with them, and when the page is
// hidden or left. claude.ai's storage is remote, so nothing is saved on a timer alone.
const SAVE_PAUSE_MS = 2000
const SAVE_TYPING_MS = 10_000

function useSave(attempt: Attempt, initial: Attempt | undefined, onSave: (a: Attempt) => void) {
  const saved = useRef(initial)
  const latest = useRef(attempt)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // When the first code not yet saved was typed.
  const typedAt = useRef<number>(undefined)
  const flush = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = undefined
    typedAt.current = undefined
    if (saved.current === latest.current) return
    saved.current = latest.current
    onSave(latest.current)
  }, [onSave])

  useEffect(() => {
    const previous = latest.current
    latest.current = attempt
    const before = saved.current
    if (
      before?.id !== attempt.id ||
      before.hints_used !== attempt.hints_used ||
      before.grade !== attempt.grade ||
      before.reference_opened_at !== attempt.reference_opened_at
    )
      flush()
    else if (previous.code !== attempt.code) {
      const now = Date.now()
      typedAt.current ??= now
      clearTimeout(timer.current)
      const wait = Math.min(SAVE_PAUSE_MS, typedAt.current + SAVE_TYPING_MS - now)
      timer.current = setTimeout(flush, Math.max(0, wait))
    }
  }, [attempt, flush])

  useEffect(() => {
    const hidden = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      flush()
    }
  }, [flush])
}

// Only the toggle saves it: a new result opens the panel for this problem alone.
function useResultsShown() {
  const [shown, setShown] = useState(() => resultsShown.load() ?? true)
  const toggle = () => {
    resultsShown.save(!shown)
    setShown(!shown)
  }
  return { shown, toggle, show: () => setShown(true) }
}

export function ProblemPage({
  topic,
  problem,
  initial,
  last,
  conceptsEarned,
  attempts,
  runner,
  onSave,
  back,
}: Props) {
  const [attempt, setAttempt] = useState(
    () =>
      initial ??
      startAttempt(crypto.randomUUID(), topic.id, problem, problem.starter_code, Date.now()),
  )
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const results = useResultsShown()
  const [hideConcepts] = useState(() => conceptsHidden.load() ?? false)
  const resultsId = useId()
  const wording = problem.wordings[0]
  const open = !attempt.grade
  const hintsShown = open ? attempt.hints_used : 0

  // Id and time are taken outside the updater, which React may run more than once.
  const change = (update: (a: Attempt, now: number) => Attempt) => {
    const now = Date.now()
    const nextId = crypto.randomUUID()
    setAttempt((a) => ({ ...update(openAttempt(a, problem, nextId, now), now), updated_at: now }))
  }
  const [referenceOpen, setReferenceOpen] = useState(false)
  // Recorded on the attempt shown, graded or not, without starting a new one.
  const openReference = () => {
    const now = Date.now()
    setAttempt((a) => ({ ...a, reference_opened_at: now, updated_at: now }))
  }

  useSave(attempt, initial, onSave)
  useHold(busy)
  useEffect(() => runner.warmUp(problem.tests), [runner, problem.tests])

  useEffect(() => {
    if (!open) return
    let before = Date.now()
    const timer = setInterval(() => {
      const now = Date.now()
      const delta = Math.min(now - before, MAX_TICK_MS)
      before = now
      if (document.visibilityState !== 'visible') return
      setAttempt((a) => (a.grade ? a : { ...a, elapsed_ms: a.elapsed_ms + delta, updated_at: now }))
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [open])

  async function act(job: () => Promise<void>) {
    setBusy(true)
    setOutcome(null)
    try {
      await job()
    } finally {
      setBusy(false)
      results.show()
    }
  }

  const run = () =>
    act(async () =>
      setOutcome({ kind: 'run', result: await runner.run(attempt.code, problem.tests) }),
    )
  const runTests = () =>
    act(async () =>
      setOutcome({
        kind: 'tests',
        result: await runner.test(attempt.code, problem.tests, problem.visible_tests),
      }),
    )
  const grade = () =>
    act(async () => {
      const result = await runner.test(attempt.code, problem.tests, [])
      // Python failing to start is not the solution's fault, so the attempt stays open.
      if (!result.ran) {
        setOutcome({ kind: 'failed', error: result.error })
        return
      }
      const error = testsProblem(result)
      change((a, now) => {
        // A reference left open since an earlier attempt is still in view.
        const seen = referenceOpen ? { ...a, reference_opened_at: now } : a
        const practice = isPractice(attempts, seen, practiceDays.load(), now)
        return gradeAttempt(
          seen,
          topic,
          problem,
          { tests: result.tests, error, loaded: !error, practice },
          now,
        )
      })
    })

  // A graded attempt is graded again only once its code changes, which starts a new attempt.
  const gradable = !busy && open
  // A shortcut does nothing while its button is disabled.
  const when = (enabled: boolean, job: () => void) => () => {
    if (enabled) job()
  }

  const status = problemStatus(attempt, attempt)

  const statement = (
    <Statement
      topic={topic}
      problem={problem}
      wording={wording}
      hideConcepts={hideConcepts && !(conceptsEarned || earnsConcepts(attempt))}
    >
      <Hints
        hints={problem.hints.slice(0, hintsShown)}
        onMore={
          hintsShown < MAX_HINTS
            ? () => change((a) => ({ ...a, hints_used: a.hints_used + 1 }))
            : undefined
        }
        nextCap={hintCap(hintsShown + 1)}
        disabled={busy}
      />
      {last && (
        <details
          className="ws-reference"
          onToggle={(e) => {
            setReferenceOpen(e.currentTarget.open)
            if (e.currentTarget.open) openReference()
          }}
        >
          <summary>Reference solution</summary>
          <pre>{problem.reference_solution}</pre>
        </details>
      )}
    </Statement>
  )

  const editor = (
    <div className="ws-code">
      <div className="ws-code-bar">
        <StatusPill status={status} />
        {open && <span className="ws-cap">Max score {hintCap(hintsShown)}</span>}
        {open && <Countdown ms={remainingMs(attempt)} />}
        <span className="ms-auto">
          <RuntimeStatus runner={runner} />
        </span>
      </div>
      <CodeEditor
        className="ws-code-editor"
        initialValue={attempt.code}
        onChange={(code) => change((a) => ({ ...a, code }))}
        label="Solution code"
        readOnly={busy}
        shortcuts={{
          [TESTS_KEY.code]: when(!busy, runTests),
          [GRADE_KEY.code]: when(gradable, grade),
        }}
      />
      <div className="ws-code-actions">
        <Button variant="outline-secondary" onClick={run} disabled={busy}>
          Run
        </Button>
        <Button
          variant="outline-primary"
          onClick={runTests}
          disabled={busy}
          aria-keyshortcuts={TESTS_KEY.aria}
        >
          Run tests <KeyHint keys={TESTS_KEY} />
        </Button>
        <Button
          variant="primary"
          onClick={grade}
          disabled={!gradable}
          aria-keyshortcuts={GRADE_KEY.aria}
        >
          Grade <KeyHint keys={GRADE_KEY} />
        </Button>
        {busy && (
          <span role="status" className="text-body-secondary">
            Running…
          </span>
        )}
        {!open && (
          <Link className="btn btn-outline-secondary ms-auto" to={back}>
            Back to problems
          </Link>
        )}
      </div>
      {(outcome || last?.grade) && (
        <div className="ws-results">
          <button
            type="button"
            className="ws-results-head"
            aria-expanded={results.shown}
            aria-controls={resultsId}
            onClick={results.toggle}
          >
            <Icon name={results.shown ? 'chevron-down' : 'chevron-up'} />
            <span className="ws-results-title">Results</span>
            <span className="ws-results-summary">
              {[outcome && outcomeSummary(outcome), last?.grade && `Score ${last.grade.score}`]
                .filter(Boolean)
                .join(', ')}
            </span>
          </button>
          <div id={resultsId} className="ws-results-body" hidden={!results.shown}>
            {outcome && <OutcomeView outcome={outcome} visible={problem.visible_tests} />}
            {last?.grade && <GradeView grade={last.grade} />}
          </div>
        </div>
      )}
    </div>
  )

  return (
    <SplitView
      left={{ label: 'Problem', content: statement }}
      right={{ label: 'Code', content: editor }}
    />
  )
}

// CodeMirror's Mod is Command on Apple devices.
const MAC = /Mac|iPhone|iPad|iPod/.test(navigator.platform)
const shortcut = (shift: boolean) => ({
  code: shift ? 'Mod-Shift-Enter' : 'Mod-Enter',
  aria: `${MAC ? 'Meta' : 'Control'}+${shift ? 'Shift+' : ''}Enter`,
  shown: MAC ? `${shift ? '⇧' : ''}⌘↵` : `Ctrl+${shift ? 'Shift+' : ''}Enter`,
})
const TESTS_KEY = shortcut(false)
const GRADE_KEY = shortcut(true)

// Its name is given by aria-keyshortcuts, not read out with the button's.
function KeyHint({ keys }: { keys: { shown: string } }) {
  return (
    <kbd className="ws-key" aria-hidden="true">
      {keys.shown}
    </kbd>
  )
}

interface HintsProps {
  hints: string[]
  onMore?: () => void
  nextCap: number
  disabled: boolean
}

function Hints({ hints, onMore, nextCap, disabled }: HintsProps) {
  return (
    <section aria-label="Hints" aria-live="polite">
      {hints.map((hint, i) => (
        <p key={i} className="ws-hint">
          <strong>Hint {i + 1}.</strong> {hint}
        </p>
      ))}
      {onMore && (
        <Button variant="outline-secondary" size="sm" onClick={onMore} disabled={disabled}>
          Show hint {hints.length + 1} (max score {nextCap})
        </Button>
      )}
    </section>
  )
}

function testsProblem(result: TestResult): string | undefined {
  if (!result.ran) return result.error
  return (
    result.error ?? result.loadError ?? (result.testsError && failureText(result.testsError, true))
  )
}

function outcomeSummary(outcome: Outcome): string {
  if (outcome.kind === 'failed') return 'Grading could not start'
  if (outcome.kind === 'run') {
    const { error } = outcome.result
    const stdout = outcome.result.ran && outcome.result.stdout
    return error ? 'Run failed' : stdout ? 'Output' : 'No output'
  }
  const { result } = outcome
  if (!result.ran || testsProblem(result)) return 'Tests could not run'
  return `Tests ${passedCount(result.tests)} of ${result.tests.length} passed`
}

function OutcomeView({ outcome, visible }: { outcome: Outcome; visible: string[] }) {
  if (outcome.kind === 'failed') {
    return <ErrorText>{outcome.error}</ErrorText>
  }
  if (outcome.kind === 'run') {
    const { error } = outcome.result
    const stdout = outcome.result.ran && outcome.result.stdout
    return (
      <section aria-label="Output">
        {stdout && <pre className="bg-body-tertiary p-2 rounded">{stdout}</pre>}
        {error && <ErrorText>{error}</ErrorText>}
        {!stdout && !error && <p className="text-body-secondary">No output.</p>}
      </section>
    )
  }

  const { result } = outcome
  const problemText = testsProblem(result)
  return (
    <section aria-label="Test results">
      {problemText && <ErrorText>{problemText}</ErrorText>}
      {result.ran && !problemText && <TestList tests={result.tests} visible={visible} />}
    </section>
  )
}

function GradeView({ grade }: { grade: Grade }) {
  return (
    <section aria-label="Grade">
      <div className="ws-grade-head">
        <h2 className="h4">Score: {grade.score} / 100</h2>
        <TestMarks grade={grade} />
        {grade.practice && <PracticeTag />}
      </div>
      <GradeDetails grade={grade} />
    </section>
  )
}

export function GradeDetails({ grade }: { grade: Grade }) {
  return (
    <>
      {grade.hint_cap < grade.code_score && (
        <p className="text-body-secondary">
          Tests earned {grade.code_score}; hints capped the score at {grade.hint_cap}.
        </p>
      )}
      {grade.error && <ErrorText>{grade.error}</ErrorText>}
      {!grade.error && <TestList tests={grade.tests} visible={grade.asked.visible_tests} />}
    </>
  )
}

function TestList({ tests, visible }: { tests: TestCaseResult[]; visible: string[] }) {
  const passed = passedCount(tests)
  return (
    <>
      <p>
        {passed} of {tests.length} tests passed
      </p>
      <ListGroup>
        {tests.map((test) => {
          const hidden = !visible.includes(test.name)
          return (
            <ListGroup.Item key={test.name} variant={test.passed ? 'success' : 'danger'}>
              <div>
                {test.passed ? '✓' : '✗'} {hidden ? 'Hidden test' : test.name}
                {!hidden && test.doc && <span className="text-body-secondary"> — {test.doc}</span>}
              </div>
              {test.message && (
                <pre className="mb-0 small">{failureText(test.message, hidden)}</pre>
              )}
              {!hidden && test.stdout && <pre className="mb-0 small">{test.stdout}</pre>}
            </ListGroup.Item>
          )
        })}
      </ListGroup>
    </>
  )
}

const STATUS: Record<RunnerStatus['state'], { bg: string; label: string }> = {
  idle: { bg: 'secondary', label: 'Python not loaded' },
  loading: { bg: 'warning', label: 'Preparing Python' },
  ready: { bg: 'success', label: 'Python is ready' },
  failed: { bg: 'danger', label: 'Python stopped' },
}

function RuntimeStatus({ runner }: { runner: Runner }) {
  const status = useSyncExternalStore(runner.subscribe, runner.status)
  const { bg, label } = STATUS[status.state]
  const detail = status.detail && status.state !== 'ready' ? `${label}: ${status.detail}` : label
  return (
    <Badge bg={bg} text={bg === 'warning' ? 'dark' : undefined} role="status" title={detail}>
      {label}
    </Badge>
  )
}

function ErrorText({ children }: { children: ReactNode }) {
  return (
    <Alert variant="danger">
      <pre className="mb-0">{children}</pre>
    </Alert>
  )
}
