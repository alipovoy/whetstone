import userEvent from '@testing-library/user-event'
import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { TopicFile } from '@/content/schema'
import { AttemptSchema, startAttempt } from '@/core/attempt'
import { DAY_MS } from '@/core/practice'
import { topicFromFile } from '@/core/topics'
import { navigate } from './route'
import {
  conceptsToggle,
  enter,
  fakeRunner,
  graded,
  gradedAttempt,
  mainLink,
  problem,
  problemRow,
  quizTopic,
  renderApp,
  reply,
  startFirst,
  topic,
} from './appTesting'

describe('App', () => {
  it('lists the problems, opens one on Start with its statement sanitized, and warms up Python', async () => {
    const runner = fakeRunner()
    renderApp(runner)
    expect(runner.warmUp).toHaveBeenCalled()
    expect(screen.queryByText('Python is ready')).toBeNull()
    expect(problemRow('First problem')).toHaveTextContent('Easy')
    expect(screen.queryByRole('button', { name: /Resume/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Start First problem' }))
    expect(screen.getByRole('heading', { name: /First problem/ })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Python is ready')
    expect(screen.getByText('x').tagName).toBe('STRONG')
    expect(document.querySelector('[onerror]')).toBeNull()
  })

  it('shows the topic of a problem and each of its concepts', () => {
    const concepts = [...topic.topic.concepts, { id: 'd', name: 'D', group: 'H' }]
    const both = { ...problem('both', 'Both concepts'), concepts: ['c', 'd'] }
    renderApp(fakeRunner(), {
      topics: [
        topicFromFile({ ...topic, topic: { ...topic.topic, concepts }, problems: [both] }, 0),
      ],
    })
    const row = problemRow('Both concepts')
    expect(row).toHaveTextContent('Topic')
    expect(
      within(within(row).getByRole('list', { name: 'Concepts' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['C', 'D'])
  })

  it('hides the concepts when set in Practice, until a hint is opened', async () => {
    renderApp(fakeRunner(), {}, { page: 'practice' })
    await userEvent.click(screen.getByRole('switch', { name: /Hide concepts/ }))
    expect(localStorage.getItem('whetstone.concepts')).toBe('hidden')
    await userEvent.click(mainLink('Coding problems'))
    expect(within(problemRow('First problem')).queryByRole('list', { name: 'Concepts' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Start First problem' }))
    expect(screen.queryByRole('list', { name: 'Concepts' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /Show hint 1/ }))
    expect(screen.getByRole('list', { name: 'Concepts' })).toHaveTextContent('C')
  })

  it('shows the concepts of a solved problem while they are hidden, also after a failed grade', () => {
    localStorage.setItem('whetstone.concepts', 'hidden')
    const solved = gradedAttempt(0, { passed: true })
    const failed = gradedAttempt(0, { passed: false, at: 3 })
    renderApp(fakeRunner(), { attempts: [solved, failed] })
    expect(
      within(problemRow('First problem')).getByRole('list', { name: 'Concepts' }),
    ).toBeInTheDocument()
    expect(
      within(problemRow('Second problem')).queryByRole('list', { name: 'Concepts' }),
    ).toBeNull()
  })

  it('runs only the visible tests', async () => {
    const runner = fakeRunner()
    await startFirst(runner)
    await userEvent.click(screen.getByRole('button', { name: 'Run tests' }))
    expect(runner.test).toHaveBeenCalledWith('def f(x):\n    pass', topic.problems[0].tests, [
      'test_a',
    ])
  })

  it('grades all tests, shows the score and only the first line of a hidden failure', async () => {
    const runner = fakeRunner()
    await startFirst(runner)
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    const grade = await screen.findByRole('region', { name: 'Grade' })
    expect(runner.test).toHaveBeenCalledWith(expect.any(String), expect.any(String), [])
    expect(within(grade).getByRole('heading')).toHaveTextContent('Score: 50 / 100')
    expect(grade).toHaveTextContent('1 of 2 tests passed')
    expect(grade).toHaveTextContent('test_a — Visible case')
    expect(grade).toHaveTextContent('Hidden test')
    expect(grade).toHaveTextContent('AssertionError: wrong')
    expect(grade).not.toHaveTextContent('hidden_tests.py')
    expect(grade).not.toHaveTextContent('Secret case')
    // Grading the same code again would start a new attempt without its hints and time.
    expect(screen.getByRole('button', { name: 'Grade' })).toBeDisabled()
    enter('Solution code', 'def f(x):\n    return x')
    expect(screen.getByRole('button', { name: 'Grade' })).toBeEnabled()
  })

  it('runs the visible tests on Ctrl+Enter and grades on Ctrl+Shift+Enter in the editor', async () => {
    const runner = fakeRunner()
    await startFirst(runner)
    expect(screen.getByRole('button', { name: 'Run tests' })).toHaveAttribute(
      'aria-keyshortcuts',
      'Control+Enter',
    )
    expect(screen.getByRole('button', { name: 'Grade' })).toHaveTextContent('Ctrl+Shift+Enter')
    await userEvent.click(screen.getByRole('textbox', { name: 'Solution code' }))
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    expect(runner.test).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), ['test_a'])
    await userEvent.keyboard('{Control>}{Shift>}{Enter}{/Shift}{/Control}')
    expect(await screen.findByRole('region', { name: 'Grade' })).toHaveTextContent('Score: 50')
    // Neither key reached the editor, where Mod-Enter would insert a blank line.
    expect(runner.test).toHaveBeenLastCalledWith('def f(x):\n    pass', expect.any(String), [])
    await userEvent.keyboard('{Control>}{Shift>}{Enter}{/Shift}{/Control}')
    expect(runner.test).toHaveBeenCalledTimes(2)
  })

  it('scores a grade that runs out of time as 0', async () => {
    const runner = fakeRunner()
    runner.test.mockResolvedValueOnce({
      ran: true,
      tests: [],
      stdout: '',
      error: 'Time limit exceeded',
    })
    await startFirst(runner)
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    const grade = await screen.findByRole('region', { name: 'Grade' })
    expect(grade).toHaveTextContent('Score: 0 / 100')
    expect(grade).toHaveTextContent('Time limit exceeded')
  })

  it('keeps the attempt open when Python cannot start a grade', async () => {
    const runner = fakeRunner()
    runner.test.mockResolvedValueOnce({ ran: false, error: 'Python failed to load: offline' })
    await startFirst(runner)
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    expect(await screen.findByText('Python failed to load: offline')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Grade' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Grade' })).toBeEnabled()
  })

  it('shows only the first line of an error in the tests module', async () => {
    const runner = fakeRunner()
    runner.test.mockResolvedValueOnce({
      ran: true,
      tests: [],
      stdout: '',
      testsError: "ImportError: cannot import name 'f'\n  hidden_tests.py, line 1, in <module>",
    })
    await startFirst(runner)
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    const grade = await screen.findByRole('region', { name: 'Grade' })
    expect(grade).toHaveTextContent("ImportError: cannot import name 'f'")
    expect(grade).not.toHaveTextContent('hidden_tests.py')
  })

  it('shows the output of a run', async () => {
    await startFirst()
    await userEvent.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByRole('region', { name: 'Output' })).toHaveTextContent('hello')
  })

  it('collapses the results, remembers it, and opens them for the next result', async () => {
    await startFirst()
    await userEvent.click(screen.getByRole('button', { name: 'Run tests' }))
    const toggle = await screen.findByRole('button', { name: /^Results/ })
    expect(toggle).toHaveTextContent('Tests 1 of 2 passed')
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('region', { name: 'Test results' })).toBeNull()
    expect(localStorage.getItem('whetstone.results')).toBe('collapsed')

    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    await screen.findByRole('region', { name: 'Grade' })
    expect(screen.getByRole('button', { name: /^Results/ })).toHaveTextContent('Score 50')
    expect(localStorage.getItem('whetstone.results')).toBe('collapsed')
  })

  it('opens a problem with the results collapsed when last left so', () => {
    localStorage.setItem('whetstone.results', 'collapsed')
    const done = gradedAttempt(0)
    renderApp(fakeRunner(), { attempts: [done] }, { page: 'solve', topic: 't', problem: 'one' })
    const toggle = screen.getByRole('button', { name: /^Results/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('Score 50')
    expect(screen.queryByRole('region', { name: 'Grade' })).toBeNull()
  })

  it('returns to the problem list from the menu, and Home from the logo', async () => {
    await startFirst()
    await userEvent.click(mainLink('Coding problems'))
    expect(problemRow('Second problem')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Whetstone' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Practice')
    expect(window.location.hash).toBe('#/')
  })

  it('marks the menu item of the current page', async () => {
    renderApp(fakeRunner())
    const menu = () => within(screen.getByRole('navigation', { name: 'Main' }))
    const current = () => menu().getByRole('link', { current: 'page' })
    expect(current()).toHaveTextContent('Coding problems')
    await userEvent.click(menu().getByRole('link', { name: 'Settings' }))
    expect(current()).toHaveTextContent('Settings')
    await userEvent.click(menu().getByRole('link', { name: 'Reports' }))
    expect(current()).toHaveTextContent('Reports')
    await userEvent.click(menu().getByRole('link', { name: 'Quizzes' }))
    expect(current()).toHaveTextContent('Quizzes')
  })

  it('lowers the maximum score with each hint and caps the grade', async () => {
    const runner = fakeRunner()
    runner.test.mockResolvedValueOnce({
      ...graded,
      tests: graded.tests.map((t) => ({ ...t, passed: true })),
    })
    await startFirst(runner)
    await userEvent.click(screen.getByRole('button', { name: 'Show hint 1 (max score 90)' }))
    await userEvent.click(screen.getByRole('button', { name: 'Show hint 2 (max score 75)' }))
    expect(screen.getByRole('region', { name: 'Hints' })).toHaveTextContent('Hint 2. 2')
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    const grade = await screen.findByRole('region', { name: 'Grade' })
    expect(grade).toHaveTextContent('Score: 75 / 100')
    expect(grade).toHaveTextContent('hints capped the score at 75')
  })

  it('saves the attempt, then shows the reference solution and the last score after a grade', async () => {
    const put = await startFirst()
    expect(put).toHaveBeenCalledWith(expect.objectContaining({ problem: 'one', hints_used: 0 }))
    expect(screen.queryByText('Reference solution')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    await screen.findByRole('region', { name: 'Grade' })
    expect(put).toHaveBeenLastCalledWith(
      expect.objectContaining({ problem: 'one', grade: expect.objectContaining({ score: 50 }) }),
    )
    expect(screen.getByText('Reference solution')).toBeInTheDocument()
    await userEvent.click(mainLink('Coding problems'))
    expect(problemRow('First problem')).toHaveTextContent('Last score 50')
  })

  it('records opening the reference on the graded attempt and marks the next grade practice', async () => {
    const done = gradedAttempt(0)
    const put = renderApp(
      fakeRunner(),
      { attempts: [done] },
      { page: 'solve', topic: 't', problem: 'one' },
    )
    expect(screen.getByRole('region', { name: 'Grade' })).not.toHaveTextContent('Practice')
    await userEvent.click(screen.getByText('Reference solution'))
    expect(put).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: done.id, reference_opened_at: expect.any(Number) }),
    )

    enter('Solution code', 'def f(x):\n    return x')
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Grade' })).toHaveTextContent('Practice'),
    )
    expect(put.mock.lastCall![0]).toMatchObject({ grade: { practice: true } })

    await userEvent.click(mainLink('Reports'))
    const reports = within(screen.getByRole('navigation', { name: 'Reports' }))
    await userEvent.click(reports.getByRole('link', { name: 'Coding problems' }))
    const [latest, first] = within(
      screen.getByRole('region', { name: 'Graded attempts' }),
    ).getAllByRole('listitem')
    expect(latest).toHaveTextContent('Practice')
    expect(first).not.toHaveTextContent('Practice')
    await userEvent.click(within(latest).getByRole('link', { name: 'First problem' }))
    expect(screen.getByText(/doesn't count toward the concept status/)).toBeInTheDocument()
  })

  it('grades with the practice window set in Practice', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(10 * DAY_MS)
    const put = renderApp(fakeRunner(), { attempts: [gradedAttempt(0)] }, { page: 'practice' })
    expect(screen.getByRole('radio', { name: '3 days' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: '30 days' }))
    expect(localStorage.getItem('whetstone.practice-days')).toBe('30')

    act(() => navigate({ page: 'solve', topic: 't', problem: 'one' }))
    enter('Solution code', 'def f(x):\n    return x')
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    await waitFor(() => expect(put.mock.lastCall![0]).toMatchObject({ grade: { practice: true } }))
    await userEvent.click(mainLink('Reports'))
    expect(screen.getByText(/an answer within 30 days of the question's last quiz/)).toBeVisible()
  })

  it('counts a reference left open from an earlier attempt as just seen', async () => {
    let clock = 10 * DAY_MS
    vi.spyOn(Date, 'now').mockImplementation(() => clock)
    const put = renderApp(
      fakeRunner(),
      { attempts: [gradedAttempt(0)] },
      { page: 'solve', topic: 't', problem: 'one' },
    )
    await userEvent.click(screen.getByText('Reference solution'))
    clock += 4 * DAY_MS
    enter('Solution code', 'def f(x):\n    return x')
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    await waitFor(() => expect(put.mock.lastCall![0]).toMatchObject({ grade: { practice: true } }))
  })

  it('keeps the reference opened on discarded work, so the next grade is practice', async () => {
    const put = renderApp(
      fakeRunner(),
      { attempts: [gradedAttempt(0)] },
      { page: 'solve', topic: 't', problem: 'one' },
    )
    enter('Solution code', 'def f(x):\n    return x')
    await userEvent.click(screen.getByText('Reference solution'))
    await userEvent.click(mainLink('Coding problems'))
    await userEvent.click(screen.getByRole('button', { name: 'Discard First problem' }))
    await reply('Discard your work on "First problem"?', 'Discard')
    await userEvent.click(screen.getByRole('button', { name: 'Start First problem' }))
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    await waitFor(() => expect(put.mock.lastCall![0].grade).toBeDefined())
    expect(put.mock.lastCall![0].grade).toMatchObject({ practice: true })
  })

  it('keeps the concepts a hint showed on discarded work, unless nothing was graded', async () => {
    localStorage.setItem('whetstone.concepts', 'hidden')
    const concepts = (title: string) =>
      within(problemRow(title)).queryByRole('list', { name: 'Concepts' })
    const hintAndDiscard = async (title: string) => {
      await userEvent.click(screen.getByRole('button', { name: /Show hint 1/ }))
      expect(screen.getByRole('list', { name: 'Concepts' })).toBeInTheDocument()
      await userEvent.click(mainLink('Coding problems'))
      await userEvent.click(screen.getByRole('button', { name: `Discard ${title}` }))
      await reply(`Discard your work on "${title}"?`, 'Discard')
    }
    const done = gradedAttempt(0)
    const put = renderApp(
      fakeRunner(),
      { attempts: [done] },
      { page: 'solve', topic: 't', problem: 'one' },
    )
    enter('Solution code', 'def f(x):\n    return x')
    await hintAndDiscard('First problem')
    expect(concepts('First problem')).toBeInTheDocument()
    expect(put).toHaveBeenLastCalledWith({
      ...done,
      concepts_shown: true,
      updated_at: expect.any(Number),
    })
    await userEvent.click(screen.getByRole('button', { name: 'Start First problem' }))
    expect(screen.getByRole('button', { name: /Show hint 1/ })).toBeInTheDocument()

    await userEvent.click(mainLink('Coding problems'))
    await userEvent.click(screen.getByRole('button', { name: 'Start Second problem' }))
    await hintAndDiscard('Second problem')
    expect(concepts('Second problem')).toBeNull()
  })

  it('saves a grade that reads back, even when the clock moves during grading', async () => {
    let clock = 1_000
    const now = vi.spyOn(Date, 'now').mockImplementation(() => (clock += 7))
    const put = await startFirst()
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    await screen.findByRole('region', { name: 'Grade' })
    now.mockRestore()
    expect(AttemptSchema.safeParse(put.mock.lastCall![0]).success).toBe(true)
  })

  it('resumes an unfinished attempt with its code and hints', async () => {
    const open = {
      ...startAttempt(crypto.randomUUID(), 't', topic.problems[1], 'def f(x):\n    return 2', 5),
      hints_used: 1,
    }
    const done = gradedAttempt(0)
    renderApp(fakeRunner(), { attempts: [done, open] })
    expect(problemRow('First problem')).toHaveTextContent('Last score 50')
    expect(screen.queryByRole('button', { name: 'Resume First problem' })).toBeNull()
    expect(problemRow('Second problem')).toHaveTextContent('In progress')

    await userEvent.click(screen.getByRole('button', { name: 'Resume Second problem' }))
    expect(screen.getByRole('textbox', { name: 'Solution code' })).toHaveTextContent('return 2')
    expect(screen.getByRole('region', { name: 'Hints' })).toHaveTextContent('Hint 1.')
  })

  it('discards every open attempt after a confirm, back to the status of the last grade', async () => {
    const at = (index: number, time: number) =>
      startAttempt(crypto.randomUUID(), 't', topic.problems[index], '', time)
    const done = gradedAttempt(1)
    const left = [at(0, 3), at(1, 3), at(1, 4)]
    const store = renderApp(fakeRunner(), { attempts: [done, ...left] })
    expect(screen.queryByRole('button', { name: 'Start First problem' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Discard Second problem' }))
    await reply('Discard your work on "Second problem"?', 'Cancel')
    expect(problemRow('Second problem')).toHaveTextContent('In progress')
    expect(store.deleteAttempt).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Discard Second problem' }))
    await reply('Discard your work on "Second problem"?', 'Discard')
    expect(problemRow('Second problem')).toHaveTextContent('Needs work')
    expect(problemRow('Second problem')).toHaveTextContent('Last score 50')
    expect(screen.queryByRole('button', { name: 'Discard Second problem' })).toBeNull()
    expect(store.deleteAttempt.mock.calls.map(([id]) => id).toSorted()).toEqual(
      [left[1].id, left[2].id].toSorted(),
    )

    await userEvent.click(screen.getByRole('button', { name: 'Discard First problem' }))
    await reply('Discard your work on "First problem"?', 'Discard')
    expect(problemRow('First problem')).toHaveTextContent('New')
    await userEvent.click(screen.getByRole('button', { name: 'Start First problem' }))
    expect(screen.getByRole('textbox', { name: 'Solution code' })).toHaveTextContent('pass')
  })

  it('filters the problems, keeps the filter in the address and starts a random match', async () => {
    const done = gradedAttempt(0)
    renderApp(fakeRunner(), { attempts: [done] })
    const filters = screen.getByRole('region', { name: 'Filters' })
    expect(filters).toHaveTextContent('2 problems')
    expect(within(problemRow('First problem')).getByRole('img')).toHaveAccessibleName(
      '1 of 2 tests passed',
    )
    expect(problemRow('First problem')).toHaveTextContent('Needs work')
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeDisabled()

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'New')
    expect(window.location.hash).toBe('#/coding?status=new')
    expect(filters).toHaveTextContent('1 of 2 problems')
    expect(screen.queryByRole('listitem', { name: 'First problem' })).toBeNull()

    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    await userEvent.click(screen.getByRole('button', { name: 'Start a random one' }))
    random.mockRestore()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Second problem')

    window.history.back()
    await screen.findByRole('region', { name: 'Filters' })
    expect(window.location.hash).toBe('#/coding?status=new')
    await userEvent.type(screen.getByLabelText('Search'), 'nothing')
    await waitFor(() => expect(window.location.hash).toBe('#/coding?search=nothing&status=new'))
    expect(screen.getByText('No problems match these filters')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start a random one' })).toBeDisabled()
    await userEvent.click(
      within(screen.getByRole('region', { name: 'Problems' })).getByRole('button', {
        name: 'Clear filters',
      }),
    )
    expect(window.location.hash).toBe('#/coding')
    expect(screen.getByLabelText('Search')).toHaveValue('')
    expect(problemRow('First problem')).toBeInTheDocument()

    // Clearing the filters also drops a search not yet written to the address.
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'New')
    await userEvent.type(screen.getByLabelText('Search'), 'abc')
    await userEvent.click(
      within(screen.getByRole('region', { name: 'Filters' })).getByRole('button', {
        name: 'Clear filters',
      }),
    )
    await new Promise((wait) => setTimeout(wait, 400))
    expect(window.location.hash).toBe('#/coding')
    expect(screen.getByLabelText('Search')).toHaveValue('')
  })

  it('ignores a topic or concept in the address that no longer applies', async () => {
    const questionsOnly: TopicFile = {
      ...quizTopic,
      topic: { ...quizTopic.topic, id: 'q', name: 'Questions' },
      problems: [],
    }
    renderApp(
      fakeRunner(),
      { topics: [topicFromFile(topic, 0), topicFromFile(questionsOnly, 1)] },
      {
        page: 'problems',
        filter: { topic: 'gone', offConcepts: ['Gone'], difficulty: 'Easy' },
      },
    )
    expect(screen.getByRole('region', { name: 'Filters' })).toHaveTextContent('2 of 2 problems')
    expect(conceptsToggle()).toHaveTextContent('All concepts')
    expect(
      within(screen.getByLabelText('Topic'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['All topics', 'Topic'])
    await userEvent.click(screen.getByRole('button', { name: 'Medium' }))
    expect(window.location.hash).toBe('#/coding?difficulty=Medium')
  })

  it('checks concepts under their areas, all or none, for the chosen topic', async () => {
    const other: TopicFile = {
      topic: { id: 'u', name: 'Other', concepts: [{ id: 'd', name: 'D', group: 'H' }] },
      problems: [{ ...problem('three', 'Third problem'), concepts: ['d'] }],
      questions: [],
    }
    renderApp(
      fakeRunner(),
      { topics: [topicFromFile(topic, 0), topicFromFile(other, 1)] },
      {
        page: 'problems',
      },
    )
    await userEvent.click(conceptsToggle())
    const menu = screen.getByRole('group', { name: 'G' }).parentElement!
    expect(
      within(menu)
        .getAllByRole('group')
        .map((g) => g.textContent),
    ).toEqual(['GC', 'HD'])
    expect(within(menu).getByRole('button', { name: 'All' })).toBeDisabled()

    await userEvent.click(within(menu).getByRole('checkbox', { name: 'C' }))
    expect(window.location.hash).toBe('#/coding?without=C')
    expect(conceptsToggle()).toHaveTextContent('D')
    expect(screen.queryByRole('listitem', { name: 'First problem' })).toBeNull()
    expect(problemRow('Third problem')).toBeInTheDocument()

    await userEvent.click(within(menu).getByRole('button', { name: 'Clear' }))
    expect(window.location.hash).toBe('#/coding?without=C&without=D')
    expect(conceptsToggle()).toHaveTextContent('No concepts')
    expect(screen.getByText('No problems match these filters')).toBeInTheDocument()
    await userEvent.click(within(menu).getByRole('button', { name: 'All' }))
    expect(window.location.hash).toBe('#/coding')

    await userEvent.click(within(menu).getByRole('checkbox', { name: 'C' }))
    await userEvent.selectOptions(screen.getByLabelText('Topic'), 'Other')
    expect(window.location.hash).toBe('#/coding?topic=u')
    expect(conceptsToggle()).toHaveTextContent('All concepts')

    await userEvent.click(within(menu).getByRole('checkbox', { name: 'H' }))
    expect(window.location.hash).toBe('#/coding?topic=u&without=D')
    expect(within(menu).getByRole('checkbox', { name: 'D' })).not.toBeChecked()
    await userEvent.click(within(menu).getByRole('checkbox', { name: 'H' }))
    expect(window.location.hash).toBe('#/coding?topic=u')
  })

  it('collapses either pane but not both, resizes them, and keeps the layout', async () => {
    await startFirst()
    const separator = screen.getByRole('separator', { name: 'Resize panes' })
    expect(separator).toHaveAttribute('aria-valuenow', '50')
    separator.focus()
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    expect(separator).toHaveAttribute('aria-valuenow', '60')
    await userEvent.keyboard('{End}{ArrowRight}')
    expect(separator).toHaveAttribute('aria-valuenow', '75')

    await userEvent.click(screen.getByRole('button', { name: 'Collapse Problem' }))
    expect(screen.queryByRole('region', { name: 'Problem' })).toBeNull()
    expect(screen.queryByRole('separator')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Collapse Code' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Expand Problem' })).toHaveFocus()
    expect(JSON.parse(localStorage.getItem('whetstone.panes')!)).toEqual({
      leftPercent: 75,
      collapsed: 'left',
    })

    await userEvent.click(mainLink('Coding problems'))
    await userEvent.click(screen.getByRole('button', { name: 'Resume First problem' }))
    expect(screen.queryByRole('region', { name: 'Problem' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Expand Problem' }))
    expect(screen.getByRole('region', { name: 'Problem' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Collapse Problem' })).toHaveFocus()
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuenow', '75')
  })

  it('keeps the editor while its pane is collapsed', async () => {
    await startFirst()
    const editor = screen.getByRole('textbox', { name: 'Solution code' })
    await userEvent.click(screen.getByRole('button', { name: 'Collapse Code' }))
    expect(screen.queryByRole('textbox', { name: 'Solution code' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Expand Code' }))
    expect(screen.getByRole('textbox', { name: 'Solution code' })).toBe(editor)
  })

  it('ignores a damaged pane layout', () => {
    localStorage.setItem('whetstone.panes', '{"leftPercent": "wide", "collapsed": "both"}')
    renderApp(fakeRunner(), {}, { page: 'solve', topic: 't', problem: 'one' })
    expect(screen.getByRole('separator')).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByRole('region', { name: 'Problem' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Code' })).toBeInTheDocument()
  })

  it('returns to the list as it was filtered once graded', async () => {
    renderApp(fakeRunner(), {}, { page: 'problems', filter: { status: 'new' } })
    await userEvent.click(screen.getByRole('button', { name: 'Start First problem' }))
    expect(screen.queryByRole('link', { name: 'Back to problems' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Grade' }))
    const grade = await screen.findByRole('region', { name: 'Grade' })
    expect(within(grade).getByRole('img')).toHaveAccessibleName('1 of 2 tests passed')
    expect(screen.getByRole('region', { name: 'Code' })).toHaveTextContent('Needs work')
    await userEvent.click(screen.getByRole('link', { name: 'Back to problems' }))
    expect(window.location.hash).toBe('#/coding?status=new')
    expect(screen.queryByRole('listitem', { name: 'First problem' })).toBeNull()
  })

  it('warns when work cannot be saved', () => {
    renderApp(fakeRunner(), { store: null, error: 'IndexedDB is unavailable', skipped: 2 })
    expect(
      screen.getByText(/Your work is not being saved: IndexedDB is unavailable/),
    ).toBeInTheDocument()
    expect(screen.getByText(/2 saved records could not be read/)).toBeInTheDocument()
  })

  it('keeps work shown when a save fails, and warns', async () => {
    const put = renderApp(fakeRunner())
    put.mockRejectedValueOnce(new Error('Quota exceeded'))
    await userEvent.click(screen.getByRole('button', { name: 'Start First problem' }))
    expect(
      await screen.findByText(/Your work is not being saved: Quota exceeded/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Grade' })).toBeInTheDocument()
  })

  it('saves code when typing pauses or every 10 s, the clock with it, and the rest when hidden or left', () => {
    vi.useFakeTimers()
    const open = startAttempt(crypto.randomUUID(), 't', topic.problems[0], 'pass', 5)
    const put = renderApp(
      fakeRunner(),
      { attempts: [open] },
      { page: 'solve', topic: 't', problem: 'one' },
    )
    const saved = () => put.mock.lastCall![0]
    const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

    enter('Solution code', 'a')
    wait(1_999)
    expect(put).not.toHaveBeenCalled()
    wait(1)
    expect(saved().code).toBe('a')

    wait(20_000)
    expect(put).toHaveBeenCalledTimes(1)

    for (let second = 1; second < 10; second++) {
      enter('Solution code', `a${second}`)
      wait(1_000)
    }
    expect(put).toHaveBeenCalledTimes(1)
    enter('Solution code', 'a10')
    wait(1_000)
    expect(put).toHaveBeenCalledTimes(2)
    expect(saved().code).toBe('a10')
    expect(saved().elapsed_ms).toBeGreaterThanOrEqual(30_000)

    enter('Solution code', 'b')
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    act(() => document.dispatchEvent(new Event('visibilitychange')))
    Reflect.deleteProperty(document, 'visibilityState')
    expect(saved().code).toBe('b')

    enter('Solution code', 'c')
    act(() => navigate({ page: 'problems' }))
    expect(saved().code).toBe('c')
  })
})
