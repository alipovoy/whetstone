import userEvent from '@testing-library/user-event'
import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TestRun } from '@/runner/types'
import { backupText, type Saved } from '@/core/backup'
import { startQuiz, submitQuiz } from '@/core/quiz'
import { topicFromFile } from '@/core/topics'
import { builtInTopics } from '@/content'
import { setScheme, setThemeChoice } from './theme'
import {
  fakeRunner,
  graded,
  gradedFirst,
  outdatedAttempt,
  outdatedQuiz,
  problem,
  quizOf,
  renderApp,
  reply,
  topic,
} from './appTesting'

describe('Your data', () => {
  afterEach(() => {
    setThemeChoice('system')
    setScheme('slate')
  })

  const allPass: TestRun = { ...graded, tests: graded.tests.map((t) => ({ ...t, passed: true })) }
  const saved = topicFromFile(topic, 0)
  const brought = (id: string, name: string) =>
    topicFromFile(
      { ...topic, topic: { ...topic.topic, id, name }, problems: [problem('new', 'New problem')] },
      1,
    )
  const fileOf = (from: Saved, appearance = { theme: 'system', scheme: 'slate' }) =>
    new File([backupText(from, appearance)], 'whetstone.json', { type: 'application/json' })
  const choose = (file: File) => userEvent.upload(screen.getByLabelText('Exported file'), file)
  const row = (name: string) =>
    within(screen.getByRole('table', { name: 'What the file brings' })).getByRole('row', {
      name: new RegExp(`^${name}`),
    })

  it('exports topics, attempts, quizzes and the appearance to a file', async () => {
    const files: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      files.push(blob as Blob)
      return 'blob:x'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    setThemeChoice('dark')
    const attempt = gradedFirst()
    renderApp(fakeRunner(), { attempts: [attempt] }, { page: 'data' })
    expect(screen.getByText(/Saves 1 topic, 1 attempt, 0 quizzes/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Export to a file' }))
    expect(click).toHaveBeenCalledOnce()
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toMatch(
      /^whetstone-\d{4}-\d{2}-\d{2}\.json$/,
    )
    const exported = JSON.parse(await files[0].text())
    expect(exported).toMatchObject({
      app: 'whetstone',
      appearance: { theme: 'dark', scheme: 'slate' },
      topics: [saved],
      attempts: [JSON.parse(JSON.stringify(attempt))],
      quizzes: [],
    })
  })

  it('checks new problems, shows what the file brings and imports it on confirmation', async () => {
    const runner = fakeRunner()
    runner.test.mockResolvedValueOnce(allPass).mockResolvedValueOnce(graded)
    const put = renderApp(runner, {}, { page: 'data' })
    const attempt = gradedFirst()
    await choose(
      fileOf(
        { topics: [saved, brought('u', 'Brought')], attempts: [attempt], quizzes: [] },
        { theme: 'dark', scheme: 'mint' },
      ),
    )

    expect(await screen.findByRole('row', { name: /^Topics/ })).toHaveTextContent('Topics101')
    expect(row('Attempts')).toHaveTextContent('Attempts100')
    // Only the problem that is new to this browser is run.
    expect(runner.test).toHaveBeenCalledTimes(2)
    expect(screen.getByText('The theme and the color scheme are set as in the file.')).toBeVisible()
    expect(put.topics.put).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Import' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Imported 1 topic, 1 attempt, 0 quizzes.')
    expect(put.topics.put).toHaveBeenCalledWith(expect.objectContaining({ id: 'u' }))
    expect(put).toHaveBeenCalledWith(attempt)
    expect(document.documentElement).toHaveAttribute('data-ws-scheme', 'mint')
    await userEvent.click(screen.getByRole('link', { name: 'Topics' }))
    expect(screen.getByRole('listitem', { name: 'Brought' })).toBeInTheDocument()
  })

  it('leaves out a problem that fails its check', async () => {
    const runner = fakeRunner()
    runner.test.mockResolvedValue(graded)
    const put = renderApp(runner, {}, { page: 'data' })
    await choose(fileOf({ topics: [brought('u', 'Brought')], attempts: [], quizzes: [] }))

    expect(await screen.findByText(/^New problem in Brought: the reference solution fails/))
    await userEvent.click(screen.getByRole('button', { name: 'Import' }))
    expect(put.topics.put).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'u', problems: [], concepts: [] }),
    )
  })

  it('says when the file brings nothing new, and refuses a file that is not an export', async () => {
    renderApp(fakeRunner(), {}, { page: 'data' })
    await choose(fileOf({ topics: [saved], attempts: [], quizzes: [] }))
    expect(
      await screen.findByText('Nothing to import: everything in the file is here already.'),
    ).toBeVisible()
    expect(row('Topics')).toHaveTextContent('Topics001')
    expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument()

    await choose(new File(['{"app": "other"}'], 'other.json'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The file is not a Whetstone export of this version.',
    )
  })

  it('resets to the built-in topics, erasing history only when asked', async () => {
    const attempt = gradedFirst()
    const quiz = submitQuiz(startQuiz(crypto.randomUUID(), quizOf(['single']), 1), 2)
    const put = renderApp(fakeRunner(), { attempts: [attempt], quizzes: [quiz] }, { page: 'data' })
    const reset = screen.getByRole('button', { name: 'Reset' })
    const builtIns = builtInTopics.map((t) => t.topic.id)

    const question = `Replace 1 topic, your own included, with the ${builtIns.length} built-in topics? 1 attempt and 1 quiz are kept.`
    await userEvent.click(reset)
    await screen.findByRole('dialog', { name: question })
    await userEvent.keyboard('{Escape}')
    expect(put.topics.delete).not.toHaveBeenCalled()

    await userEvent.click(reset)
    await reply(question, 'Reset')
    expect(await screen.findByRole('alert')).toHaveTextContent('Reset to the built-in topics.')
    expect(put.topics.delete).toHaveBeenCalledWith('t')
    expect(put.topics.put.mock.calls.map(([t]) => t.id)).toEqual(builtIns)
    expect(put.deleteAttempt).not.toHaveBeenCalled()
    expect(put.quizzes.delete).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('checkbox', { name: /Also erase history/ }))
    await userEvent.click(reset)
    await reply(/1 attempt and 1 quiz are erased\.$/, 'Reset')
    expect(put.deleteAttempt).toHaveBeenCalledWith(attempt.id)
    expect(put.quizzes.delete).toHaveBeenCalledWith(quiz.id)
  })

  it('erases on reset the history made for older built-in topics', async () => {
    const outdated = outdatedAttempt()
    const current = gradedFirst()
    const quiz = outdatedQuiz()
    const put = renderApp(
      fakeRunner(),
      { attempts: [outdated, current], quizzes: [quiz] },
      { page: 'data' },
    )
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }))
    await reply(
      /\? 1 attempt is kept\. 1 attempt and 1 quiz made for older built-in topics are erased\.$/,
      'Reset',
    )
    expect(put.deleteAttempt.mock.calls).toEqual([[outdated.id]])
    expect(put.quizzes.delete.mock.calls).toEqual([[quiz.id]])
  })
})
