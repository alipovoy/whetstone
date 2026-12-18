import userEvent from '@testing-library/user-event'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RunResult } from '@/runner/types'
import { gradeAttempt, startAttempt } from '@/core/attempt'
import { startQuiz, submitQuiz } from '@/core/quiz'
import { navigate } from './route'
import { applyTheme, setScheme, setThemeChoice } from './theme'
import {
  fakeRunner,
  graded,
  mainLink,
  problemRow,
  quizOf,
  renderApp,
  startFirst,
  topic,
  gradedAttempt,
} from './appTesting'

describe('Layout', () => {
  afterEach(() => {
    setThemeChoice('system')
    setScheme('slate')
  })

  it('continues the latest unfinished problem or quiz from Home, and lists recent results', async () => {
    const open = startAttempt(
      crypto.randomUUID(),
      't',
      topic.problems[1],
      'def f(x):\n    return 2',
      5,
    )
    const done = gradedAttempt(0)
    const quiz = submitQuiz(startQuiz(crypto.randomUUID(), quizOf(['single']), 3), [], 3, 4)
    const running = startQuiz(crypto.randomUUID(), quizOf(['single', 'multiple']), 5)
    renderApp(fakeRunner(), { attempts: [done, open], quizzes: [quiz, running] }, { page: 'home' })
    expect(screen.getByText('0 of 2 questions answered')).toBeInTheDocument()
    const recent = screen.getByRole('region', { name: 'Recent' })
    expect(
      within(recent)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringMatching(/^Quiz: Topic.*1 question,.*0$/),
      expect.stringMatching(/^First problem.*Coding problem.*50$/),
    ])

    await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(window.location.hash).toBe('#/coding/t/two')
    expect(screen.getByRole('textbox', { name: 'Solution code' })).toHaveTextContent('return 2')

    await userEvent.click(screen.getByRole('link', { name: 'Whetstone' }))
    await userEvent.click(screen.getByRole('link', { name: 'Continue the quiz' }))
    expect(window.location.hash).toBe(`#/quizzes/${running.id}`)
    expect(screen.getByText('Question 1 of 2')).toBeInTheDocument()
  })

  it('loads Python only for the pages that run it', async () => {
    const runner = fakeRunner()
    renderApp(runner, {}, { page: 'home' })
    await userEvent.click(mainLink('Quizzes'))
    await userEvent.click(mainLink('Settings'))
    expect(runner.warmUp).not.toHaveBeenCalled()
    act(() => navigate({ page: 'add-items', list: 'questions' }))
    expect(runner.warmUp).not.toHaveBeenCalled()
    act(() => navigate({ page: 'add-items', list: 'problems' }))
    expect(runner.warmUp).toHaveBeenCalledTimes(1)
    await userEvent.click(mainLink('Coding problems'))
    expect(runner.warmUp).toHaveBeenCalledTimes(1)
  })

  it('starts a random problem from Home', async () => {
    const put = renderApp(fakeRunner(), {}, { page: 'home' })
    expect(within(screen.getByRole('region', { name: 'Recent' })).getByText(/Nothing yet/))
    await userEvent.click(screen.getByRole('button', { name: 'Random problem' }))
    expect(put).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Grade' })).toBeInTheDocument()
  })

  it('resumes the open attempt when Home picks its problem', async () => {
    const open = startAttempt('open', 't', topic.problems[0], 'def f(x):\n    return 7', 5)
    renderApp(fakeRunner(), { attempts: [open] }, { page: 'home' })
    vi.spyOn(Math, 'random').mockReturnValue(0)
    await userEvent.click(screen.getByRole('button', { name: 'Random problem' }))
    expect(screen.getByRole('textbox', { name: 'Solution code' })).toHaveTextContent('return 7')
  })

  it('opens the latest attempt at the address of a problem, as after a reload', () => {
    const open = startAttempt(
      crypto.randomUUID(),
      't',
      topic.problems[0],
      'def f(x):\n    return 7',
      5,
    )
    renderApp(fakeRunner(), { attempts: [open] }, { page: 'solve', topic: 't', problem: 'one' })
    expect(screen.getByRole('textbox', { name: 'Solution code' })).toHaveTextContent('return 7')
  })

  it('says when the problem or quiz of an address is gone', () => {
    renderApp(fakeRunner(), {}, { page: 'solve', topic: 't', problem: 'gone' })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'This problem is not available',
    )
    act(() => navigate({ page: 'quiz', id: 'gone' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'This quiz is not available',
    )
  })

  it('says when no page is at an address, and links the home page', async () => {
    renderApp(fakeRunner(), {}, { page: 'not-found', address: '#/nowhere' })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Page not found')
    await userEvent.click(screen.getByRole('link', { name: 'Go to the home page' }))
    expect(window.location.hash).toBe('#/')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Practice for the technical',
    )
  })

  it('switches the theme from the top bar and keeps the choice', async () => {
    renderApp(fakeRunner(), {}, { page: 'appearance' })
    await userEvent.click(screen.getByRole('button', { name: 'Dark theme' }))
    expect(document.documentElement).toHaveAttribute('data-bs-theme', 'dark')
    expect(localStorage.getItem('whetstone.theme')).toBe('dark')
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: /System/ }))
    expect(screen.getByRole('button', { name: 'System theme' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('switches the color scheme in Appearance and restores it on load', async () => {
    renderApp(fakeRunner(), {}, { page: 'appearance' })
    await userEvent.click(screen.getByRole('radio', { name: /Rainbow/ }))
    expect(document.documentElement).toHaveAttribute('data-ws-scheme', 'rainbow')
    expect(localStorage.getItem('whetstone.scheme')).toBe('rainbow')
    expect(document.querySelector('.ws-app')).toHaveAttribute('data-ws-section', 'settings')

    localStorage.setItem('whetstone.scheme', 'mint')
    act(() => applyTheme())
    expect(screen.getByRole('radio', { name: /Mint/ })).toBeChecked()
    localStorage.setItem('whetstone.scheme', 'unknown')
    act(() => applyTheme())
    expect(screen.getByRole('radio', { name: /Slate/ })).toBeChecked()
  })

  it('keeps the Settings menu collapsed within Settings, and opens it on coming back', async () => {
    renderApp(fakeRunner(), {}, { page: 'appearance' })
    await userEvent.click(screen.getByRole('button', { name: 'Hide the Settings menu' }))
    expect(document.querySelector('.ws-sub')).toHaveAttribute('data-side', 'closed')

    await userEvent.click(screen.getByRole('link', { name: 'Topics' }))
    expect(screen.getByRole('button', { name: 'Show the Settings menu' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )

    const main = within(screen.getByRole('navigation', { name: 'Main' }))
    await userEvent.click(main.getByRole('link', { name: 'Coding problems' }))
    await userEvent.click(main.getByRole('link', { name: 'Settings' }))
    expect(screen.getByRole('button', { name: 'Hide the Settings menu' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('shows Reports with a menu of its reports', async () => {
    renderApp(fakeRunner(), {}, { page: 'reports', section: 'coding' })
    const side = within(screen.getByRole('navigation', { name: 'Reports' }))
    await userEvent.click(side.getByRole('link', { name: 'Quizzes' }))
    expect(side.getByRole('link', { current: 'page' })).toHaveTextContent('Quizzes')
    expect(screen.getByRole('link', { name: 'Build a quiz' })).toBeInTheDocument()
  })

  it('marks a concept failed twice as weak, with the results behind it', async () => {
    const first = gradedAttempt(0)
    const second = gradedAttempt(1, { at: 3 })
    renderApp(fakeRunner(), { attempts: [first, second] }, { page: 'home' })
    await userEvent.click(mainLink('Reports'))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Concepts')
    const concept = within(screen.getByRole('region', { name: 'Topic' })).getByRole('listitem', {
      name: 'C',
    })
    expect(concept).toHaveTextContent('Coding: Weak, average 50')
    expect(concept).not.toHaveTextContent('Quiz')

    await userEvent.click(within(concept).getByText('C'))
    expect(concept.querySelector('details')).toHaveAttribute('open')
    const results = within(within(concept).getByRole('region', { name: 'Coding results' }))
    expect(
      results.getAllByRole('link').map((l) => [l.textContent, l.getAttribute('href')]),
    ).toEqual([
      ['Second problem', `#/reports/coding/${second.id}`],
      ['First problem', `#/reports/coding/${first.id}`],
    ])
    expect(results.getAllByRole('listitem')[0]).toHaveTextContent('Score 50')
  })

  it('goes back from an attempt to the Concepts report it was opened from', async () => {
    renderApp(
      fakeRunner(),
      { attempts: [gradedAttempt(0)] },
      { page: 'reports', section: 'concepts' },
    )
    await userEvent.click(screen.getByText('C'))
    await userEvent.click(screen.getByRole('link', { name: 'First problem' }))
    const side = within(screen.getByRole('navigation', { name: 'Reports' }))
    expect(side.getByRole('link', { current: 'page' })).toHaveTextContent('Concepts')
    await userEvent.click(screen.getByRole('link', { name: 'Back to concepts' }))
    expect(window.location.hash).toBe('#/reports/concepts')
  })

  it('reports graded attempts, filtered in the address, and opens one read-only', async () => {
    const grade = (index: number, code: string, at: number) =>
      gradeAttempt(
        {
          ...startAttempt(crypto.randomUUID(), 't', topic.problems[index], code, at),
          hints_used: 1,
        },
        topic.topic,
        topic.problems[index],
        { tests: graded.tests, loaded: true },
        at,
      )
    const first = grade(0, 'return 1', 1)
    const second = grade(1, 'return 2', 2)
    const open = startAttempt(crypto.randomUUID(), 't', topic.problems[0], '', 3)
    renderApp(
      fakeRunner(),
      { attempts: [first, open, second] },
      {
        page: 'reports',
        section: 'coding',
      },
    )
    const list = screen.getByRole('region', { name: 'Graded attempts' })
    expect(
      within(list)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Second problem', 'First problem'])
    expect(screen.getByRole('region', { name: 'Filters' })).toHaveTextContent('2 graded attempts')

    await userEvent.type(screen.getByLabelText('Search'), 'first')
    await waitFor(() => expect(window.location.hash).toBe('#/reports/coding?search=first'))
    expect(
      within(list)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['First problem'])

    await userEvent.click(within(list).getByRole('link', { name: 'First problem' }))
    expect(window.location.hash).toBe(`#/reports/coding/${first.id}`)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('First problem')
    expect(screen.getByRole('region', { name: 'Code' })).toHaveTextContent('return 1')
    expect(screen.getByRole('region', { name: 'Test results' })).toHaveTextContent(
      '1 of 2 tests passed',
    )
    expect(screen.getByRole('link', { name: 'Open the problem' })).toHaveAttribute(
      'href',
      '#/coding/t/one',
    )
    await userEvent.click(screen.getByRole('link', { name: 'Back to graded attempts' }))
    expect(window.location.hash).toBe('#/reports/coding?search=first')
  })

  it('says an attempt that is not graded is not in the report', () => {
    const open = startAttempt(crypto.randomUUID(), 't', topic.problems[0], '', 3)
    renderApp(fakeRunner(), { attempts: [open] }, { page: 'attempt', id: open.id })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'This attempt is not available',
    )
  })

  it('stays on the page while Python runs, from the menu and from Back', async () => {
    const runner = fakeRunner()
    let finish = () => {}
    runner.run = vi.fn(
      () =>
        new Promise<RunResult>((resolve) => (finish = () => resolve({ ran: true, stdout: '' }))),
    )
    await startFirst(runner)
    const at = window.location.hash
    await userEvent.click(screen.getByRole('button', { name: 'Run' }))
    expect(mainLink('Coding problems')).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(mainLink('Coding problems'))
    act(() => {
      window.history.replaceState(null, '', '#/quizzes')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(window.location.hash).toBe(at)
    expect(screen.getByRole('button', { name: 'Grade' })).toBeInTheDocument()
    await act(async () => finish())
    expect(mainLink('Coding problems')).not.toHaveAttribute('aria-disabled')
    await userEvent.click(mainLink('Coding problems'))
    expect(problemRow('First problem')).toBeInTheDocument()
  })
})
