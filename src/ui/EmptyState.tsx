import type { ReactNode } from 'react'

interface EmptyStateProps {
  title: string
  text: ReactNode
  /** The page's own heading, when nothing else is shown. */
  page?: boolean
  /** Inside a panel already, as a list's empty body. */
  bare?: boolean
  children?: ReactNode
}

export function EmptyState({ title, text, page, bare, children }: EmptyStateProps) {
  const Heading = page ? 'h1' : 'h2'
  return (
    <div className={bare ? 'ws-empty' : 'ws-panel ws-empty'}>
      <Heading className={page ? 'h4' : 'h5 mb-0'}>{title}</Heading>
      <p className="text-body-secondary">{text}</p>
      {children && <div className="d-flex flex-wrap justify-content-center gap-2">{children}</div>}
    </div>
  )
}
