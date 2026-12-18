import type { ReactNode } from 'react'
import type { QuestionType } from '@/content/schema'
import { passedCount, type Grade } from '@/core/attempt'
import { DEFAULT_PRACTICE_DAYS, PRACTICE_DAY_CHOICES, type PracticeDays } from '@/core/practice'
import type { ProblemStatus } from '@/core/problems'
import { SOLVED_SCORE } from '@/core/scoring'
import { Link } from './Link'
import { preference } from './preference'
import type { Route } from './route'

const STATUS_LABEL: Record<ProblemStatus, string> = {
  new: 'New',
  'in-progress': 'In progress',
  solved: 'Solved',
  'needs-work': 'Needs work',
}

const STATUS_OPTION: Record<ProblemStatus, string> = {
  ...STATUS_LABEL,
  solved: `Solved (score ${SOLVED_SCORE} or more)`,
  'needs-work': `Needs work (score under ${SOLVED_SCORE})`,
}

export const TYPE_LABEL: Record<QuestionType, string> = {
  single: 'Single choice',
  multiple: 'Multiple choice',
}

export const statusOptions = (statuses: readonly ProblemStatus[]) =>
  statuses.map((value) => ({ value, label: STATUS_OPTION[value] }))

// A row's title, linked, over its topic and concepts.
export function EntryName({
  to,
  title,
  topic,
  concepts,
  children,
}: {
  to: Route
  title: string
  topic: string
  concepts?: { name: string }[]
  children?: ReactNode
}) {
  return (
    <div className="ws-problem-name">
      <Link to={to}>{title}</Link>
      <div className="ws-problem-meta">
        <span>{topic}</span>
        {concepts && <ConceptTags names={concepts.map((c) => c.name)} />}
      </div>
      {children}
    </div>
  )
}

export const conceptsHidden = preference(
  'whetstone.concepts',
  (stored) => stored === 'hidden',
  (hidden) => (hidden ? 'hidden' : 'shown'),
)

const practiceDaysStored = preference(
  'whetstone.practice-days',
  (stored) => PRACTICE_DAY_CHOICES.find((d) => String(d) === stored),
  String,
)

// Read when a result is decided, so a change applies from then on.
export const practiceDays = {
  load: (): PracticeDays => practiceDaysStored.load() ?? DEFAULT_PRACTICE_DAYS,
  save: practiceDaysStored.save,
}

export function ConceptTags({ names }: { names: string[] }) {
  return (
    <ul className="ws-concept-tags" aria-label="Concepts">
      {/* A concept gone from its topic shows by its id, which may be another's name. */}
      {names.map((name, i) => (
        <li key={i}>{name}</li>
      ))}
    </ul>
  )
}

export function DifficultyTag({ level, className }: { level: string; className?: string }) {
  return (
    <span className={className ? `ws-difficulty ${className}` : 'ws-difficulty'} data-level={level}>
      {level}
    </span>
  )
}

export function StatusPill({ status }: { status: ProblemStatus }) {
  return (
    <span className="ws-status" data-status={status}>
      {STATUS_LABEL[status]}
    </span>
  )
}

export const PracticeTag = () => <span className="ws-tag ws-practice">Practice</span>

export function TestMarks({ grade }: { grade?: Grade }) {
  if (!grade) return <span className="ws-marks" />
  if (grade.tests.length === 0)
    return <span className="ws-marks text-body-secondary">No tests ran</span>
  const passed = passedCount(grade.tests)
  const label = `${passed} of ${grade.tests.length} tests passed`
  return (
    <span className="ws-marks" role="img" aria-label={label} title={label}>
      {grade.tests.map((t, i) => (
        <i key={i} data-passed={t.passed} />
      ))}
    </span>
  )
}
