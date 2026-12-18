import { useMemo, useState, type Key, type ReactNode } from 'react'
import { Button } from 'react-bootstrap'
import type { Topic } from '@/content/schema'
import { formatClock, type Attempt, type Grade } from '@/core/attempt'
import { HISTORY_STATUSES, historyEntries, type HistoryEntry } from '@/core/history'
import { filterList, type ItemFilter } from '@/core/problems'
import { quizTopics, type Quiz } from '@/core/quiz'
import { byCreation, type TopicRecord } from '@/core/topics'
import {
  conceptStandings,
  RECENT_RESULTS,
  STRONG_FROM,
  WEAK_BELOW,
  type ConceptStanding,
  type ConceptStatus,
} from '@/core/weakAreas'
import { Filters } from './Filters'
import { formatWhen as when, plural } from './format'
import { EmptyState } from './EmptyState'
import { Link } from './Link'
import { GradeDetails } from './ProblemPage'
import {
  ConceptTags,
  DifficultyTag,
  EntryName,
  PracticeTag,
  ResultScore,
  statusOptions,
  StatusPill,
  TestMarks,
} from './progress'
import type { Route } from './route'
import { practiceDays } from './settings'

const STATUSES = statusOptions(HISTORY_STATUSES)

const CONCEPT_STATUS_LABEL: Record<ConceptStatus, string> = {
  weak: 'Weak',
  developing: 'Developing',
  strong: 'Strong',
  'not-enough-data': 'Not enough data',
}

const hintsText = (n: number) => (n === 0 ? 'No hints' : plural(n, 'hint'))

interface ConceptProps {
  topics: TopicRecord[]
  attempts: Attempt[]
  quizzes: Quiz[]
}

export function ConceptReport({ topics, attempts, quizzes }: ConceptProps) {
  const standings = useMemo(
    () => conceptStandings(byCreation(topics), attempts, quizzes),
    [topics, attempts, quizzes],
  )
  const [days] = useState(practiceDays.load)
  const setting = <Link to={{ page: 'practice' }}>Settings → Practice</Link>
  return (
    <section aria-labelledby="report-title" className="ws-report-page">
      <div>
        <h1 id="report-title" className="h3">
          Concepts
        </h1>
        <p className="text-body-secondary mb-0">
          Each concept's average over its last {RECENT_RESULTS} counted results, coding and quizzes
          apart: under {WEAK_BELOW} is weak, {STRONG_FROM} or more is strong.{' '}
          {days === 0 ? (
            <>The practice window is off in {setting}, so new results all count.</>
          ) : (
            <>
              Practice doesn't count: a grade within {plural(days, 'day')} of opening the problem's
              reference or of its last counted grade, and an answer within {plural(days, 'day')} of
              the question's last quiz, as set in {setting}.
            </>
          )}
        </p>
      </div>
      {standings.length === 0 ? (
        <EmptyState
          title="No counted results yet"
          text="Grade a solution or submit a quiz to see how you do in each concept."
        >
          <Link className="btn btn-primary" to={{ page: 'problems' }}>
            Solve a problem
          </Link>
          <Link className="btn btn-outline-secondary" to={{ page: 'quizzes' }}>
            Build a quiz
          </Link>
        </EmptyState>
      ) : (
        standings.map((topic) => (
          <section key={topic.id} className="ws-panel" aria-label={topic.name}>
            <h2 className="h5 ws-standings-topic">{topic.name}</h2>
            <ul className="ws-problems">
              {topic.concepts.map((concept) => (
                <ConceptRow key={concept.id} concept={concept} />
              ))}
            </ul>
          </section>
        ))
      )}
    </section>
  )
}

function ConceptRow({ concept: { name, coding, quiz } }: { concept: ConceptStanding }) {
  return (
    <li className="ws-problem ws-standing" aria-label={name}>
      <details>
        <summary>
          <span className="ws-standing-line">
            <span className="ws-standing-name">{name}</span>
            {coding && <ConceptStatusPill kind="Coding" standing={coding} />}
            {quiz && <ConceptStatusPill kind="Quiz" standing={quiz} />}
          </span>
        </summary>
        <div className="ws-standing-results">
          {coding && (
            <ResultList
              label="Coding results"
              title="Coding problems"
              results={coding.results}
              keyOf={(r) => r.attempt.id}
            >
              {(r) => (
                <>
                  <Link to={{ page: 'attempt', id: r.attempt.id }}>{r.title}</Link>
                  <span className="ws-when">{when(r.at)}</span>
                </>
              )}
            </ResultList>
          )}
          {quiz && (
            <ResultList
              label="Quiz results"
              title="Quiz questions"
              results={quiz.results}
              keyOf={(_, i) => i}
            >
              {(r) => (
                <>
                  <Link to={{ page: 'quiz', id: r.quiz.id }}>
                    Quiz of {when(r.quiz.started_at)}
                  </Link>
                  <span className="ws-when text-truncate" title={r.text}>
                    {r.text}
                  </span>
                </>
              )}
            </ResultList>
          )}
        </div>
      </details>
    </li>
  )
}

interface ResultListProps<R> {
  label: string
  title: string
  results: R[]
  keyOf: (result: R, index: number) => Key
  children: (result: R) => ReactNode
}

function ResultList<R extends { score: number }>({
  label,
  title,
  results,
  keyOf,
  children,
}: ResultListProps<R>) {
  return (
    <section aria-label={label}>
      <h3 className="h6">{title}</h3>
      <ul className="ws-recent">
        {results.map((r, i) => (
          <li key={keyOf(r, i)}>
            {children(r)}
            <ResultScore score={r.score} />
          </li>
        ))}
      </ul>
    </section>
  )
}

interface PillProps {
  kind: string
  standing: { status: ConceptStatus; average: number }
}

function ConceptStatusPill({ kind, standing: { status, average } }: PillProps) {
  return (
    <span className="ws-status" data-status={status}>
      {kind}: {CONCEPT_STATUS_LABEL[status]}
      {status !== 'not-enough-data' && (
        <>
          , <span className="visually-hidden">average </span>
          {average}
        </>
      )}
    </span>
  )
}

interface CodingProps {
  topics: Topic[]
  attempts: Attempt[]
  filter: ItemFilter
  onFilter: (filter: ItemFilter) => void
}

export function CodingReport({ topics, attempts, filter: asked, onFilter: change }: CodingProps) {
  const entries = useMemo(() => historyEntries(topics, attempts), [topics, attempts])
  const { filter, shown, onFilter } = filterList(asked, entries, HISTORY_STATUSES, change)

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
            onFilter={onFilter}
            shown={shown.length}
            noun="graded attempt"
          />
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
    <li className="ws-problem" aria-label={`${title}, ${at}`}>
      <EntryName
        to={{ page: 'attempt', id: attempt.id }}
        title={title}
        topic={topic.name}
        concepts={concepts}
      />
      <DifficultyTag level={difficulty} />
      <TestMarks grade={grade} />
      <span className="ws-last-score">
        <span className="visually-hidden">Score </span>
        {grade.score}
      </span>
      <StatusPill status={status} />
      <span className="ws-history-facts">
        {grade.practice && <PracticeTag />}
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
          {grade.practice && (
            <p className="text-body-secondary small mt-2 mb-0">
              Practice: graded soon after opening the reference solution or after a counted grade,
              so it doesn't count toward the concept status.
            </p>
          )}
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
            {back.page === 'reports' && back.section === 'concepts'
              ? 'Back to concepts'
              : 'Back to graded attempts'}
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
