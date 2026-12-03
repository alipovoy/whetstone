import { useId } from 'react'

interface ChoiceProps<T extends string> {
  className?: string
  label: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
}

// One of a few options, as a row of buttons.
export function Choice<T extends string>({
  className,
  label,
  options,
  value,
  onChange,
}: ChoiceProps<T>) {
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
