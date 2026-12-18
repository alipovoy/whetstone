import { useState } from 'react'
import { Form } from 'react-bootstrap'
import { Icon } from './icons'
import { conceptsHidden } from './progress'
import {
  SCHEMES,
  THEME_CHOICES,
  THEME_LABEL,
  setScheme,
  setThemeChoice,
  useDarkMode,
  useScheme,
  useThemeChoice,
  type Scheme,
} from './theme'

const SCHEME: Record<Scheme, { label: string; text: string }> = {
  slate: { label: 'Slate', text: 'Steel blue on stone gray' },
  mint: { label: 'Mint', text: 'Cool green on a green tint' },
  sunset: { label: 'Sunset', text: 'Burnt orange on a warm tint' },
  amber: { label: 'Amber', text: 'Bright orange on plain gray' },
  emerald: { label: 'Emerald', text: 'Vivid green on navy' },
  rainbow: { label: 'Rainbow', text: 'A color for each section' },
  matrix: { label: 'Matrix', text: 'Neon code rain, or green-bar paper' },
  'matrix-revolutions': { label: 'Revolutions', text: 'Yellow-green film grade, or olive print' },
  cyberpunk: { label: 'Cyberpunk', text: 'Acid yellow on night, or a yellow interface' },
}

const RAINBOW_SECTIONS = ['coding', 'quizzes', 'reports', 'settings']

export function AppearancePage() {
  const choice = useThemeChoice()
  const scheme = useScheme()
  const dark = useDarkMode()
  const [hideConcepts, setHideConcepts] = useState(() => conceptsHidden.load() ?? false)
  return (
    <section aria-labelledby="appearance-title" className="d-grid gap-3">
      <h1 id="appearance-title" className="h3">
        Appearance
      </h1>
      <div className="ws-panel p-4">
        <fieldset>
          <legend className="h5">Theme</legend>
          <div className="ws-choices ws-theme-choices">
            {THEME_CHOICES.map((c) => (
              <label key={c} className="ws-choice">
                <input
                  type="radio"
                  name="theme"
                  value={c}
                  checked={choice === c}
                  onChange={() => setThemeChoice(c)}
                />
                <Icon name={c} />
                {THEME_LABEL[c]}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="ws-panel p-4">
        <fieldset>
          <legend className="h5">Color scheme</legend>
          <div className="ws-choices">
            {SCHEMES.map((s) => (
              <label key={s} className="ws-choice">
                <input
                  type="radio"
                  name="scheme"
                  value={s}
                  checked={scheme === s}
                  onChange={() => setScheme(s)}
                />
                <span
                  className="ws-swatch"
                  data-ws-scheme={s}
                  data-bs-theme={dark ? 'dark' : 'light'}
                  aria-hidden="true"
                >
                  {s === 'rainbow' ? (
                    RAINBOW_SECTIONS.map((section) => <i key={section} data-ws-section={section} />)
                  ) : (
                    <i />
                  )}
                </span>
                {SCHEME[s].label}
                <small>{SCHEME[s].text}</small>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <section className="ws-panel p-4" aria-labelledby="concepts-title">
        <h2 id="concepts-title" className="h5">
          Problem concepts
        </h2>
        <p className="text-body-secondary">
          A concept tag names the technique; without it, you practice recognizing which one a
          problem needs.
        </p>
        <Form.Check
          type="switch"
          role="switch"
          id="hide-concepts"
          label="Hide concepts until the problem is solved or a hint is opened"
          checked={hideConcepts}
          onChange={({ target: { checked } }) => {
            conceptsHidden.save(checked)
            setHideConcepts(checked)
          }}
        />
      </section>
    </section>
  )
}
