import { Alert } from 'react-bootstrap'

interface Props {
  variant: string
  intro: string
  errors: string[]
  className?: string
}

export function Errors({ variant, intro, errors, className }: Props) {
  return (
    <Alert variant={variant} className={className}>
      {intro}
      <ul className="mb-0 mt-1">
        {errors.map((e, i) => (
          <li key={i}>{e}</li>
        ))}
      </ul>
    </Alert>
  )
}
