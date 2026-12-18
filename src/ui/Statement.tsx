import type { ReactNode } from 'react'
import { conceptNames, type Problem, type Topic, type Wording } from '@/content/schema'
import { Markdown } from './Markdown'
import { ConceptTags, DifficultyTag } from './progress'

interface Props {
  topic: Topic
  problem: Problem
  wording: Wording
  // Inside another page the title sits below that page's own headings.
  level?: HeadingLevel
  hideConcepts?: boolean
  children?: ReactNode
}

export type HeadingLevel = 1 | 2 | 3

export const headings = (level: HeadingLevel) =>
  [`h${level}`, `h${level + 1}`] as [`h${HeadingLevel}`, 'h2' | 'h3' | 'h4']

// The problem as the solver reads it.
export function Statement({ topic, problem, wording, level = 1, hideConcepts, children }: Props) {
  const [Title, Part] = headings(level)
  return (
    <div className="ws-statement">
      <Title className="h3">{wording.title}</Title>
      <p className="ws-statement-meta">
        <DifficultyTag level={problem.difficulty} />
        {topic.name}
      </p>
      {!hideConcepts && <ConceptTags names={conceptNames(topic, problem.concepts)} />}
      <Markdown source={wording.statement} />
      {wording.examples.map((example, i) => (
        <div key={i}>
          <Part className="h6">Example {i + 1}</Part>
          <pre className="ws-example">{`Input: ${example.input}\nOutput: ${example.output}`}</pre>
          {example.explanation && <p className="small">{example.explanation}</p>}
        </div>
      ))}
      {wording.constraints.length > 0 && (
        <>
          <Part className="h6">Constraints</Part>
          <ul className="small">
            {wording.constraints.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </>
      )}
      {children}
    </div>
  )
}
