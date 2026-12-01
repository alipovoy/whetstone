import { useId, useState, type ReactNode } from 'react'
import { Alert, Button, Form, Stack } from 'react-bootstrap'
import { DIFFICULTIES, QUESTION_TYPES, type TopicFile } from '@/content/schema'
import {
  answeredCount,
  candidates,
  chosenAreas,
  drawQuestions,
  QUESTION_MINUTES,
  QuizChoicesSchema,
  scopeTree,
  searchScope,
  timeLimit,
  withAreas,
  type Quiz,
  type QuizChoices,
  type QuizSetup,
  type Scope,
  type ScopeTopic,
} from '@/core/quiz'
import { plural, toggled } from './format'
import { EmptyState } from './EmptyState'
import { Icon } from './icons'
import { Link } from './Link'
import { TYPE_LABEL } from './progress'

const DEFAULT_SIZE = 10

interface Props {
  topics: TopicFile[]
  quizzes: Quiz[]
  onStart: (setup: QuizSetup) => void
  onOpen: (id: string) => void
  onDiscard: (id: string) => void
}

export function QuizzesPage({ topics, quizzes, onStart, onOpen, onDiscard }: Props) {
  const running = quizzes.find((q) => !q.result)
  return (
    <section aria-label="Quizzes">
      <h1 className="h3">Quizzes</h1>
      {running && (
        <Alert variant="info">
          <Stack direction="horizontal" gap={2} className="flex-wrap">
            <span>
              Quiz in progress: {answeredCount(running)} of {running.questions.length} answered.
            </span>
            <Button size="sm" className="ms-auto" onClick={() => onOpen(running.id)}>
              Resume
            </Button>
            <Button
              size="sm"
              variant="outline-danger"
              onClick={() => {
                if (confirm('Discard the quiz in progress?')) onDiscard(running.id)
              }}
            >
              Discard
            </Button>
          </Stack>
        </Alert>
      )}
      <NewQuiz
        topics={topics}
        onStart={(setup) => {
          if (!running) return onStart(setup)
          if (!confirm('Discard the quiz in progress and start a new one?')) return
          onDiscard(running.id)
          onStart(setup)
        }}
      />
      <p className="mt-3 text-body-secondary">
        Your past quizzes are in{' '}
        <Link to={{ page: 'reports', section: 'quizzes' }}>Reports, Quizzes</Link>.
      </p>
    </section>
  )
}

const CHOICES_KEY = 'whetstone.quiz-choices'

// The choices of the last quiz started: a preference of this browser, like the theme.
function loadChoices(): QuizChoices | undefined {
  try {
    return QuizChoicesSchema.safeParse(JSON.parse(localStorage.getItem(CHOICES_KEY) ?? 'null')).data
  } catch {
    return undefined
  }
}

function saveChoices(choices: QuizChoices) {
  try {
    localStorage.setItem(CHOICES_KEY, JSON.stringify(choices))
  } catch {
    // Without storage the next quiz starts from everything.
  }
}

function NewQuiz({ topics, onStart }: Pick<Props, 'topics' | 'onStart'>) {
  const id = useId()
  const offered = topics.filter((t) => t.questions.length > 0)
  const [choices, setChoices] = useState<QuizChoices>(
    () =>
      loadChoices() ?? {
        scope: Object.fromEntries(offered.map((t) => [t.topic.id, true])),
        types: [...QUESTION_TYPES],
        difficulties: [...DIFFICULTIES],
        size: DEFAULT_SIZE,
        timed: true,
      },
  )
  const [seed] = useState(() => Math.random())

  const tree = scopeTree(offered, choices)
  const matching = candidates(offered, choices)
  const count = Math.max(1, Math.min(choices.size, matching.length))
  const questions = drawQuestions(matching, count, seed)
  const limit = timeLimit(questions.map((c) => c.question))
  const change = (update: Partial<QuizChoices>) => setChoices((c) => ({ ...c, ...update }))
  // While the count is typed it may be empty or out of range; it settles on blur.
  const [typed, setTyped] = useState<string | null>(null)
  const typeCount = (text: string) => {
    setTyped(text)
    const n = Math.trunc(Number(text))
    if (text.trim() !== '' && n >= 1) change({ size: Math.min(n, matching.length) })
  }

  if (offered.length === 0)
    return (
      <EmptyState title="No questions to quiz on" text="Add questions to a topic, or enable one.">
        <Link className="btn btn-primary" to={{ page: 'add-items', list: 'questions' }}>
          Add questions
        </Link>
        <Link className="btn btn-outline-secondary" to={{ page: 'topics' }}>
          Open Settings, Topics
        </Link>
      </EmptyState>
    )

  return (
    <Form
      noValidate
      className="ws-panel ws-builder"
      aria-label="New quiz"
      onSubmit={(event) => {
        event.preventDefault()
        saveChoices(choices)
        onStart({ questions, timed: choices.timed })
      }}
    >
      <h2 className="h4">New quiz</h2>
      <ScopeList tree={tree} scope={choices.scope} onChange={(scope) => change({ scope })} />
      <div className="ws-builder-row">
        <Choices label="Question types">
          {QUESTION_TYPES.map((type) => (
            <Chip
              key={type}
              on={choices.types.includes(type)}
              onClick={() => change({ types: toggled(choices.types, type) })}
            >
              {TYPE_LABEL[type]}
            </Chip>
          ))}
        </Choices>
        <Choices label="Difficulty">
          {DIFFICULTIES.map((d) => (
            <Chip
              key={d}
              on={choices.difficulties.includes(d)}
              onClick={() => change({ difficulties: toggled(choices.difficulties, d) })}
            >
              {d}
            </Chip>
          ))}
        </Choices>
      </div>
      <div className="ws-builder-foot">
        <strong>
          {matching.length === 0
            ? 'No questions match. Choose more topics, areas, types or difficulties.'
            : `${plural(matching.length, 'question')} match`}
        </strong>
        <Form.Group controlId={`${id}-count`} className="ws-builder-count">
          <Form.Label>Number of questions</Form.Label>
          <div className="ws-stepper">
            <Button
              variant="outline-secondary"
              aria-label="Fewer questions"
              disabled={matching.length === 0 || count <= 1}
              onClick={() => {
                setTyped(null)
                change({ size: count - 1 })
              }}
            >
              −
            </Button>
            <Form.Control
              type="number"
              inputMode="numeric"
              min={1}
              max={matching.length}
              step={1}
              value={matching.length === 0 ? 0 : (typed ?? count)}
              disabled={matching.length === 0}
              onChange={(event) => typeCount(event.target.value)}
              onBlur={() => setTyped(null)}
            />
            <Button
              variant="outline-secondary"
              aria-label="More questions"
              disabled={count >= matching.length}
              onClick={() => {
                setTyped(null)
                change({ size: count + 1 })
              }}
            >
              +
            </Button>
          </div>
        </Form.Group>
        <div className="ws-limit">
          <Form.Check
            type="switch"
            role="switch"
            id={`${id}-timed`}
            label="Time limit"
            checked={choices.timed}
            onChange={() => change({ timed: !choices.timed })}
          />
          {matching.length > 0 && (
            <output className="d-block" aria-label="Time limit breakdown">
              {choices.timed ? (
                <>
                  <strong>{limit.minutes} min</strong>:{' '}
                  {DIFFICULTIES.filter((d) => limit.counts[d] > 0)
                    .map(
                      (d) =>
                        `${limit.counts[d]} ${d.toLowerCase()} × ${QUESTION_MINUTES[d]}\u00a0min`,
                    )
                    .join(' + ')}
                </>
              ) : (
                <span className="text-body-secondary">
                  No time limit. Take as long as you need.
                </span>
              )}
            </output>
          )}
        </div>
        <Button type="submit" size="lg" className="ms-auto" disabled={matching.length === 0}>
          Start quiz
        </Button>
      </div>
    </Form>
  )
}

interface ScopeListProps {
  tree: ScopeTopic[]
  scope: Scope
  onChange: (scope: Scope) => void
}

function ScopeList({ tree, scope, onChange }: ScopeListProps) {
  const id = useId()
  const names = (topic: ScopeTopic) => topic.areas.map((a) => a.name)
  // A topic with only some of its areas chosen starts open, to show which.
  const [open, setOpen] = useState(() =>
    tree
      .filter((t) => {
        const chosen = chosenAreas(scope, t).length
        return chosen > 0 && chosen < t.areas.length
      })
      .map((t) => t.id),
  )
  const [search, setSearch] = useState('')
  const found = searchScope(tree, search)
  return (
    <div role="group" aria-labelledby={`${id}-label`}>
      <div className="ws-scope-head">
        <span className="form-label" id={`${id}-label`}>
          Topics and areas
        </span>
        <Button
          variant="link"
          size="sm"
          onClick={() => onChange(tree.reduce((s, t) => withAreas(s, t, names(t)), {}))}
        >
          All
        </Button>
        <Button variant="link" size="sm" onClick={() => onChange({})}>
          None
        </Button>
      </div>
      <Form.Control
        type="search"
        className="ws-scope-search"
        aria-label="Search topics, areas and concepts"
        placeholder="Search topics, areas and concepts, like decorators"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        // Enter in a field submits its form: here it would start the quiz.
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault()
        }}
      />
      {found.length === 0 && (
        <p className="ws-scope-none">
          No topic, area or concept matches “{search.trim()}”.{' '}
          <Link to={{ page: 'add-items', list: 'questions', special: search.trim() }}>
            Add questions about it
          </Link>
        </p>
      )}
      <ul className="ws-scope" hidden={found.length === 0}>
        {found.map(({ topic, inside, areas }) => {
          const t = tree.indexOf(topic)
          const chosen = chosenAreas(scope, topic)
          const all = chosen.length === topic.areas.length
          // Areas found by the search stay open while it lasts.
          const expanded = inside || open.includes(topic.id)
          return (
            <li key={topic.id}>
              <div className="ws-scope-row">
                <button
                  type="button"
                  className="ws-scope-open"
                  aria-expanded={expanded}
                  aria-label={`Areas of ${topic.name}`}
                  disabled={inside}
                  onClick={() => setOpen(toggled(open, topic.id))}
                >
                  <Icon name={expanded ? 'chevron-down' : 'chevron-right'} />
                </button>
                <ScopeCheck
                  id={`${id}-${t}`}
                  label={topic.name}
                  count={topic.count}
                  checked={all}
                  mixed={chosen.length > 0 && !all}
                  onChange={() => onChange(withAreas(scope, topic, all ? [] : names(topic)))}
                />
                <Only
                  label={`Only ${topic.name}`}
                  onClick={() => onChange(withAreas({}, topic, names(topic)))}
                />
              </div>
              {expanded && (
                <ul className="ws-scope-areas" aria-label={`Areas of ${topic.name}`}>
                  {areas.map((area) => (
                    <li key={area.name} className="ws-scope-row">
                      <ScopeCheck
                        id={`${id}-${t}-${topic.areas.findIndex((x) => x.name === area.name)}`}
                        label={area.name}
                        count={area.count}
                        checked={chosen.includes(area.name)}
                        hits={area.hits}
                        onChange={() =>
                          onChange(withAreas(scope, topic, toggled(chosen, area.name)))
                        }
                      />
                      <Only
                        label={`Only ${area.name} in ${topic.name}`}
                        onClick={() => onChange(withAreas({}, topic, [area.name]))}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

interface ScopeCheckProps {
  id: string
  label: string
  count: number
  checked: boolean
  mixed?: boolean
  // Concepts the search found in the area.
  hits?: string[]
  onChange: () => void
}

function ScopeCheck({ id, label, count, checked, mixed, hits, onChange }: ScopeCheckProps) {
  return (
    <Form.Check
      id={id}
      className="ws-scope-check"
      checked={checked}
      // Only a property makes a checkbox show "some".
      ref={(input: HTMLInputElement | null) => {
        if (input) input.indeterminate = mixed ?? false
      }}
      onChange={onChange}
      label={
        <>
          {label}{' '}
          <span className="ws-scope-count" aria-hidden="true">
            {count}
          </span>
          <span className="visually-hidden">{plural(count, 'question')}</span>{' '}
          {hits && hits.length > 0 && <span className="ws-scope-hits">{hits.join(', ')}</span>}
        </>
      }
    />
  )
}

function Only({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="ws-scope-only" aria-label={label} onClick={onClick}>
      only
    </button>
  )
}

function Choices({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  return (
    <div className="ws-choices-group" role="group" aria-labelledby={id}>
      <span className="form-label d-block" id={id}>
        {label}
      </span>
      <div className="ws-chips">{children}</div>
    </div>
  )
}

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button type="button" className="ws-chip" aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  )
}
