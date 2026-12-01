import { useMemo } from 'react'
import { Button } from 'react-bootstrap'
import type { Topic } from '@/content/schema'
import { formatClock, type Attempt, type Grade } from '@/core/attempt'
import { HISTORY_STATUSES, historyEntries, type HistoryEntry } from '@/core/history'
import { applicableFilter, filterEntries, type ItemFilter } from '@/core/problems'
import { quizTopics, type Quiz } from '@/core/quiz'
import { Filters } from './Filters'
import { formatWhen as when, plural } from './format'
import { EmptyState } from './EmptyState'
import { Link } from './Link'
import { GradeDetails } from './ProblemPage'
import { ConceptTags, DifficultyTag, statusOptions, StatusPill, TestMarks } from './progress'
import type { Route } from './route'

const STATUSES = statusOptions(HISTORY_STATUSES)

const hintsText = (n: number) => (n === 0 ? 'No hints' : plural(n, 'hint'))
const attemptsText = (n: number) => plural(n, 'graded attempt')

interface CodingProps {
  topics: Topic[]
  attempts: Attempt[]
  filter: ItemFilter
  onFilter: (filter: ItemFilter) => void
}

export function CodingReport({ topics, attempts, filter: asked, onFilter }: CodingProps) {
  const entries = useMemo(() => historyEntries(topics, attempts), [topics, attempts])
  const filter = applicableFilter(asked, entries, HISTORY_STATUSES)
  const shown = filterEntries(entries, filter)
  const filtered = Object.values(filter).some(Boolean)

  return (
    <section aria-labelledby="report-title" className="ws-report-page">
      <h1 id="report-title" className="h3 mb-0">
        Coding problems
      </h1>
      {entries.length === 0 ? (
        <EmptyState title="No graded attempts yet" text="Every solution you grade is kept here.">
          <Link className="btn btn-primary" to={{ page: 'problems' }}>
            Solve a problem
          </Link>
        </EmptyState>
      ) : (
        <>
          <Filters
            entries={entries}
            statuses={STATUSES}
            filter={filter}
            onFilter={(f) => onFilter(applicableFilter(f, entries, HISTORY_STATUSES))}
          >
            <p className="ws-count" aria-live="polite">
              {filtered
                ? `${shown.length} of ${attemptsText(entries.length)}`
                : attemptsText(entries.length)}
            </p>
            <Button
              variant="link"
              className="ms-auto"
              disabled={!filtered}
              onClick={() => onFilter({})}
            >
              Clear filters
            </Button>
          </Filters>
          <section className="ws-panel" aria-label="Graded attempts">
            {shown.length === 0 ? (
              <EmptyState
                bare
                title="No graded attempts match these filters"
                text="Widen the search or clear the filters."
              >
                <Button variant="outline-secondary" onClick={() => onFilter({})}>
                  Clear filters
                </Button>
              </EmptyState>
            ) : (
              <ul className="ws-problems">
                {shown.map((e) => (
                  <HistoryRow key={e.attempt.id} entry={e} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  )
}

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const { attempt, grade, title, concepts, topic, difficulty, status } = entry
  const at = when(grade.at)
  return (
    <li className="ws-problem ws-history" aria-label={`${title}, ${at}`}>
      <div className="ws-problem-name">
        <Link to={{ page: 'attempt', id: attempt.id }}>{title}</Link>
        <div className="ws-problem-meta">
          <span>{topic.name}</span>
          <ConceptTags names={concepts.map((c) => c.name)} />
        </div>
      </div>
      <DifficultyTag level={difficulty} />
      <TestMarks grade={grade} />
      <span className="ws-last-score">
        <span className="visually-hidden">Score </span>
        {grade.score}
      </span>
      <StatusPill status={status} />
      <span className="ws-history-facts">
        <span>{at}</span>
        <span>
          {hintsText(attempt.hints_used)}, {formatClock(attempt.elapsed_ms)}
        </span>
      </span>
    </li>
  )
}

interface AttemptProps {
  attempt: Attempt & { grade: Grade }
  // The problem to open, while it is still served.
  problem?: Route
  back: Route
}

export function AttemptReport({ attempt, problem, back }: AttemptProps) {
  const { grade } = attempt
  const { asked } = grade
  return (
    <section aria-labelledby="attempt-title" className="ws-report-page">
      <div className="ws-panel ws-report-head">
        <div>
          <h1 id="attempt-title" className="h3">
            {asked.wording.title}
          </h1>
          <p className="text-body-secondary mb-0">
            <DifficultyTag level={asked.difficulty} className="me-2" />
            {asked.topic_name}, graded {when(grade.at)}
          </p>
          <ConceptTags names={asked.concepts.map((c) => c.name)} />
        </div>
        <p className="ws-report-score">
          <span className="text-body-secondary">Score </span>
          <strong>{grade.score}</strong>
        </p>
        <dl className="ws-report-facts">
          <div>
            <dt>Tests</dt>
            <dd>
              <TestMarks grade={grade} />
            </dd>
          </div>
          <div>
            <dt>Hints used</dt>
            <dd>{attempt.hints_used}</dd>
          </div>
          <div>
            <dt>Time used</dt>
            <dd>
              {formatClock(attempt.elapsed_ms)} of {formatClock(attempt.limit_ms)}
            </dd>
          </div>
        </dl>
        <div className="d-flex flex-wrap gap-2">
          {problem && (
            <Link className="btn btn-primary" to={problem}>
              Open the problem
            </Link>
          )}
          <Link className="btn btn-outline-secondary" to={back}>
            Back to graded attempts
          </Link>
        </div>
      </div>
      <section className="ws-panel ws-attempt-part" aria-label="Code">
        <h2 className="h5">Code</h2>
        <pre className="ws-attempt-code">{attempt.code}</pre>
      </section>
      <section className="ws-panel ws-attempt-part" aria-label="Test results">
        <h2 className="h5">Test results</h2>
        <GradeDetails grade={grade} />
      </section>
    </section>
  )
}

export function QuizReport({ quizzes }: { quizzes: Quiz[] }) {
  const past = quizzes.filter((q) => q.result).toSorted((a, b) => b.started_at - a.started_at)
  return (
    <section aria-labelledby="report-title" className="ws-report-page">
      <h1 id="report-title" className="h3 mb-0">
        Quizzes
      </h1>
      {past.length === 0 ? (
        <EmptyState title="No quizzes taken yet" text="Every quiz you submit is kept here.">
          <Link className="btn btn-primary" to={{ page: 'quizzes' }}>
            Build a quiz
          </Link>
        </EmptyState>
      ) : (
        <section className="ws-panel" aria-label="Past quizzes">
          <ul className="ws-problems">
            {past.map((quiz) => {
              const at = when(quiz.started_at)
              const topics = quizTopics(quiz)
              return (
                <li key={quiz.id} className="ws-problem ws-past-quiz" aria-label={at}>
                  <div className="ws-problem-name">
                    <Link to={{ page: 'quiz', id: quiz.id }} aria-label={`Open quiz of ${at}`}>
                      {at}
                    </Link>
                    <span>
                      {topics}, {plural(quiz.questions.length, 'question')}
                    </span>
                  </div>
                  <span className="ws-last-score">
                    <span className="visually-hidden">Score </span>
                    {quiz.result?.score}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </section>
  )
}
