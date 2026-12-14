import userEvent from '@testing-library/user-event'
import { act, screen, waitFor, within } from '@testing-library/react'
import { EditorView } from 'codemirror'
import { describe, expect, it, vi } from 'vitest'
import type { TestRun } from '@/runner/types'
import { itemText, topicFromFile } from '@/core/topics'
import { navigate } from './route'
import {
  conceptsToggle,
  enter,
  fakeRunner,
  graded,
  mainLink,
  openTopic,
  problem,
  renderApp,
  reply,
  topic,
} from './appTesting'

describe('Topics', () => {
  const allPass: TestRun = {
    ...graded,
    tests: graded.tests.map((t) => ({ ...t, passed: true })),
  }
  const written = (title: string) => ({
    ...JSON.parse(itemText(topic.problems[0], topic.topic.concepts)),
    concepts: [{ name: 'Strings', group: 'Basics' }],
    wordings: [{ ...topic.problems[0].wordings[0], title }],
  })

  // jsdom cannot type into CodeMirror, so the text goes in through the editor itself.
  const problemEditor = () =>
    EditorView.findFromDOM(screen.getByRole('textbox', { name: 'Problem JSON' }))!

  it('creates a topic, adds checked problems from a chat answer and serves them', async () => {
    const runner = fakeRunner()
    runner.test
      .mockResolvedValueOnce(allPass)
      .mockResolvedValueOnce(graded)
      .mockResolvedValueOnce(allPass)
      .mockResolvedValueOnce(graded)
    const put = renderApp(runner, {}, { page: 'topics' })
    await userEvent.type(screen.getByRole('textbox', { name: 'New topic name' }), 'Strings')
    await userEvent.click(screen.getByRole('button', { name: 'Create topic' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Strings')
    // Concepts come with the first items, which the topic page links to adding.
    expect(screen.getByRole('link', { name: 'add questions' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^#\/settings\/questions\/add\?topic=/),
    )

    await userEvent.click(
      within(screen.getByRole('navigation', { name: 'Settings' })).getByRole('link', {
        name: 'Coding problems',
      }),
    )
    await userEvent.click(screen.getByRole('link', { name: 'Add problems' }))
    expect(window.location.hash).toBe('#/settings/problems/add')
    await userEvent.selectOptions(screen.getByLabelText('Topic'), 'Strings')
    const copy = vi.fn(async (_text: string) => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: copy },
      configurable: true,
    })
    await userEvent.click(screen.getByRole('button', { name: 'Copy Prompt' }))
    expect(copy).toHaveBeenLastCalledWith(
      expect.stringContaining(
        'Write 3 new Python coding interview problems for the topic "Strings".',
      ),
    )

    const answer = JSON.stringify({ problems: [written('Reverse words'), written('Count vowels')] })
    enter('Chat bot answer', `Sure:\n\`\`\`json\n${answer}\n\`\`\``)
    await userEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByRole('checkbox', { name: 'Reverse words' })).toBeChecked()
    expect(screen.getByRole('listitem', { name: 'Count vowels' })).toHaveTextContent(
      'Passes the check.',
    )
    expect(runner.test).toHaveBeenNthCalledWith(
      1,
      topic.problems[0].reference_solution,
      topic.problems[0].tests,
      [],
    )
    expect(runner.test).toHaveBeenNthCalledWith(
      2,
      topic.problems[0].starter_code,
      topic.problems[0].tests,
      [],
    )

    await userEvent.click(screen.getByRole('button', { name: 'Add 2 problems' }))
    expect(screen.getByText('Added 2 problems to Strings.')).toBeInTheDocument()
    expect(screen.getByLabelText('Topic')).toHaveDisplayValue('Strings')
    expect(screen.getByRole('listitem', { name: 'Count vowels' })).toBeInTheDocument()
    // Said once: coming back to the list does not repeat it.
    await userEvent.click(screen.getByRole('link', { name: 'Add problems' }))
    await userEvent.click(screen.getByRole('link', { name: 'Back to coding problems' }))
    expect(screen.queryByText('Added 2 problems to Strings.')).toBeNull()
    expect(put.topics.put).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: 'Strings',
        concepts: [{ id: 'strings', name: 'Strings', group: 'Basics' }],
        problems: [
          expect.objectContaining({ concepts: ['strings'], source: 'user' }),
          expect.objectContaining({ concepts: ['strings'], source: 'user' }),
        ],
      }),
    )

    await userEvent.click(mainLink('Coding problems'))
    await userEvent.click(screen.getByRole('button', { name: 'Start Reverse words' }))
    expect(screen.getByRole('heading', { name: /Reverse words/ })).toBeInTheDocument()
  })

  it('adds only the selected problems that pass, and says why the others fail', async () => {
    const runner = fakeRunner()
    runner.test
      .mockResolvedValueOnce(allPass)
      .mockResolvedValueOnce(graded)
      .mockResolvedValueOnce(graded)
      .mockResolvedValueOnce(graded)
    const put = renderApp(runner, {}, { page: 'add-items', list: 'problems', topic: 't' })
    await userEvent.click(screen.getByRole('tab', { name: 'Write JSON' }))
    expect(screen.getByRole('textbox', { name: 'Problems JSON' })).toHaveTextContent(
      '"Pair with target sum"',
    )
    enter(
      'Problems JSON',
      JSON.stringify([written('Good'), written('Failing'), { ...written('Unread'), hints: [] }]),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Check' }))

    const failing = await screen.findByRole('checkbox', { name: 'Failing' })
    expect(failing).not.toBeChecked()
    expect(failing).toBeDisabled()
    expect(screen.getByRole('listitem', { name: 'Failing' })).toHaveTextContent(
      'the reference solution fails test_b',
    )
    expect(screen.getByRole('listitem', { name: 'Unread' })).toHaveTextContent(
      'hints: needs exactly three hints',
    )
    expect(runner.test).toHaveBeenCalledTimes(4)

    await userEvent.click(screen.getByRole('checkbox', { name: 'Good' }))
    expect(screen.getByRole('button', { name: 'Add 0 problems' })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Good' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add 1 problem' }))
    expect(window.location.hash).toBe('#/settings/problems?topic=t')
    expect(put.topics.put.mock.lastCall![0].problems).toHaveLength(3)
  })

  it('reports text that is not JSON, and goes back to the list as it was filtered', async () => {
    renderApp(
      fakeRunner(),
      {},
      { page: 'library', list: 'problems', filter: { difficulty: 'Easy' } },
    )
    await userEvent.click(screen.getByRole('link', { name: 'Add problems' }))
    expect(window.location.hash).toBe('#/settings/problems/add?difficulty=Easy')
    expect(screen.getByRole('button', { name: 'Easy' })).toHaveAttribute('aria-pressed', 'true')
    enter('Chat bot answer', 'I cannot help with that.')
    await userEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByText(/Not valid JSON/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Back to coding problems' }))
    await reply('Leave without adding the problems?', 'Leave')
    expect(window.location.hash).toBe('#/settings/problems?difficulty=Easy')
  })

  it('opens Add problems prefilled from an empty filtered list', async () => {
    const shared = { ...problem('two', 'Second problem'), concepts: ['c', 'd'] }
    const stored = topicFromFile(
      {
        ...topic,
        topic: {
          ...topic.topic,
          concepts: [...topic.topic.concepts, { id: 'd', name: 'D', group: 'G' }],
        },
        problems: [topic.problems[0], shared],
      },
      0,
    )
    renderApp(fakeRunner(), { topics: [stored] })
    await userEvent.click(conceptsToggle())
    await userEvent.click(screen.getByRole('checkbox', { name: 'D' }))
    await userEvent.selectOptions(screen.getByLabelText('Topic'), 'Topic')
    await userEvent.click(screen.getByRole('button', { name: 'Hard' }))
    await userEvent.click(screen.getByRole('link', { name: 'Add problems' }))
    expect(window.location.hash).toBe('#/settings/problems/add?topic=t&concept=C&difficulty=Hard')
    expect(conceptsToggle()).toHaveTextContent('C')
    const copy = vi.fn(async (_text: string) => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: copy },
      configurable: true,
    })
    await userEvent.selectOptions(screen.getByLabelText('How many'), '1')
    await userEvent.click(screen.getByRole('button', { name: 'Copy Prompt' }))
    expect(copy).toHaveBeenLastCalledWith(
      expect.stringContaining(
        'Write one new Python coding interview problem for the topic "Topic".',
      ),
    )
    expect(copy).toHaveBeenLastCalledWith(expect.stringContaining('Focus on this concept: C.'))
    expect(copy).toHaveBeenLastCalledWith(expect.stringContaining('style of current interviews'))

    await userEvent.click(screen.getByRole('button', { name: 'Classic' }))
    await userEvent.type(screen.getByLabelText('Special request'), 'asyncio only')
    await userEvent.click(screen.getByRole('button', { name: 'Copy Prompt' }))
    expect(copy).toHaveBeenLastCalledWith(expect.stringContaining('Special request: asyncio only'))
    expect(copy).not.toHaveBeenLastCalledWith(
      expect.stringContaining('style of current interviews'),
    )

    await userEvent.click(conceptsToggle())
    await userEvent.click(screen.getByRole('checkbox', { name: 'G' }))
    expect(conceptsToggle()).toHaveTextContent('2 concepts')
    await userEvent.click(screen.getByRole('button', { name: 'Any' }))
    expect(conceptsToggle()).toHaveTextContent('Any concept')
  })

  it('opens Add questions from the quiz builder', async () => {
    renderApp(fakeRunner(), {}, { page: 'quizzes' })
    expect(screen.getByText('No questions to quiz on')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Add questions' }))
    expect(window.location.hash).toBe('#/settings/questions/add')
    expect(screen.getByRole('heading', { level: 1, name: 'Add questions' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('link', { name: 'Back to quiz questions' }))
    expect(window.location.hash).toBe('#/settings/questions')
  })

  it('edits a problem as JSON beside a live preview, checks it, and saves it', async () => {
    const runner = fakeRunner()
    runner.test
      .mockResolvedValueOnce(graded)
      .mockResolvedValueOnce(graded)
      .mockResolvedValueOnce(allPass)
      .mockResolvedValueOnce(graded)
    const put = renderApp(
      runner,
      {},
      { page: 'library-item', list: 'problems', topic: 't', item: 'one' },
    )
    await userEvent.click(screen.getByRole('link', { name: 'Edit' }))
    expect(window.location.hash).toBe('#/settings/problems/t/one/edit')
    const preview = screen.getByRole('region', { name: 'Preview' })
    expect(
      within(preview).getByRole('heading', { level: 2, name: 'First problem' }),
    ).toBeInTheDocument()
    expect(within(preview).getByRole('heading', { level: 3, name: 'Hints' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()

    const text = problemEditor().state.doc.toString()
    enter('Problem JSON', text.replace('"First problem"', '"Renamed problem"'))
    expect(within(preview).getByRole('heading', { name: 'Renamed problem' })).toBeInTheDocument()
    enter('Problem JSON', text.replace('"First problem"', '"Half').slice(0, -10))
    expect(within(preview).getByRole('heading', { name: 'Renamed problem' })).toBeInTheDocument()
    expect(preview).toHaveTextContent('this is how it last read')

    enter('Problem JSON', text.replace('"hints": [', '"hints": ["0", '))
    await userEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(screen.getByRole('alert')).toHaveTextContent('hints: needs exactly three hints')
    expect(runner.test).not.toHaveBeenCalled()

    enter('Problem JSON', text.replace('"First problem"', '"Renamed problem"'))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'the reference solution fails test_b',
    )
    expect(put.topics.put).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('button', { name: 'Try it' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#/settings/problems/t/one')
    expect(screen.getByRole('heading', { level: 1, name: 'Renamed problem' })).toBeVisible()
    expect(put.topics.put.mock.lastCall![0].problems.map((p) => p.id)).toEqual(['one', 'two'])
    // The check that saved it no longer holds the page.
    await userEvent.click(mainLink('Quizzes'))
    expect(window.location.hash).toBe('#/quizzes')
  })

  it('asks before leaving unsaved changes, and opens a broken problem to fix it', async () => {
    const broken = { ...topic.problems[0], id: 'bad', hints: [] }
    renderApp(
      fakeRunner(),
      { topics: [{ ...topicFromFile(topic, 0), problems: [broken] }] },
      { page: 'edit-item', list: 'problems', topic: 't', item: 'bad' },
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Not served, because:hints: needs exactly three hints',
    )
    expect(screen.getByRole('region', { name: 'Preview' })).toHaveTextContent(
      'The preview shows once the JSON reads as a problem.',
    )
    expect(problemEditor().state.doc.toString()).toContain('"name": "C"')

    await userEvent.click(screen.getByRole('link', { name: 'Back to the problem' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(window.location.hash).toBe('#/settings/problems/t/bad')
    await userEvent.click(screen.getByRole('link', { name: 'Edit' }))

    enter(
      'Problem JSON',
      problemEditor().state.doc.toString().replace('"hints": []', '"hints": ["1", "2", "3"]'),
    )
    await userEvent.click(screen.getByRole('link', { name: 'Back to the problem' }))
    await reply('Leave without saving your changes?', 'Cancel')
    expect(window.location.hash).toBe('#/settings/problems/t/bad/edit')
    const typed = () =>
      act(() => {
        window.location.hash = '#/settings/problems'
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      })
    typed()
    expect(window.location.hash).toBe('#/settings/problems/t/bad/edit')
    await reply('Leave without saving your changes?', 'Cancel')
    expect(screen.getByRole('heading', { name: 'Edit First problem' })).toBeInTheDocument()

    typed()
    await reply('Leave without saving your changes?', 'Leave')
    expect(window.location.hash).toBe('#/settings/problems')
    expect(screen.getByRole('link', { name: 'First problem' })).toBeInTheDocument()
  })

  it('adds checked questions from a chat answer without running Python', async () => {
    const runner = fakeRunner()
    const put = renderApp(runner, {}, { page: 'library', list: 'questions' })
    const question = (summary: string) => ({
      concepts: [{ name: 'C', group: 'G' }],
      type: 'multiple',
      difficulty: 'Medium',
      wordings: [{ text: 'Pick', options: ['a', 'b', 'c'] }],
      answers: [0, 2],
      explanation: 'Because',
      summary,
    })
    await userEvent.click(screen.getByRole('link', { name: 'Add questions' }))
    expect(window.location.hash).toBe('#/settings/questions/add')
    const copy = vi.fn(async (_text: string) => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: copy },
      configurable: true,
    })
    await userEvent.click(screen.getByRole('button', { name: 'Copy Prompt' }))
    expect(copy).toHaveBeenLastCalledWith(
      expect.stringContaining('Write 3 new interview quiz questions for the topic "Topic".'),
    )

    const answer = JSON.stringify({
      questions: [question('Good'), { ...question('Bad'), answers: [0, 1, 2] }],
    })
    enter('Chat bot answer', `Here:\n\`\`\`json\n${answer}\n\`\`\``)
    await userEvent.click(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByRole('checkbox', { name: 'Good' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Bad' })).toBeDisabled()
    expect(screen.getByRole('listitem', { name: 'Bad' })).toHaveTextContent(
      'at least one option must be wrong',
    )
    const preview = within(screen.getByRole('listitem', { name: 'Good' }))
    expect(preview.getByRole('heading', { level: 3, name: 'Good' })).toBeInTheDocument()
    expect(runner.test).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Add 1 question' }))
    expect(window.location.hash).toBe('#/settings/questions?topic=t')
    expect(screen.getByText('Added 1 question to Topic.')).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'Good' })).toHaveTextContent('Multiple choice')

    expect(put.topics.put.mock.lastCall![0].questions).toEqual([
      expect.objectContaining({ summary: 'Good', concepts: ['c'], source: 'user' }),
    ])
  })

  it('asks before leaving an answer that is not added', async () => {
    renderApp(fakeRunner(), {}, { page: 'add-items', list: 'questions' })
    enter('Chat bot answer', '[]')
    await userEvent.click(mainLink('Quizzes'))
    await reply('Leave without adding the questions?', 'Cancel')
    expect(window.location.hash).toBe('#/settings/questions/add')
    enter('Chat bot answer', '')
    await userEvent.click(mainLink('Quizzes'))
    expect(window.location.hash).toBe('#/quizzes')
  })

  it('lists topics with their counts and enables one in place', async () => {
    const broken = { ...topic.problems[0], id: 'broken', hints: [] }
    const stored = topicFromFile({ ...topic, problems: [...topic.problems, broken] }, 0)
    const put = renderApp(fakeRunner(), { topics: [stored] }, { page: 'topics' })
    const row = screen.getByRole('listitem', { name: 'Topic' })
    expect(row).toHaveTextContent('1 concept, 2 problems, 0 questions')
    await userEvent.click(screen.getByRole('switch', { name: 'Enabled Topic' }))
    expect(put.topics.put).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }))
    expect(screen.getByRole('switch', { name: 'Enabled Topic' })).not.toBeChecked()
    await userEvent.click(within(row).getByRole('link', { name: 'Topic' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Topic')
  })

  it('lists the concepts of a topic, and drops one with its last item', async () => {
    const shared = { ...problem('two', 'Second problem'), concepts: ['c', 'd'] }
    const stored = topicFromFile(
      {
        ...topic,
        topic: {
          ...topic.topic,
          concepts: [...topic.topic.concepts, { id: 'd', name: 'D', group: 'H' }],
        },
        problems: [topic.problems[0], shared],
      },
      0,
    )
    const put = renderApp(fakeRunner(), { topics: [stored] })
    await openTopic('Topic')
    const concepts = screen.getByRole('region', { name: 'Concepts' })
    expect(within(concepts).queryByRole('form')).toBeNull()
    expect(within(concepts).queryByRole('button')).toBeNull()
    const d = within(concepts).getByRole('listitem', { name: 'D' })
    expect(d).toHaveTextContent('D1 problem, 0 questions')
    expect(
      within(d)
        .getAllByRole('link')
        .map((a) => a.getAttribute('aria-label')),
    ).toEqual(['1 problem of D'])

    act(() => navigate({ page: 'library-item', list: 'problems', topic: 't', item: 'two' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await reply('Delete "Second problem"? Its past attempts will be kept.', 'Delete')
    expect(put.topics.put).toHaveBeenLastCalledWith(
      expect.objectContaining({ concepts: [{ id: 'c', name: 'C', group: 'G' }] }),
    )
    await openTopic('Topic')
    expect(screen.queryByRole('listitem', { name: 'D' })).toBeNull()
    expect(screen.getByRole('listitem', { name: 'C' })).toBeInTheDocument()
  })

  it('renames, disables and deletes a topic', async () => {
    const put = renderApp(fakeRunner())
    await openTopic('Topic')
    const name = screen.getByRole('textbox', { name: 'Topic name' })
    await userEvent.clear(name)
    await userEvent.type(name, 'Renamed')
    await userEvent.click(screen.getByRole('button', { name: 'Rename' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Renamed')

    await userEvent.click(screen.getByRole('switch', { name: 'Enabled' }))
    await userEvent.click(mainLink('Coding problems'))
    expect(screen.queryByRole('listitem', { name: 'First problem' })).toBeNull()
    expect(screen.getByText(/No problems to practice/)).toBeInTheDocument()

    await openTopic('Renamed')
    await userEvent.click(screen.getByRole('button', { name: 'Delete topic' }))
    await screen.findByRole('dialog')
    act(() => {
      window.location.hash = '#/coding'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(put.topics.delete).not.toHaveBeenCalled()

    await openTopic('Renamed')
    await userEvent.click(screen.getByRole('button', { name: 'Delete topic' }))
    await reply('Delete the topic "Renamed"? Its past attempts will be kept.', 'Delete')
    expect(put.topics.delete).toHaveBeenCalledWith('t')
    expect(screen.getByText('No topics yet.')).toBeInTheDocument()
  })
})
