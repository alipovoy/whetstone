import { useId } from 'react'
import { Form } from 'react-bootstrap'
import { DIFFICULTIES } from '@/content/schema'
import { MAX_ITEMS, STYLES, type ItemOrder } from '@/core/bridge'
import { conceptMap, type TopicRecord } from '@/core/topics'
import { ConceptPicker } from './ConceptPicker'

export interface Order extends ItemOrder {
  topic: string
}

interface Props {
  topics: TopicRecord[]
  value: Order
  onChange: (order: Order) => void
  disabled?: boolean
}

// What to add: the topic, its concepts to focus on, the difficulty, the style and how many.
export function ItemOrderForm({ topics, value, onChange, disabled }: Props) {
  const id = useId()
  const set = (change: Partial<Order>) => onChange({ ...value, ...change })
  const topic = topics.find((t) => t.id === value.topic)
  return (
    <fieldset className="ws-order" disabled={disabled}>
      <legend className="h5">What to add</legend>
      <Form.Group controlId={`${id}-topic`}>
        <Form.Label>Topic</Form.Label>
        <Form.Select
          value={value.topic}
          onChange={(e) => set({ topic: e.target.value, focus: [] })}
        >
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {!t.enabled && ' (disabled)'}
            </option>
          ))}
        </Form.Select>
      </Form.Group>
      {/* None chosen means any concept of the topic. */}
      <ConceptPicker
        groups={conceptMap(topic?.concepts ?? []).map(({ area, concepts }) => ({
          area,
          names: concepts.map((c) => c.name),
        }))}
        checked={value.focus}
        onChange={(focus) => set({ focus })}
        summary={
          value.focus.length === 0
            ? 'Any concept'
            : value.focus.length === 1
              ? value.focus[0]
              : `${value.focus.length} concepts`
        }
        links={[{ label: 'Any', checked: [] }]}
        disabled={!topic?.concepts.length}
      />
      <Choice
        className="ws-order-difficulty"
        label="Difficulty"
        options={[...DIFFICULTIES, 'Mixed' as const]}
        value={value.difficulty}
        onChange={(difficulty) => set({ difficulty })}
      />
      <Choice
        className="ws-order-style"
        label="Style"
        options={STYLES}
        value={value.style}
        onChange={(style) => set({ style })}
      />
      <Form.Group controlId={`${id}-count`} className="ws-order-count">
        <Form.Label>How many</Form.Label>
        <Form.Select value={value.count} onChange={(e) => set({ count: Number(e.target.value) })}>
          {Array.from({ length: MAX_ITEMS }, (_, n) => (
            <option key={n + 1}>{n + 1}</option>
          ))}
        </Form.Select>
      </Form.Group>
      <Form.Group controlId={`${id}-special`} className="ws-order-special">
        <Form.Label>Special request</Form.Label>
        <Form.Control
          value={value.special}
          placeholder="Optional: a payments setting, asyncio only…"
          onChange={(e) => set({ special: e.target.value })}
        />
      </Form.Group>
    </fieldset>
  )
}

interface ChoiceProps<T extends string> {
  className: string
  label: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
}

function Choice<T extends string>({ className, label, options, value, onChange }: ChoiceProps<T>) {
  const id = useId()
  return (
    <div className={className}>
      <span className="form-label d-block" id={id}>
        {label}
      </span>
      <div className="ws-seg ws-seg-text" role="group" aria-labelledby={id}>
        {options.map((o) => (
          <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)}>
            {o}
          </button>
        ))}
      </div>
    </div>
  )
}
