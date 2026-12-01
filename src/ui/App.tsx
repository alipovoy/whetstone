import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Alert } from 'react-bootstrap'
import { latestAttempt, startAttempt, type Attempt, type Grade } from '@/core/attempt'
import { startQuiz, submitQuiz, type Quiz, type QuizSetup } from '@/core/quiz'
import type { LibraryEntry } from '@/core/library'
import { deleteItem, newTopic, served, type ItemList, type TopicRecord } from '@/core/topics'
import type { Problem, Topic } from '@/content/schema'
import type { Runner } from '@/runner/pyodide'
import type { Records } from '@/storage/database'
import { HomePage } from './HomePage'
import { SubMenuPage, TopBar } from './Layout'
import { ProblemPage } from './ProblemPage'
import { ProblemsPage } from './ProblemsPage'
import { QuizPage } from './QuizPage'
import { QuizzesPage } from './QuizzesPage'
import { TopicPage } from './TopicPage'
import { TopicsPage } from './TopicsPage'
import { KINDS } from './kinds'
import { LibraryPage, LibraryProblem, LibraryQuestion } from './LibraryPages'
import { plural } from './format'
import { Link } from './Link'
import { href, navigate, replaceRoute, sectionOf, useRoute, type Route } from './route'
import { AttemptReport, CodingReport, QuizReport } from './ReportsPages'
import { AppearancePage } from './SectionPages'
import { AddItemsPage } from './AddItemsPage'
import { EditItemPage } from './EditItemPage'
import { EmptyState } from './EmptyState'
import { useRecords } from './useRecords'

export interface AppStorage {
  store: {
    attempts: Pick<Records<Attempt>, 'put' | 'delete'>
    topics: Pick<Records<TopicRecord>, 'put' | 'delete'>
    quizzes: Pick<Records<Quiz>, 'put' | 'delete'>
  } | null
  attempts: Attempt[]
  topics: TopicRecord[]
  quizzes: Quiz[]
  skipped: number
  error?: string
}

interface Props {
  runner: Runner
  storage: AppStorage
}

export function App({ runner, storage }: Props) {
  const { store } = storage
  const [saveError, setSaveError] = useState(storage.error)
  const [attempts, attemptRecords] = useRecords(storage.attempts, store?.attempts, setSaveError)
  const [topics, topicRecords] = useRecords(storage.topics, store?.topics, setSaveError)
  const [quizzes, quizRecords] = useRecords(storage.quizzes, store?.quizzes, setSaveError)
  const [busy, setBusy] = useState(false)
  const route = useRoute(busy)

  useEffect(() => runner.warmUp(), [runner])

  const updateTopic = (id: string, change: (topic: TopicRecord) => TopicRecord) =>
    topicRecords.update(id, (t) => ({ ...change(t), updated_at: Date.now() }))
  const createTopic = (name: string) => {
    const topic = newTopic(crypto.randomUUID(), name, Date.now())
    topicRecords.put(topic)
    navigate({ page: 'topic', id: topic.id })
  }
  const deleteTopic = (id: string) => {
    topicRecords.remove(id)
    navigate({ page: 'topics' })
  }

  const updateQuiz = quizRecords.update
  const beginQuiz = (setup: QuizSetup) => {
    const quiz = startQuiz(crypto.randomUUID(), setup, Date.now())
    quizRecords.put(quiz)
    navigate({ page: 'quiz', id: quiz.id })
  }

  // The countdown runs on the wall clock: a quiz is submitted at its deadline on any page.
  // Another tab may have started a second quiz, so the earliest deadline goes first.
  const timed = quizzes
    .filter((q) => !q.result && q.deadline !== undefined)
    .toSorted((a, b) => (a.deadline ?? 0) - (b.deadline ?? 0))[0]
  const deadline = timed?.deadline
  const timedId = timed?.id
  useEffect(() => {
    if (timedId === undefined || deadline === undefined) return
    const timer = setTimeout(
      () => updateQuiz(timedId, (q) => submitQuiz(q, Date.now())),
      Math.max(0, deadline - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [timedId, deadline, updateQuiz])

  const enabled = useMemo(
    () =>
      topics
        .filter((t) => t.enabled)
        .toSorted((a, b) => a.created_at - b.created_at)
        .map(served),
    [topics],
  )

  // The address of a problem opens its latest attempt, so starting one saves it first.
  const start = (topic: Topic, problem: Problem) => {
    attemptRecords.put(
      startAttempt(crypto.randomUUID(), topic.id, problem, problem.starter_code, Date.now()),
    )
    navigate({ page: 'solve', topic: topic.id, problem: problem.id })
  }
  const resume = (topic: Topic, problem: Problem) =>
    navigate({ page: 'solve', topic: topic.id, problem: problem.id })
  // An open attempt is resumed, so trying a problem never throws away work.
  const tryProblem = (topic: Topic, problem: Problem) => {
    const latest = latestAttempt(attempts, topic.id, problem.id)
    if (latest && !latest.grade) resume(topic, problem)
    else start(topic, problem)
  }
  // Every open attempt goes: Start over, before Discard replaced it, left one behind the latest.
  const discard = (topic: Topic, problem: Problem) => {
    const ids = attempts
      .filter((a) => a.topic === topic.id && a.problem === problem.id && !a.grade)
      .map((a) => a.id)
    attemptRecords.remove(...ids)
  }

  const owner = route.page === 'solve' ? enabled.find((f) => f.topic.id === route.topic) : undefined
  const target =
    route.page === 'solve' ? owner?.problems.find((p) => p.id === route.problem) : undefined

  // The list as last filtered, for the way back from a problem.
  const [list, setList] = useState<Route>({ page: 'problems' })
  if (route.page === 'problems' && href(route) !== href(list)) setList(route)
  // The same for the graded attempts.
  const [history, setHistory] = useState<Route>({ page: 'reports', section: 'coding' })
  if (route.page === 'reports' && route.section === 'coding' && href(route) !== href(history))
    setHistory(route)

  // The same for each library.
  const [libraries, setLibraries] = useState<Record<ItemList, Route>>({
    problems: { page: 'library', list: 'problems' },
    questions: { page: 'library', list: 'questions' },
  })
  if (route.page === 'library' && href(route) !== href(libraries[route.list]))
    setLibraries({ ...libraries, [route.list]: route })
  const storedProblems = useMemo(() => KINDS.problems.library(topics), [topics])
  const storedQuestions = useMemo(() => KINDS.questions.library(topics), [topics])
  // Said on the library page it was left for, until that page changes.
  const [notice, setNotice] = useState<{ at: string; text: string } | null>(null)
  if (notice && href(route) !== notice.at) setNotice(null)
  const addTo = (into: ItemList, record: TopicRecord, count: number) => {
    topicRecords.put({ ...record, updated_at: Date.now() })
    const to: Route = {
      page: 'library',
      list: into,
      filter: { topic: record.id },
      disabled: !record.enabled || undefined,
    }
    setNotice({ at: href(to), text: `Added ${plural(count, KINDS[into].noun)} to ${record.name}.` })
    navigate(to)
  }

  const deleteFrom = (from: ItemList, { topic, id }: LibraryEntry) => {
    updateTopic(topic.id, (t) => deleteItem(t, from, id))
    navigate(libraries[from])
  }

  const section = sectionOf(route)
  // Collapsed while moving between Settings pages; open again on coming back.
  const [settingsMenu, setSettingsMenu] = useState(true)
  if (!settingsMenu && section !== 'settings') setSettingsMenu(true)
  const topic = route.page === 'topic' ? topics.find((t) => t.id === route.id) : undefined
  const quiz = route.page === 'quiz' ? quizzes.find((q) => q.id === route.id) : undefined
  const graded =
    route.page === 'attempt'
      ? attempts.find((a): a is Attempt & { grade: Grade } => a.id === route.id && !!a.grade)
      : undefined
  const at = route.page === 'library-item' || route.page === 'edit-item' ? route : undefined
  const problemEntry =
    at?.list === 'problems' ? findEntry(storedProblems, at.topic, at.item) : undefined
  const questionEntry =
    at?.list === 'questions' ? findEntry(storedQuestions, at.topic, at.item) : undefined
  const entry: LibraryEntry | undefined = problemEntry ?? questionEntry
  const entryRecord = entry && topics.find((t) => t.id === entry.topic.id)
  const servedProblem = (attempt: Attempt): Route | undefined =>
    enabled.some(
      (f) => f.topic.id === attempt.topic && f.problems.some((p) => p.id === attempt.problem),
    )
      ? { page: 'solve', topic: attempt.topic, problem: attempt.problem }
      : undefined

  const inLibrary = (of: ItemList) =>
    (route.page === 'library' || route.page === 'library-item' || route.page === 'add-items') &&
    route.list === of

  const settings = (children: ReactNode) => (
    <div className="ws-page">
      <SubMenuPage
        label="Settings"
        side={{ open: settingsMenu, onToggle: () => setSettingsMenu(!settingsMenu) }}
        held={busy}
        items={[
          { label: 'Appearance', to: { page: 'appearance' }, current: route.page === 'appearance' },
          {
            label: 'Topics',
            to: { page: 'topics' },
            current: route.page === 'topics' || route.page === 'topic',
          },
          {
            label: 'Coding problems',
            to: libraries.problems,
            current: inLibrary('problems'),
          },
          { label: 'Quiz questions', to: libraries.questions, current: inLibrary('questions') },
        ]}
      >
        {children}
      </SubMenuPage>
    </div>
  )

  return (
    <div className="ws-app" data-ws-section={section}>
      <TopBar section={section} held={busy} />
      <main className="ws-main">
        {(saveError || storage.skipped > 0) && (
          <div className="ws-page pb-0">
            {saveError && (
              <Alert variant="warning" className="mb-0">
                Your work is not being saved: {saveError}
              </Alert>
            )}
            {storage.skipped > 0 && (
              <Alert variant="info" dismissible className="mb-0">
                {storage.skipped} saved records could not be read by this version of Whetstone and
                were not loaded.
              </Alert>
            )}
          </div>
        )}
        {route.page === 'home' && (
          <HomePage
            topics={enabled}
            attempts={attempts}
            quizzes={quizzes}
            onStart={start}
            onResume={resume}
          />
        )}
        {route.page === 'solve' &&
          (owner && target ? (
            <div className="ws-solve">
              <ProblemPage
                key={`${owner.topic.id}/${target.id}`}
                topic={owner.topic}
                problem={target}
                initial={latestAttempt(attempts, owner.topic.id, target.id)}
                attempts={attempts}
                runner={runner}
                onSave={attemptRecords.put}
                onBusy={setBusy}
                back={list}
              />
            </div>
          ) : (
            <div className="ws-page">
              <Missing what="This problem" back={list} />
            </div>
          ))}
        {route.page === 'problems' && (
          <div className="ws-page">
            <ProblemsPage
              topics={enabled}
              attempts={attempts}
              filter={route.filter ?? {}}
              onFilter={(filter) => replaceRoute({ page: 'problems', filter })}
              onStart={start}
              onResume={resume}
              onDiscard={discard}
            />
          </div>
        )}
        {route.page === 'quizzes' && (
          <div className="ws-page">
            <QuizzesPage
              topics={enabled}
              quizzes={quizzes}
              onStart={beginQuiz}
              onOpen={(id) => navigate({ page: 'quiz', id })}
              onDiscard={(id) => quizRecords.remove(id)}
            />
          </div>
        )}
        {route.page === 'quiz' && (
          <div className="ws-page">
            {quiz ? (
              <QuizPage
                key={quiz.id}
                quiz={quiz}
                onChange={(change) => updateQuiz(quiz.id, change)}
              />
            ) : (
              <Missing what="This quiz" back={{ page: 'quizzes' }} />
            )}
          </div>
        )}
        {(route.page === 'reports' || route.page === 'attempt') && (
          <div className="ws-page">
            <SubMenuPage
              label="Reports"
              items={[
                {
                  label: 'Coding problems',
                  to: history,
                  current: route.page === 'attempt' || route.section === 'coding',
                },
                {
                  label: 'Quizzes',
                  to: { page: 'reports', section: 'quizzes' },
                  current: route.page === 'reports' && route.section === 'quizzes',
                },
              ]}
            >
              {route.page === 'reports' && route.section === 'coding' && (
                <CodingReport
                  topics={topics}
                  attempts={attempts}
                  filter={route.filter ?? {}}
                  onFilter={(filter) =>
                    replaceRoute({ page: 'reports', section: 'coding', filter })
                  }
                />
              )}
              {route.page === 'reports' && route.section === 'quizzes' && (
                <QuizReport quizzes={quizzes} />
              )}
              {route.page === 'attempt' &&
                (graded ? (
                  <AttemptReport
                    key={graded.id}
                    attempt={graded}
                    problem={servedProblem(graded)}
                    back={history}
                  />
                ) : (
                  <Missing
                    what="This attempt"
                    back={history}
                    why="Only graded attempts are kept in the report."
                  />
                ))}
            </SubMenuPage>
          </div>
        )}
        {route.page === 'appearance' && settings(<AppearancePage />)}
        {route.page === 'topics' &&
          settings(
            <TopicsPage
              topics={topics}
              onCreate={createTopic}
              onEnable={(id, on) => updateTopic(id, (t) => ({ ...t, enabled: on }))}
            />,
          )}
        {route.page === 'topic' &&
          settings(
            topic ? (
              <TopicPage
                key={topic.id}
                topic={topic}
                onChange={(change) => updateTopic(topic.id, change)}
                onDelete={() => deleteTopic(topic.id)}
              />
            ) : (
              <Missing what="This topic" back={{ page: 'topics' }} />
            ),
          )}
        {route.page === 'library' &&
          settings(
            <LibraryPage
              key={route.list}
              list={route.list}
              entries={route.list === 'problems' ? storedProblems : storedQuestions}
              filter={route.filter ?? {}}
              disabled={route.disabled ?? false}
              notice={notice?.text}
              onDismiss={() => setNotice(null)}
              onFilter={(filter, disabled) =>
                replaceRoute({
                  page: 'library',
                  list: route.list,
                  filter,
                  disabled: disabled || undefined,
                })
              }
            />,
          )}
        {route.page === 'edit-item' &&
          (entry && entryRecord ? (
            <div className="ws-solve">
              <EditItemPage
                key={`${route.list}/${entry.topic.id}/${entry.id}`}
                list={route.list}
                record={entryRecord}
                entry={entry}
                runner={runner}
                back={itemPage(route.list, entry)}
                onBusy={setBusy}
                onSave={(next) => {
                  topicRecords.put({ ...next, updated_at: Date.now() })
                  navigate(itemPage(route.list, entry))
                }}
              />
            </div>
          ) : (
            <div className="ws-page">
              <Missing
                what={`This ${KINDS[route.list].noun}`}
                back={libraries[route.list]}
                why="It was deleted."
              />
            </div>
          ))}
        {route.page === 'add-items' &&
          settings(
            <AddItemsPage
              key={href(route)}
              list={route.list}
              topics={topics}
              initial={route}
              runner={runner}
              back={libraries[route.list]}
              onBusy={setBusy}
              onAdd={(record, count) => addTo(route.list, record, count)}
            />,
          )}
        {route.page === 'library-item' &&
          settings(
            route.list === 'problems' ? (
              problemEntry ? (
                <LibraryProblem
                  key={`${problemEntry.topic.id}/${problemEntry.id}`}
                  entry={problemEntry}
                  back={libraries.problems}
                  onTry={tryProblem}
                  onDelete={() => deleteFrom('problems', problemEntry)}
                />
              ) : (
                <Missing what="This problem" back={libraries.problems} why="It was deleted." />
              )
            ) : questionEntry ? (
              <LibraryQuestion
                key={`${questionEntry.topic.id}/${questionEntry.id}`}
                entry={questionEntry}
                back={libraries.questions}
                onDelete={() => deleteFrom('questions', questionEntry)}
              />
            ) : (
              <Missing what="This question" back={libraries.questions} why="It was deleted." />
            ),
          )}
      </main>
    </div>
  )
}

interface MissingProps {
  what: string
  back: Route
  why?: string
}

function Missing({ what, back, why = 'It was deleted, or its topic is disabled.' }: MissingProps) {
  return (
    <EmptyState page title={`${what} is not available`} text={why}>
      <Link className="btn btn-primary" to={back}>
        Go back
      </Link>
    </EmptyState>
  )
}

const findEntry = <T,>(entries: LibraryEntry<T>[], topic: string, id: string) =>
  entries.find((e) => e.topic.id === topic && e.id === id)

const itemPage = (list: ItemList, { topic, id }: LibraryEntry): Route => ({
  page: 'library-item',
  list,
  topic: topic.id,
  item: id,
})
