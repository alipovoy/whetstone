import { Tab, Tabs } from 'react-bootstrap'
import { conceptNames, type Problem, type Question, type Topic } from '@/content/schema'
import { CodeBlock } from './CodeBlock'
import { Markdown } from './Markdown'
import { ConceptTags, DifficultyTag, TYPE_LABEL } from './progress'
import { Statement } from './Statement'

// The problem as stored: its wordings as the solver reads them, then what the solver does not see.
export function ProblemView({ topic, problem }: { topic: Topic; problem: Problem }) {
  const { wordings } = problem
  const visible = problem.visible_tests.join(', ')
  return (
    <>
      <div className="ws-panel">
        {wordings.length === 1 ? (
          <Statement topic={topic} problem={problem} wording={wordings[0]} />
        ) : (
          <Tabs defaultActiveKey={0} className="ws-wordings px-3 pt-3">
            {wordings.map((wording, i) => (
              <Tab key={i} eventKey={i} title={`Wording ${i + 1}`}>
                <Statement topic={topic} problem={problem} wording={wording} />
              </Tab>
            ))}
          </Tabs>
        )}
      </div>
      <section className="ws-panel ws-attempt-part" aria-label="Starter code">
        <h2 className="h5">Starter code</h2>
        <CodeBlock value={problem.starter_code} language="python" label="Starter code" />
      </section>
      <section className="ws-panel ws-attempt-part" aria-label="Hints">
        <h2 className="h5">Hints</h2>
        <ol className="mb-0">
          {problem.hints.map((hint, i) => (
            <li key={i}>{hint}</li>
          ))}
        </ol>
      </section>
      <section className="ws-panel ws-attempt-part" aria-label="Reference solution">
        <h2 className="h5">Reference solution</h2>
        <CodeBlock
          value={problem.reference_solution}
          language="python"
          label="Reference solution"
        />
      </section>
      <section className="ws-panel ws-attempt-part" aria-label="Tests">
        <h2 className="h5">Tests</h2>
        <p className="text-body-secondary">The solver sees only {visible}; the rest are hidden.</p>
        <CodeBlock value={problem.tests} language="python" label="Tests" />
      </section>
    </>
  )
}

interface QuestionViewProps {
  topic: Topic
  question: Question
  // A preview inside another page names the question below that page's title, and sits in
  // that page's panel.
  preview?: boolean
}

// The question as stored: each wording with its options, the correct ones marked, then why.
export function QuestionView({ topic, question, preview }: QuestionViewProps) {
  const { wordings, answers } = question
  const Title = preview ? 'h3' : 'h1'
  const wording = ({ text, options }: Question['wordings'][number]) => (
    <>
      <Markdown source={text} />
      <ul className="ws-answer-options" aria-label="Options">
        {options.map((option, o) => {
          const correct = answers.includes(o)
          return (
            <li key={o} data-correct={correct || undefined}>
              <Markdown source={option} inline />
              {correct && <span className="ws-tag ws-tag-correct">Correct</span>}
            </li>
          )
        })}
      </ul>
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
        <h2 className="h6">Explanation</h2>
        <Markdown source={question.explanation} />
      </section>
    </div>
  )
  return preview ? statement : <div className="ws-panel">{statement}</div>
}
