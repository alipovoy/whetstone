import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Alert } from 'react-bootstrap'
import {
  carryReference,
  problemAttempts,
  startAttempt,
  type Attempt,
  type Grade,
} from '@/core/attempt'
import { findProblem } from '@/core/problems'
import { startQuiz, submitQuiz, type Quiz, type QuizSetup } from '@/core/quiz'
import type { LibraryEntry } from '@/core/library'
import type { ImportPlan } from '@/core/backup'
import {
  deleteItem,
  byCreation,
  newTopic,
  served,
  type ItemList,
  type TopicRecord,
} from '@/core/topics'
import type { Problem, Topic } from '@/content/schema'
import type { Runner } from '@/runner/pyodide'
import { AskDialog } from './Ask'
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
import {
  href,
  navigate,
  replaceRoute,
  sectionOf,
  useLastRoute,
  useRoute,
  type Route,
} from './route'
import { AttemptReport, CodingReport, ConceptReport, QuizReport } from './ReportsPages'
import { AppearancePage, PracticePage } from './SectionPages'
import { DataPage } from './DataPage'
import { setAppearance } from './theme'
import { AddItemsPage } from './AddItemsPage'
import { EditItemPage } from './EditItemPage'
import { EmptyState } from './EmptyState'
import { practiceDays } from './settings'
import { useRecords, type RecordStore } from './useRecords'

export interface AppStorage {
  store: {
    attempts: RecordStore<Attempt>
    topics: RecordStore<TopicRecord>
    quizzes: RecordStore<Quiz>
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
  const route = useRoute()

  // Built-ins the user has not changed are refreshed on upgrade, so every change by the user is stamped.
  const touched = (topic: TopicRecord): TopicRecord => ({ ...topic, updated_at: Date.now() })
  const saveTopic = (topic: TopicRecord) => topicRecords.put(touched(topic))
  const updateTopic = (id: string, change: (topic: TopicRecord) => TopicRecord) =>
    topicRecords.update(id, (t) => touched(change(t)))
  const createTopic = (name: string) => {
    const topic = newTopic(crypto.randomUUID(), name, Date.now())
    topicRecords.put(topic)
    navigate({ page: 'topic', id: topic.id })
  }
  const deleteTopic = (id: string) => {
    topicRecords.remove(id)
    navigate({ page: 'topics' })
  }

  // Imported records keep their own times, so a later import compares them as exported.
  const importData = (plan: ImportPlan) => {
    topicRecords.put(...plan.topics.added, ...plan.topics.updated)
    attemptRecords.put(...plan.attempts.added, ...plan.attempts.updated)
    quizRecords.put(...plan.quizzes.added, ...plan.quizzes.updated)
    setAppearance(plan.appearance)
  }
  const resetData = (builtIns: TopicRecord[], erase: boolean) => {
    const kept = new Set(builtIns.map((t) => t.id))
    topicRecords.remove(...topics.filter((t) => !kept.has(t.id)).map((t) => t.id))
    topicRecords.put(...builtIns)
    if (!erase) return
    attemptRecords.clear()
    quizRecords.clear()
  }

  const updateQuiz = quizRecords.update
  const submit = useCallback(
    (id: string) => updateQuiz(id, (q, all) => submitQuiz(q, all, practiceDays.load(), Date.now())),
    [updateQuiz],
  )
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
    const timer = setTimeout(() => submit(timedId), Math.max(0, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [timedId, deadline, submit])

  const enabled = useMemo(
    () =>
      byCreation(topics)
        .filter((t) => t.enabled)
        .map(served),
    [topics],
  )

  // An open attempt is resumed, so trying a problem never throws away work.
  // The address of a problem opens its latest attempt, so starting one saves it first.
  const attemptsOf = useMemo(() => problemAttempts(attempts), [attempts])
  const tryProblem = (topic: Topic, problem: Problem) => {
    const { latest } = attemptsOf(topic.id, problem.id)
    if (!latest || latest.grade)
      attemptRecords.put(
        startAttempt(crypto.randomUUID(), topic.id, problem, problem.starter_code, Date.now()),
      )
    navigate({ page: 'solve', topic: topic.id, problem: problem.id })
  }
  // Every open attempt goes: Start over, before Discard replaced it, left one behind the latest.
  const discard = (topic: Topic, problem: Problem) => {
    const open = attempts.filter(
      (a) => a.topic === topic.id && a.problem === problem.id && !a.grade,
    )
    const seen = carryReference(open, attemptsOf(topic.id, problem.id).graded, Date.now())
    attemptRecords.remove(...open.map((a) => a.id))
    if (seen) attemptRecords.put(seen)
  }

  const solving =
    route.page === 'solve' ? findProblem(enabled, route.topic, route.problem) : undefined
  const solvingAttempts = solving && attemptsOf(solving.topic.id, solving.problem.id)

  const list = useLastRoute(route, { page: 'problems' }, (r) => r.page === 'problems')
  const history = useLastRoute(
    route,
    { page: 'reports', section: 'coding' },
    (r) => r.page === 'reports' && r.section === 'coding',
  )
  // The report an attempt was opened from, which it is shown under.
  const openedFrom = useLastRoute(
    route,
    { page: 'reports', section: 'coding' },
    (r) => r.page === 'reports' && (r.section === 'concepts' || r.section === 'coding'),
  )
  const shownReport = route.page === 'attempt' ? openedFrom : route
  const reportSection = shownReport.page === 'reports' ? shownReport.section : undefined
  const library = (of: ItemList): Route => ({ page: 'library', list: of })
  const isLibrary = (of: ItemList) => (r: Route) => r.page === 'library' && r.list === of
  const libraries: Record<ItemList, Route> = {
    problems: useLastRoute(route, library('problems'), isLibrary('problems')),
    questions: useLastRoute(route, library('questions'), isLibrary('questions')),
  }
  const storedProblems = useMemo(() => KINDS.problems.library(topics), [topics])
  const storedQuestions = useMemo(() => KINDS.questions.library(topics), [topics])
  // Said on the library page it was left for, until that page changes.
  const [notice, setNotice] = useState<{ at: string; text: string } | null>(null)
  if (notice && href(route) !== notice.at) setNotice(null)
  const addTo = (into: ItemList, record: TopicRecord, count: number) => {
    saveTopic(record)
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
  // Python is fetched only where problems are solved or checked, not for quizzes or settings.
  const python =
    section === 'coding' ||
    ((route.page === 'add-items' || route.page === 'edit-item') && route.list === 'problems')
  useEffect(() => {
    if (python) runner.warmUp()
  }, [python, runner])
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
    findProblem(enabled, attempt.topic, attempt.problem)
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
        items={[
          { label: 'Appearance', to: { page: 'appearance' }, current: route.page === 'appearance' },
          { label: 'Practice', to: { page: 'practice' }, current: route.page === 'practice' },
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
          { label: 'Your data', to: { page: 'data' }, current: route.page === 'data' },
        ]}
      >
        {children}
      </SubMenuPage>
    </div>
  )

  return (
    <div className="ws-app" data-ws-section={section}>
      <TopBar section={section} />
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
          <HomePage topics={enabled} attempts={attempts} quizzes={quizzes} onTry={tryProblem} />
        )}
        {route.page === 'not-found' && (
          <div className="ws-page">
            <EmptyState page title="Page not found" text="Nothing is at this address.">
              <Link className="btn btn-primary" to={{ page: 'home' }}>
                Go to the home page
              </Link>
            </EmptyState>
          </div>
        )}
        {route.page === 'solve' &&
          (solving ? (
            <div className="ws-solve">
              <ProblemPage
                key={`${solving.topic.id}/${solving.problem.id}`}
                topic={solving.topic}
                problem={solving.problem}
                initial={solvingAttempts?.latest}
                last={solvingAttempts?.graded}
                attempts={attempts}
                conceptsEarned={solvingAttempts?.conceptsEarned ?? false}
                runner={runner}
                onSave={attemptRecords.put}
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
              onTry={tryProblem}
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
                onSubmit={() => submit(quiz.id)}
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
                  label: 'Concepts',
                  to: { page: 'reports', section: 'concepts' },
                  current: reportSection === 'concepts',
                },
                {
                  label: 'Coding problems',
                  to: history,
                  current: reportSection === 'coding',
                },
                {
                  label: 'Quizzes',
                  to: { page: 'reports', section: 'quizzes' },
                  current: reportSection === 'quizzes',
                },
              ]}
            >
              {route.page === 'reports' && route.section === 'concepts' && (
                <ConceptReport topics={topics} attempts={attempts} quizzes={quizzes} />
              )}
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
                    back={openedFrom}
                  />
                ) : (
                  <Missing
                    what="This attempt"
                    back={openedFrom}
                    why="Only graded attempts are kept in the report."
                  />
                ))}
            </SubMenuPage>
          </div>
        )}
        {route.page === 'appearance' && settings(<AppearancePage />)}
        {route.page === 'practice' && settings(<PracticePage />)}
        {route.page === 'data' &&
          settings(
            <DataPage
              saved={{ topics, attempts, quizzes }}
              runner={runner}
              onImport={importData}
              onReset={resetData}
            />,
          )}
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
                onSave={(next) => {
                  saveTopic(next)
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
      <AskDialog />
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
