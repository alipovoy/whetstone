import userEvent from '@testing-library/user-event'
import { act, cleanup, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { TopicFile } from '@/content/schema'
import { startQuiz, submitQuiz, type Quiz } from '@/core/quiz'
import { topicFromFile } from '@/core/topics'
import { choiceQuestion, fakeRunner, quizOf, quizTopic, renderApp, reply } from './appTesting'

describe('quizzes', () => {
  const withQuestions = (quizzes: Quiz[] = []) =>
    renderApp(fakeRunner(), { topics: [topicFromFile(quizTopic, 0)], quizzes })
  const lastSaved = (put: ReturnType<typeof renderApp>) => put.quizzes.put.mock.lastCall![0]

  it('takes a quiz: answer, flag, review, submit, read the results', async () => {
    // Keeps the order of questions and options.
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const put = withQuestions()
    await userEvent.click(screen.getByRole('link', { name: 'Quizzes' }))
    expect(screen.getByLabelText('Number of questions')).toHaveValue(2)
    expect(screen.getByLabelText('Time limit breakdown')).toHaveTextContent(
      '4 min: 1 easy × 1 min + 1 hard × 3 min',
    )
    const before = Date.now()
    await userEvent.click(screen.getByRole('button', { name: 'Start quiz' }))
    expect(lastSaved(put).deadline).toBeGreaterThanOrEqual(before + 4 * 60_000)

    expect(screen.getByText('Text of pick-one')).toBeInTheDocument()
    const status = within(screen.getByRole('complementary', { name: 'Quiz status' }))
    expect(status.getByText('Time left')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: 'right' }))
    const flag = screen.getByRole('button', { name: 'Flag for review' })
    await userEvent.click(flag)
    expect(flag).toHaveAttribute('aria-pressed', 'true')
    expect(lastSaved(put)).toMatchObject({ picks: [[1], []], flagged: [true, false] })
    expect(status.getByRole('button', { name: 'Question 1, answered, flagged' })).toHaveAttribute(
      'aria-current',
      'step',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: 'a' }))
    const panel = screen.getByRole('complementary', { name: 'Quiz status' })
    expect(panel).toHaveTextContent('Answered 2')
    expect(panel).toHaveTextContent('Not answered 0')
    expect(panel).toHaveTextContent('Flagged 1')

    await userEvent.click(status.getByRole('button', { name: 'Submit quiz' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Submit the quiz?' }))
    expect(dialog.getByText('1 question flagged for review.')).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Keep working' }))
    await userEvent.click(status.getByRole('button', { name: 'Question 1, answered, flagged' }))
    expect(screen.getByText('Text of pick-one')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Flag for review' }))
    await userEvent.click(status.getByRole('button', { name: 'Submit quiz' }))
    expect(screen.getByText('Every question is answered and none is flagged.')).toBeInTheDocument()
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Submit quiz' }),
    )

    // A single choice weighs 1, a multiple choice 2: (100 + 2 × 50) / 3.
    expect(screen.getByRole('region', { name: 'Quiz result' })).toHaveTextContent('Score 67')
    const second = screen.getByRole('region', { name: 'Question 2' })
    expect(second).toHaveTextContent('Score 50')
    expect(second).toHaveTextContent('Why pick-all')
    expect(lastSaved(put).result).toMatchObject({ scores: [100, 50], score: 67 })
    const report = screen.getByRole('region', { name: 'Quiz result' })
    expect(report).toHaveTextContent('1 correct, 1 partly correct, 0 wrong or not answered')
    expect(screen.getByRole('heading', { name: 'Quiz result' })).toHaveFocus()
    expect(report).toHaveTextContent(/Time used\s*\d+:\d\d of 4:00/)
    expect(report).toHaveTextContent('Topic, 2 questions,')
    expect(screen.getByRole('region', { name: 'Score by concept' })).toHaveTextContent(
      'CTopic, 2 questions67',
    )
    await userEvent.click(screen.getByRole('switch', { name: 'Not fully correct only' }))
    expect(screen.queryByRole('region', { name: 'Question 1' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Question 2' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Build another quiz' }))
    expect(screen.getByRole('form', { name: 'New quiz' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('link', { name: 'Reports, Quizzes' }))
    expect(screen.getByRole('region', { name: 'Past quizzes' })).toHaveTextContent(
      'Topic, 2 questions',
    )
  })

  it('builds a quiz from topics, areas, types, difficulty and a count, timed or not', async () => {
    const other: TopicFile = {
      topic: { id: 'u', name: 'Other', concepts: [{ id: 'c', name: 'C', group: 'H' }] },
      problems: [],
      questions: [
        choiceQuestion('u1', 'single', ['x', 'y'], [0], 'Medium'),
        choiceQuestion('u2', 'single', ['x', 'y'], [1], 'Medium'),
        choiceQuestion('u3', 'multiple', ['x', 'y', 'z'], [0, 1], 'Easy'),
      ],
    }
    const put = renderApp(fakeRunner(), {
      topics: [topicFromFile(quizTopic, 0), topicFromFile(other, 1)],
    })
    await userEvent.click(screen.getByRole('link', { name: 'Quizzes' }))
    const form = within(screen.getByRole('form', { name: 'New quiz' }))
    const count = form.getByLabelText('Number of questions')
    const breakdown = () => form.getByLabelText('Time limit breakdown')
    expect(form.getByText('5 questions match')).toBeInTheDocument()
    expect(count).toHaveValue(5)
    expect(breakdown()).toHaveTextContent(
      '9 min: 2 easy × 1 min + 2 medium × 2 min + 1 hard × 3 min',
    )

    const chip = (group: string, name: string | RegExp) =>
      within(form.getByRole('group', { name: group })).getByRole('button', { name })
    await userEvent.click(form.getByRole('button', { name: 'Only Other' }))
    expect(form.getByText('3 questions match')).toBeInTheDocument()
    await userEvent.click(chip('Difficulty', 'Medium'))
    expect(form.getByText('1 question match')).toBeInTheDocument()
    expect(form.getByRole('checkbox', { name: 'Other 1 question' })).toBeChecked()
    await userEvent.click(form.getByRole('checkbox', { name: /^Other/ }))
    expect(form.getByText(/No questions match/)).toBeInTheDocument()
    expect(form.getByRole('button', { name: 'Start quiz' })).toBeDisabled()
    await userEvent.click(form.getByRole('checkbox', { name: /^Other/ }))
    await userEvent.click(chip('Difficulty', 'Medium'))
    await userEvent.click(chip('Question types', 'Multiple choice'))
    expect(form.getByText('2 questions match')).toBeInTheDocument()

    await userEvent.clear(count)
    await userEvent.type(count, '99')
    expect(form.getByRole('button', { name: 'More questions' })).toBeDisabled()
    await userEvent.tab()
    expect(count).toHaveValue(2)
    await userEvent.click(form.getByRole('button', { name: 'Fewer questions' }))
    expect(count).toHaveValue(1)
    expect(form.getByRole('button', { name: 'Fewer questions' })).toBeDisabled()
    expect(breakdown()).toHaveTextContent('2 min: 1 medium × 2 min')
    await userEvent.click(form.getByRole('switch', { name: 'Time limit' }))
    expect(breakdown()).toHaveTextContent('No time limit')
    await userEvent.click(form.getByRole('button', { name: 'Start quiz' }))
    expect(lastSaved(put).questions).toHaveLength(1)
    expect(lastSaved(put).deadline).toBeUndefined()
  })

  const inArea = (id: string, concept: string) => ({
    ...choiceQuestion(id, 'single', ['x', 'y'], [0]),
    concepts: [concept],
  })
  const python: TopicFile = {
    topic: {
      id: 'p',
      name: 'Python',
      concepts: [
        { id: 'c', name: 'Type hints', group: 'Types' },
        { id: 'd', name: 'Decorators', group: 'Syntax' },
      ],
    },
    problems: [],
    questions: [inArea('p1', 'c'), inArea('p2', 'c'), inArea('p3', 'd')],
  }
  const advanced: TopicFile = {
    topic: {
      id: 'a',
      name: 'Advanced',
      concepts: [{ id: 'c', name: 'Generics', group: 'Types' }],
    },
    problems: [],
    questions: [inArea('a1', 'c')],
  }
  const stored = { topics: [topicFromFile(python, 0), topicFromFile(advanced, 1)] }

  it('chooses areas within a topic, and starts from the choices of the last quiz', async () => {
    const put = renderApp(fakeRunner(), stored, { page: 'quizzes' })
    const form = within(screen.getByRole('form', { name: 'New quiz' }))
    expect(form.getByText('4 questions match')).toBeInTheDocument()
    expect(form.queryByRole('list', { name: 'Areas of Python' })).toBeNull()
    await userEvent.click(form.getByRole('button', { name: 'Areas of Python' }))
    await userEvent.click(form.getByRole('button', { name: 'Only Types in Python' }))
    // The same area name in another topic is another area.
    expect(form.getByText('2 questions match')).toBeInTheDocument()
    expect(form.getByRole('checkbox', { name: /^Python/ })).toBePartiallyChecked()
    expect(form.getByRole('checkbox', { name: /^Advanced/ })).not.toBeChecked()
    await userEvent.click(form.getByRole('checkbox', { name: 'Syntax 1 question' }))
    expect(form.getByRole('checkbox', { name: /^Python/ })).toBeChecked()
    await userEvent.click(form.getByRole('checkbox', { name: /^Advanced/ }))
    expect(form.getByText('4 questions match')).toBeInTheDocument()
    await userEvent.click(form.getByRole('button', { name: 'None' }))
    expect(form.getByText(/No questions match/)).toBeInTheDocument()
    await userEvent.click(form.getByRole('button', { name: 'All' }))
    await userEvent.click(form.getByRole('checkbox', { name: 'Syntax 1 question' }))
    await userEvent.click(form.getByRole('switch', { name: 'Time limit' }))
    await userEvent.click(form.getByRole('button', { name: 'Start quiz' }))
    expect(put.quizzes.put.mock.lastCall![0].questions).toHaveLength(3)

    cleanup()
    renderApp(fakeRunner(), stored, { page: 'quizzes' })
    const again = within(screen.getByRole('form', { name: 'New quiz' }))
    expect(again.getByText('3 questions match')).toBeInTheDocument()
    expect(again.getByRole('list', { name: 'Areas of Python' })).toBeInTheDocument()
    expect(again.getByRole('checkbox', { name: 'Syntax 1 question' })).not.toBeChecked()
    expect(again.getByRole('switch', { name: 'Time limit' })).not.toBeChecked()
  })

  it('searches topics, areas and concepts, and offers to add questions on a missing subject', async () => {
    const put = renderApp(fakeRunner(), stored, { page: 'quizzes' })
    const form = within(screen.getByRole('form', { name: 'New quiz' }))
    const search = form.getByRole('searchbox', { name: 'Search topics, areas and concepts' })
    await userEvent.type(search, 'decor{Enter}')
    expect(put.quizzes.put).not.toHaveBeenCalled()
    expect(form.queryByRole('checkbox', { name: /^Advanced/ })).toBeNull()
    const areas = within(form.getByRole('list', { name: 'Areas of Python' }))
    expect(areas.getAllByRole('checkbox')).toHaveLength(1)
    expect(areas.getByRole('checkbox', { name: /^Syntax/ })).toHaveAccessibleName(
      'Syntax 1 question Decorators',
    )
    await userEvent.click(form.getByRole('button', { name: 'Only Syntax in Python' }))
    expect(form.getByText('1 question match')).toBeInTheDocument()
    await userEvent.clear(search)
    expect(form.getByRole('checkbox', { name: /^Advanced/ })).not.toBeChecked()

    await userEvent.type(search, 'graphql')
    expect(form.getByText(/No topic, area or concept matches “graphql”/)).toBeInTheDocument()
    await userEvent.click(form.getByRole('link', { name: 'Add questions about it' }))
    expect(screen.getByLabelText('Special request')).toHaveValue('graphql')
  })

  it('gives a timed quiz of some of the matching questions the limit it showed', async () => {
    const put = withQuestions()
    await userEvent.click(screen.getByRole('link', { name: 'Quizzes' }))
    const form = within(screen.getByRole('form', { name: 'New quiz' }))
    await userEvent.click(form.getByRole('button', { name: 'Fewer questions' }))
    const minutes = Number(
      /^(\d+) min/.exec(form.getByLabelText('Time limit breakdown').textContent!)![1],
    )
    await userEvent.click(form.getByRole('button', { name: 'Start quiz' }))
    const quiz = lastSaved(put)
    expect(quiz.questions).toHaveLength(1)
    expect(minutes).toBe(quiz.questions[0].difficulty === 'Hard' ? 3 : 1)
    expect(quiz.deadline! - quiz.started_at).toBe(minutes * 60_000)
  })

  it('resumes a quiz in progress, or discards it to start another', async () => {
    const running = startQuiz(crypto.randomUUID(), quizOf(['single']), 0)
    const put = withQuestions([running])
    await userEvent.click(screen.getByRole('link', { name: 'Quizzes' }))
    expect(screen.getByText(/Quiz in progress: 0 of 1 answered/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Resume' }))
    expect(screen.getByText('Question 1 of 1')).toBeInTheDocument()
    const status = screen.getByRole('complementary', { name: 'Quiz status' })
    expect(status).toHaveTextContent('No time limit')
    await userEvent.click(within(status).getByRole('button', { name: 'Submit quiz' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('1 question not answered.')
    await userEvent.click(screen.getByRole('button', { name: 'Keep working' }))

    await userEvent.click(screen.getByRole('link', { name: 'Quizzes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Start quiz' }))
    await reply('Discard the quiz in progress and start a new one?', 'Discard and start')
    expect(put.quizzes.delete).toHaveBeenCalledWith(running.id)
    expect(lastSaved(put).questions).toHaveLength(2)
  })

  it('reports an untimed quiz', async () => {
    const quiz = startQuiz(crypto.randomUUID(), quizOf(['single']), 0)
    withQuestions([submitQuiz(quiz, [], 0, 60_000)])
    await userEvent.click(screen.getByRole('link', { name: 'Reports' }))
    const menu = screen.getByRole('navigation', { name: 'Reports' })
    await userEvent.click(within(menu).getByRole('link', { name: 'Quizzes' }))
    await userEvent.click(screen.getByRole('link', { name: /^Open quiz/ }))
    const report = screen.getByRole('region', { name: 'Quiz result' })
    expect(report).toHaveTextContent('Time usedNo time limit')
    expect(report).toHaveTextContent('0 correct, 0 partly correct, 1 wrong or not answered')
    await userEvent.click(screen.getByRole('switch', { name: 'Not fully correct only' }))
    expect(screen.getByRole('region', { name: 'Question 1' })).toBeInTheDocument()
  })

  it('closes the submit dialog when time runs out and shows the result', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const quiz = startQuiz(crypto.randomUUID(), quizOf(['single'], true), Date.now())
    withQuestions([quiz])
    await user.click(screen.getByRole('link', { name: 'Quizzes' }))
    await user.click(screen.getByRole('button', { name: 'Resume' }))
    await user.click(screen.getByRole('button', { name: 'Submit quiz' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(quiz.deadline! - Date.now()))
    expect(await screen.findByRole('region', { name: 'Quiz result' })).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.body).not.toHaveClass('modal-open')
  })

  it('submits a quiz whose deadline has passed', async () => {
    const expired = startQuiz(
      crypto.randomUUID(),
      quizOf(['single'], true),
      Date.now() - 2 * 60_000,
    )
    const put = withQuestions([expired])
    await vi.waitFor(() => expect(lastSaved(put).result).toMatchObject({ score: 0 }))
  })

  it('marks a question practice when a quiz with it was submitted within the window', async () => {
    const at = Date.now() - 60_000
    const done = submitQuiz(startQuiz(crypto.randomUUID(), quizOf(['single']), at), [], 0, at)
    const expired = startQuiz(crypto.randomUUID(), quizOf(['single'], true), at)
    const put = withQuestions([done, expired])
    await vi.waitFor(() =>
      expect(lastSaved(put)).toMatchObject({ id: expired.id, result: { practice: [true] } }),
    )
  })

  it('submits a timed quiz while another, untimed, runs too (started in another tab)', async () => {
    const untimed = startQuiz(crypto.randomUUID(), quizOf(['single']), Date.now())
    const expired = startQuiz(
      crypto.randomUUID(),
      quizOf(['single'], true),
      Date.now() - 2 * 60_000,
    )
    const put = withQuestions([untimed, expired])
    await vi.waitFor(() =>
      expect(lastSaved(put)).toMatchObject({ id: expired.id, result: { score: 0 } }),
    )
  })
})
