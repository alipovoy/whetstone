import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button, Form } from 'react-bootstrap'
import { DIFFICULTIES, type QuestionType, type Source } from '@/content/schema'
import {
  conceptGroups,
  type Filterable,
  type ItemFilter,
  type ProblemStatus,
} from '@/core/problems'
import { ConceptPicker } from './ConceptPicker'
import { plural } from './format'

// Typing writes the address after a pause: browsers limit how often a page may replace it.
const SEARCH_DELAY_MS = 300

interface Props {
  entries: Filterable[]
  statuses?: Option<ProblemStatus>[]
  sources?: Option<Source>[]
  types?: Option<QuestionType>[]
  filter: ItemFilter
  onFilter: (filter: ItemFilter) => void
  // How many entries the filter shows, counted in `noun`s.
  shown: number
  noun: string
  // Beside the count, and after Clear filters.
  children?: ReactNode
  actions?: ReactNode
}

// Search, topic, concepts, difficulty, and those of status, type and source given; the topics and
// concepts are those of the entries.
export function Filters({
  entries,
  statuses,
  sources,
  types,
  filter,
  onFilter,
  shown,
  noun,
  children,
  actions,
}: Props) {
  const id = useId()
  const topics = [...new Map(entries.map((e) => [e.topic.id, e.topic.name])).entries()].map(
    ([value, label]) => ({ value, label }),
  )
  const groups = conceptGroups(entries, filter.topic)
  // An entry shows while any of its concepts is checked; all checked is no filter.
  const names = [...new Set(groups.flatMap((g) => g.names))]
  const checked = names.filter((n) => !filter.offConcepts?.includes(n))
  const set = (change: ItemFilter) => onFilter({ ...filter, ...change })
  const filtered = Object.values(filter).some(Boolean)
  const total = plural(entries.length, noun)

  return (
    <section className="ws-panel ws-filters" aria-label="Filters">
      <div className="ws-filter-fields">
        <Form.Group className="ws-filter-search" controlId={`${id}-search`}>
          <Form.Label>Search</Form.Label>
          <SearchField
            value={filter.search ?? ''}
            filtered={filtered}
            onChange={(search) => set({ search })}
          />
        </Form.Group>
        <OptionSelect
          label="Topic"
          any="All topics"
          options={topics}
          value={filter.topic}
          onChange={(topic) => set({ topic })}
        />
        <ConceptPicker
          groups={groups}
          checked={checked}
          onChange={(on) => set({ offConcepts: names.filter((n) => !on.includes(n)) })}
          summary={
            checked.length === names.length
              ? 'All concepts'
              : checked.length === 0
                ? 'No concepts'
                : checked.length === 1
                  ? checked[0]
                  : `${checked.length} of ${names.length}`
          }
          links={[
            { label: 'All', checked: names },
            { label: 'Clear', checked: [] },
          ]}
        />
        <div>
          <span className="form-label d-block" id={`${id}-difficulty`}>
            Difficulty
          </span>
          <div className="ws-seg ws-seg-text" role="group" aria-labelledby={`${id}-difficulty`}>
            {[undefined, ...DIFFICULTIES].map((d) => (
              <button
                key={d ?? 'any'}
                type="button"
                aria-pressed={filter.difficulty === d}
                onClick={() => set({ difficulty: d })}
              >
                {d ?? 'Any'}
              </button>
            ))}
          </div>
        </div>
        {statuses && (
          <OptionSelect
            label="Status"
            any="Any status"
            options={statuses}
            value={filter.status}
            onChange={(status) => set({ status })}
          />
        )}
        {types && (
          <OptionSelect
            label="Type"
            any="Any type"
            options={types}
            value={filter.type}
            onChange={(type) => set({ type })}
          />
        )}
        {sources && (
          <OptionSelect
            label="Source"
            any="Any source"
            options={sources}
            value={filter.source}
            onChange={(source) => set({ source })}
          />
        )}
      </div>
      <div className="ws-filter-foot">
        <p className="ws-count" aria-live="polite">
          {filtered ? `${shown} of ${total}` : total}
        </p>
        {children}
        <Button
          variant="link"
          className="ms-auto"
          disabled={!filtered}
          onClick={() => onFilter({})}
        >
          Clear filters
        </Button>
        {actions}
      </div>
    </section>
  )
}

interface Option<V extends string> {
  value: V
  label: string
}

interface OptionSelectProps<V extends string> {
  label: string
  // The first choice, which sets no value.
  any: string
  options: Option<V>[]
  value?: V
  onChange: (value?: V) => void
}

function OptionSelect<V extends string>({
  label,
  any,
  options,
  value,
  onChange,
}: OptionSelectProps<V>) {
  const id = useId()
  return (
    <Form.Group controlId={id}>
      <Form.Label>{label}</Form.Label>
      <Form.Select
        value={value ?? ''}
        onChange={(e) => onChange(options.find((o) => o.value === e.target.value)?.value)}
      >
        <option value="">{any}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Form.Select>
    </Form.Group>
  )
}

interface SearchFieldProps {
  value: string
  // Whether any filter is set, so clearing them all also drops a search not written yet.
  filtered: boolean
  onChange: (search?: string) => void
}

function SearchField({ value, filtered, onChange }: SearchFieldProps) {
  const [text, setText] = useState(value)
  // A change from outside, such as Clear filters or Back, replaces what was typed.
  const [outside, setOutside] = useState({ value, filtered })
  if (value !== outside.value || filtered !== outside.filtered) {
    if (value !== outside.value || !filtered) setText(value)
    setOutside({ value, filtered })
  }
  const latest = useRef(onChange)
  useEffect(() => {
    latest.current = onChange
  })
  useEffect(() => {
    if (text === value) return
    const timer = setTimeout(() => latest.current(text || undefined), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [text, value])
  return (
    <Form.Control
      type="search"
      placeholder="Title or concept"
      value={text}
      onChange={(e) => setText(e.target.value)}
    />
  )
}
