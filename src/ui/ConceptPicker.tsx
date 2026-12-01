import { useId } from 'react'
import { Button, Dropdown, Form } from 'react-bootstrap'
import type { ConceptGroup } from '@/core/problems'
import { toggled } from './format'

interface Props {
  groups: ConceptGroup[]
  checked: string[]
  onChange: (checked: string[]) => void
  summary: string
  // Each sets the whole choice, and is off while it is the choice.
  links: { label: string; checked: string[] }[]
  disabled?: boolean
}

// Concepts by name under their areas; an area's box checks or unchecks all of its concepts.
export function ConceptPicker({ groups, checked, onChange, summary, links, disabled }: Props) {
  const id = useId()
  const same = (names: string[]) =>
    names.length === checked.length && names.every((n) => checked.includes(n))
  const setArea = (names: string[], on: boolean) =>
    onChange(
      on
        ? [...checked, ...names.filter((n) => !checked.includes(n))]
        : checked.filter((n) => !names.includes(n)),
    )
  return (
    <div>
      <span className="form-label d-block" id={`${id}-label`}>
        Concepts
      </span>
      <Dropdown autoClose="outside">
        <Dropdown.Toggle
          as="button"
          type="button"
          id={`${id}-toggle`}
          className="form-select ws-concepts-toggle"
          aria-labelledby={`${id}-label ${id}-toggle`}
          disabled={disabled}
        >
          {summary}
        </Dropdown.Toggle>
        <Dropdown.Menu className="ws-concepts-menu">
          <div className="ws-concepts-links">
            {links.map((link) => (
              <Button
                key={link.label}
                variant="link"
                size="sm"
                disabled={same(link.checked)}
                onClick={() => onChange(link.checked)}
              >
                {link.label}
              </Button>
            ))}
          </div>
          {groups.map((group, g) => {
            const shown = group.names.filter((n) => checked.includes(n)).length
            const all = shown === group.names.length
            return (
              <fieldset key={group.area ?? ''}>
                <legend>
                  <Form.Check
                    id={`${id}-${g}`}
                    label={group.area ?? 'No area'}
                    checked={all}
                    ref={(box: HTMLInputElement | null) => {
                      if (box) box.indeterminate = shown > 0 && !all
                    }}
                    onChange={() => setArea(group.names, !all)}
                  />
                </legend>
                {group.names.map((name, n) => (
                  <Form.Check
                    key={name}
                    id={`${id}-${g}-${n}`}
                    label={name}
                    checked={checked.includes(name)}
                    onChange={() => onChange(toggled(checked, name))}
                  />
                ))}
              </fieldset>
            )
          })}
        </Dropdown.Menu>
      </Dropdown>
    </div>
  )
}
