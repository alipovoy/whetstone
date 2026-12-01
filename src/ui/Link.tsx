import type { AnchorHTMLAttributes } from 'react'
import { href, navigate, useHeld, type Route } from './route'

interface Props extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: Route
}

export function Link({ to, onClick, ...props }: Props) {
  const held = useHeld()
  return (
    <a
      {...props}
      href={href(to)}
      aria-disabled={held || undefined}
      onClick={(event) => {
        onClick?.(event)
        if (held) event.preventDefault()
        const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey
        if (event.defaultPrevented || !plain || event.altKey) return
        event.preventDefault()
        navigate(to)
      }}
    />
  )
}
