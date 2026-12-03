import { Tab, Tabs } from 'react-bootstrap'
import { conceptNames, type Problem, type Question, type Topic } from '@/content/schema'
import { CodeBlock } from './lazyCode'
import { Markdown } from './Markdown'
import { ConceptTags, DifficultyTag, TYPE_LABEL } from './progress'
import { headings, Statement, type HeadingLevel } from './Statement'

// The problem as stored: its wordings as the solver reads them, then what the solver does not see.
export function ProblemView({
  topic,
  problem,
  level = 1,
}: {
  topic: Topic
  problem: Problem
  level?: HeadingLevel
}) {
  const { wordings } = problem
  const [, Part] = headings(level)
  const visible = problem.visible_tests.join(', ')
  return (
    <>
      <div className="ws-panel">
        {wordings.length === 1 ? (
          <Statement topic={topic} problem={problem} wording={wordings[0]} level={level} />
        ) : (
          <Tabs defaultActiveKey={0} className="px-3 pt-3">
            {wordings.map((wording, i) => (
              <Tab key={i} eventKey={i} title={`Wording ${i + 1}`}>
                <Statement topic={topic} problem={problem} wording={wording} level={level} />
              </Tab>
            ))}
          </Tabs>
        )}
      </div>
      <section className="ws-panel ws-attempt-part" aria-label="Starter code">
        <Part className="h5">Starter code</Part>
        <CodeBlock value={problem.starter_code} language="python" label="Starter code" />
      </section>
      <section className="ws-panel ws-attempt-part" aria-label="Hints">
        <Part className="h5">Hints</Part>
        <ol className="mb-0">
          {problem.hints.map((hint, i) => (
            <li key={i}>{hint}</li>
          ))}
        </ol>
      </section>
      <section className="ws-panel ws-attempt-part" aria-label="Reference solution">
        <Part className="h5">Reference solution</Part>
        <CodeBlock
          value={problem.reference_solution}
          language="python"
          label="Reference solution"
        />
      </section>
      <section className="ws-panel ws-attempt-part" aria-label="Tests">
        <Part className="h5">Tests</Part>
        <p className="text-body-secondary">The solver sees only {visible}; the rest are hidden.</p>
        <CodeBlock value={problem.tests} language="python" label="Tests" />
      </section>
    </>
  )
}

interface QuestionViewProps {
  topic: Topic
  question: Question
  level?: HeadingLevel
  // A preview sits in the panel of the page it is in.
  preview?: boolean
}

// The question as stored: each wording with its options, the correct ones marked, then why.
export function QuestionView({ topic, question, level = 1, preview }: QuestionViewProps) {
  const { wordings, answers } = question
  const [Title, Part] = headings(level)
  const wording = ({ text, options }: Question['wordings'][number]) => (
    <>
      <Markdown source={text} />
      <Options options={options} answers={answers} />
    </>
  )
  const statement = (
    <div className="ws-statement">
      <Title className="h3">{question.summary}</Title>
      <p className="ws-statement-meta">
        <DifficultyTag level={question.difficulty} />
        <span>{TYPE_LABEL[question.type]}</span>
        {topic.name}
      </p>
      <ConceptTags names={conceptNames(topic, question.concepts)} />
      {wordings.length === 1 ? (
        wording(wordings[0])
      ) : (
        <Tabs defaultActiveKey={0} className="mb-3">
          {wordings.map((w, i) => (
            <Tab key={i} eventKey={i} title={`Wording ${i + 1}`}>
              {wording(w)}
            </Tab>
          ))}
        </Tabs>
      )}
      <section className="ws-explanation" aria-label="Explanation">
        <Part className="h6">Explanation</Part>
        <Markdown source={question.explanation} />
      </section>
    </div>
  )
  return preview ? statement : <div className="ws-panel">{statement}</div>
}

// The options with the correct ones marked, and with `picks`, the ones picked.
export function Options({
  options,
  answers,
  picks,
}: {
  options: string[]
  answers: number[]
  picks?: number[]
}) {
  return (
    <ul className="ws-answer-options" aria-label="Options">
      {options.map((option, o) => {
        const correct = answers.includes(o)
        const picked = picks?.includes(o)
        return (
          <li key={o} data-correct={correct || undefined} data-picked={picked || undefined}>
            <Markdown source={option} inline />
            {picked && <span className="ws-tag">Your answer</span>}
            {correct && <span className="ws-tag ws-tag-correct">Correct</span>}
          </li>
        )
      })}
    </ul>
  )
}
