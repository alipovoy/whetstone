import { useMemo, useState } from 'react'
import { Button } from 'react-bootstrap'
import type { Problem, Topic, TopicFile } from '@/content/schema'
import type { Attempt } from '@/core/attempt'
import {
  conceptsEarned,
  filterList,
  problemEntries,
  PROBLEM_STATUSES,
  type ProblemEntry,
  type ItemFilter,
} from '@/core/problems'
import { Filters } from './Filters'
import { Icon } from './icons'
import { EmptyState } from './EmptyState'
import { Link } from './Link'
import { addItemsFor } from './route'
import {
  conceptsHidden,
  DifficultyTag,
  EntryName,
  statusOptions,
  StatusPill,
  TestMarks,
} from './progress'
import { ask } from './Ask'

const STATUSES = statusOptions(PROBLEM_STATUSES)

interface Props {
  topics: TopicFile[]
  attempts: Attempt[]
  filter: ItemFilter
  onFilter: (filter: ItemFilter) => void
  onTry: (topic: Topic, problem: Problem) => void
  onDiscard: (topic: Topic, problem: Problem) => void
}

export function ProblemsPage({
  topics,
  attempts,
  filter: asked,
  onFilter: change,
  onTry,
  onDiscard,
}: Props) {
  const entries = useMemo(() => problemEntries(topics, attempts), [topics, attempts])
  const { filter, shown, onFilter } = filterList(asked, entries, PROBLEM_STATUSES, change)
  const [hideConcepts] = useState(() => conceptsHidden.load() ?? false)

  const random = () => {
    const pick = shown[Math.floor(Math.random() * shown.length)]
    onTry(pick.topic, pick.problem)
  }

  return (
    <>
      <h1 className="h3 mb-0">Coding problems</h1>
      {entries.length === 0 ? (
        <EmptyState title="No problems to practice" text="Add problems to a topic, or enable one.">
          <Link className="btn btn-primary" to={{ page: 'add-items', list: 'problems' }}>
            Add problems
          </Link>
          <Link className="btn btn-outline-secondary" to={{ page: 'topics' }}>
            Open Settings, Topics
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
            noun="problem"
            actions={
              <Button onClick={random} disabled={shown.length === 0}>
                <Icon name="shuffle" />
                Start a random one
              </Button>
            }
          />
          <section className="ws-panel" aria-label="Problems">
            {shown.length === 0 ? (
              <EmptyState
                bare
                title="No problems match these filters"
                text="Widen the search, clear the filters, or add some."
              >
                <Button variant="outline-secondary" onClick={() => onFilter({})}>
                  Clear filters
                </Button>
                <Link className="btn btn-primary" to={addItemsFor('problems', filter, entries)}>
                  Add problems
                </Link>
              </EmptyState>
            ) : (
              <ul className="ws-problems">
                {shown.map((e) => (
                  <ProblemRow
                    key={`${e.topic.id}/${e.problem.id}`}
                    entry={e}
                    hideConcepts={hideConcepts && !conceptsEarned(e.latest, e.graded)}
                    onTry={() => onTry(e.topic, e.problem)}
                    onDiscard={async () => {
                      if (await ask(`Discard your work on "${e.title}"?`, 'Discard'))
                        onDiscard(e.topic, e.problem)
                    }}
                  />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  )
}

interface ProblemRowProps {
  entry: ProblemEntry
  hideConcepts: boolean
  onTry: () => void
  onDiscard: () => void
}

function ProblemRow({ entry, hideConcepts, onTry, onDiscard }: ProblemRowProps) {
  const { topic, problem, title, concepts, graded, status } = entry
  const unfinished = status === 'in-progress'
  return (
    <li className="ws-problem" aria-label={title}>
      <EntryName
        to={{ page: 'solve', topic: topic.id, problem: problem.id }}
        title={title}
        topic={topic.name}
        concepts={hideConcepts ? undefined : concepts}
      />
      <DifficultyTag level={problem.difficulty} />
      <TestMarks grade={graded?.grade} />
      <span className="ws-last-score">
        {graded?.grade && (
          <>
            <span className="visually-hidden">Last score </span>
            {graded.grade.score}
          </>
        )}
      </span>
      <StatusPill status={status} />
      <div className="ws-problem-actions">
        {unfinished ? (
          <>
            <Button size="sm" aria-label={`Resume ${title}`} onClick={onTry}>
              Resume
            </Button>
            <Button
              size="sm"
              variant="outline-secondary"
              aria-label={`Discard ${title}`}
              onClick={onDiscard}
            >
              Discard
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline-primary" aria-label={`Start ${title}`} onClick={onTry}>
            Start
          </Button>
        )}
      </div>
    </li>
  )
}
