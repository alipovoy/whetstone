import userEvent from '@testing-library/user-event'
import { act, screen, within } from '@testing-library/react'
import { EditorView } from 'codemirror'
import { describe, expect, it, vi } from 'vitest'
import type { TopicFile } from '@/content/schema'
import { topicFromFile, type TopicRecord } from '@/core/topics'
import { href } from './route'
import {
  choiceQuestion,
  conceptsToggle,
  enter,
  fakeRunner,
  openTopic,
  problem,
  quizTopic,
  renderApp,
  topic,
} from './appTesting'

describe('library', () => {
  const settingsLink = (name: string) =>
    within(screen.getByRole('navigation', { name: 'Settings' })).getByRole('link', { name })
  const off: TopicFile = {
    topic: { id: 'u', name: 'Off', concepts: [{ id: 'd', name: 'D', group: 'H' }] },
    problems: [{ ...problem('three', 'Third problem'), concepts: ['d'], source: 'user' }],
    questions: [],
  }
  const stored = (): TopicRecord[] => [
    {
      ...topicFromFile(topic, 0),
      problems: [
        ...topic.problems,
        { ...problem('broken', 'Broken problem'), hints: [] },
        {
          ...problem('twice', 'Twice worded'),
          wordings: [
            problem('x', 'Twice worded').wordings[0],
            { ...problem('x', 'Said again').wordings[0], statement: 'Second wording' },
          ],
        },
      ],
    },
    { ...topicFromFile(off, 1), enabled: false },
  ]

  it('lists every stored problem, disabled topics on request, filtered in the address', async () => {
    renderApp(fakeRunner(), { topics: stored() })
    await userEvent.click(screen.getByRole('link', { name: 'Settings' }))
    await userEvent.click(settingsLink('Coding problems'))
    expect(window.location.hash).toBe('#/settings/problems')
    const rows = () =>
      within(screen.getByRole('region', { name: 'Problems' }))
        .getAllByRole('listitem')
        .filter((li) => li.classList.contains('ws-problem'))
        .map((li) => li.getAttribute('aria-label'))
    expect(rows()).toEqual(['First problem', 'Second problem', 'Broken problem', 'Twice worded'])
    expect(screen.getByRole('listitem', { name: 'Broken problem' })).toHaveTextContent(
      'Not served: hints: needs exactly three hints',
    )
    expect(screen.getByRole('listitem', { name: 'First problem' })).toHaveTextContent('Built-in')

    await userEvent.click(screen.getByRole('switch', { name: 'Show disabled topics' }))
    expect(window.location.hash).toBe('#/settings/problems?disabled=shown')
    expect(screen.getByRole('listitem', { name: 'Third problem' })).toHaveTextContent(
      'Off (disabled)',
    )
    await userEvent.selectOptions(screen.getByLabelText('Source'), 'Added by you')
    expect(window.location.hash).toBe('#/settings/problems?source=user&disabled=shown')
    expect(rows()).toEqual(['Third problem'])

    // The source no problem of an enabled topic has is dropped with them.
    await userEvent.click(screen.getByRole('switch', { name: 'Show disabled topics' }))
    expect(window.location.hash).toBe('#/settings/problems')
    expect(rows()).toHaveLength(4)
  })

  it('opens a problem as the solver sees it, with its hints, reference and tests, to try it', async () => {
    renderApp(fakeRunner(), { topics: stored() }, { page: 'library', list: 'problems' })
    await userEvent.click(screen.getByRole('link', { name: 'Twice worded' }))
    expect(window.location.hash).toBe('#/settings/problems/t/twice')
    expect(screen.getByRole('heading', { level: 1, name: 'Twice worded' })).toBeVisible()
    await userEvent.click(screen.getByRole('tab', { name: 'Wording 2' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Said again' })).toBeVisible()
    expect(screen.getByText('Second wording')).toBeVisible()
    expect(screen.getByRole('region', { name: 'Hints' })).toHaveTextContent('123')
    expect(screen.getByRole('textbox', { name: 'Reference solution' })).toHaveTextContent(
      'return x',
    )
    expect(screen.getByRole('region', { name: 'Tests' })).toHaveTextContent(
      'The solver sees only test_a; the rest are hidden.',
    )

    await userEvent.click(screen.getByRole('button', { name: 'Try it' }))
    expect(window.location.hash).toBe('#/coding/t/twice')
    expect(screen.getByRole('textbox', { name: 'Solution code' })).toBeInTheDocument()
  })

  it('shows why a problem is not served, and deletes it', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const put = renderApp(fakeRunner(), { topics: stored() }, { page: 'library', list: 'problems' })
    await userEvent.click(screen.getByRole('link', { name: 'Broken problem' }))
    expect(screen.getByRole('alert')).toHaveTextContent('hints: needs exactly three hints')
    expect(screen.getByRole('textbox', { name: 'Stored problem' })).toHaveTextContent(
      '"id": "broken"',
    )
    expect(screen.queryByRole('button', { name: 'Try it' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(window.confirm).toHaveBeenCalledWith(
      'Delete "Broken problem"? Its past attempts will be kept.',
    )
    expect(put.topics.put.mock.lastCall![0].problems.map((p) => p.id)).toEqual([
      'one',
      'two',
      'twice',
    ])
    expect(window.location.hash).toBe('#/settings/problems')
    expect(screen.queryByRole('link', { name: 'Broken problem' })).toBeNull()
  })

  it('offers no Try it for a disabled topic, and says when a problem is gone', async () => {
    renderApp(
      fakeRunner(),
      { topics: stored() },
      { page: 'library-item', list: 'problems', topic: 'u', item: 'three' },
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Third problem' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Try it' })).toBeNull()
    act(() => {
      window.location.hash = href({
        page: 'library-item',
        list: 'problems',
        topic: 'u',
        item: 'gone',
      })
    })
    expect(await screen.findByText('This problem is not available')).toBeInTheDocument()
  })

  it('opens from the problem count of a concept on the topic page', async () => {
    const two: TopicFile = {
      ...topic,
      topic: {
        ...topic.topic,
        concepts: [...topic.topic.concepts, { id: 'e', name: 'E', group: 'G' }],
      },
      problems: [
        ...topic.problems,
        { ...problem('three', 'Third problem'), concepts: ['e'] },
        { ...problem('broken', 'Broken problem'), hints: [] },
        { ...problem('lost', 'Lost problem'), concepts: ['gone'] },
      ],
    }
    renderApp(fakeRunner(), { topics: [topicFromFile(two, 0)] })
    await openTopic('Topic')
    // Broken problems count too, as the library lists them; one of no known concept is in no link.
    await userEvent.click(screen.getByRole('link', { name: '3 problems of C' }))
    expect(window.location.hash).toBe('#/settings/problems?topic=t&without=E&without=gone')
    expect(screen.getByText('3 of 5 problems')).toBeInTheDocument()
    await userEvent.click(conceptsToggle())
    const area = screen.getByRole('checkbox', { name: 'G' })
    expect(area).not.toBeChecked()
    expect(area).toHaveProperty('indeterminate', true)
    await userEvent.click(area)
    expect(window.location.hash).toBe('#/settings/problems?topic=t&without=gone')
    expect(area).toHaveProperty('indeterminate', false)
  })
})

describe('question library', () => {
  const twice = {
    ...choiceQuestion('twice', 'single', ['no', 'yes'], [1], 'Medium'),
    wordings: [
      { text: 'First wording', options: ['no', 'yes'] },
      { text: 'Second wording', options: ['nope', 'yep'] },
    ],
    explanation: 'Because **yes**.',
  }
  const off: TopicFile = {
    topic: { id: 'u', name: 'Off', concepts: [{ id: 'd', name: 'D', group: 'H' }] },
    problems: [],
    questions: [{ ...choiceQuestion('hidden', 'multiple', ['a', 'b', 'c'], [0]), concepts: ['d'] }],
  }
  const stored = (): TopicRecord[] => [
    {
      ...topicFromFile(quizTopic, 0),
      questions: [
        ...quizTopic.questions,
        twice,
        choiceQuestion('broken', 'single', ['a', 'b'], [0, 1]),
      ],
    },
    { ...topicFromFile(off, 1), enabled: false },
  ]
  const rows = () =>
    within(screen.getByRole('region', { name: 'Questions' }))
      .getAllByRole('listitem')
      .filter((li) => li.classList.contains('ws-problem'))
      .map((li) => li.getAttribute('aria-label'))

  it('lists every stored question, filtered by type in the address, disabled topics on request', async () => {
    renderApp(fakeRunner(), { topics: stored() }, { page: 'appearance' })
    await userEvent.click(screen.getByRole('link', { name: 'Quiz questions' }))
    expect(window.location.hash).toBe('#/settings/questions')
    expect(rows()).toEqual(['pick-one', 'pick-all', 'twice', 'broken'])
    expect(screen.getByRole('listitem', { name: 'pick-all' })).toHaveTextContent(
      'TopicCMultiple choiceHardAdded by you',
    )
    expect(screen.getByRole('listitem', { name: 'broken' })).toHaveTextContent(
      'Not served: a single choice has exactly one answer',
    )

    await userEvent.selectOptions(screen.getByLabelText('Type'), 'Single choice')
    expect(window.location.hash).toBe('#/settings/questions?type=single')
    expect(rows()).toEqual(['pick-one', 'twice', 'broken'])
    expect(screen.getByText('3 of 4 questions')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('switch', { name: 'Show disabled topics' }))
    await userEvent.selectOptions(screen.getByLabelText('Type'), 'Multiple choice')
    expect(window.location.hash).toBe('#/settings/questions?type=multiple&disabled=shown')
    expect(rows()).toEqual(['pick-all', 'hidden'])

    // Each library keeps its own filter.
    const settingsLink = (name: string) =>
      within(screen.getByRole('navigation', { name: 'Settings' })).getByRole('link', { name })
    await userEvent.click(settingsLink('Coding problems'))
    expect(window.location.hash).toBe('#/settings/problems')
    await userEvent.click(settingsLink('Quiz questions'))
    expect(window.location.hash).toBe('#/settings/questions?type=multiple&disabled=shown')
  })

  it('opens a question with every wording, its correct options and the explanation', async () => {
    renderApp(fakeRunner(), { topics: stored() }, { page: 'library', list: 'questions' })
    await userEvent.click(screen.getByRole('link', { name: 'twice' }))
    expect(window.location.hash).toBe('#/settings/questions/t/twice')
    expect(screen.getByRole('heading', { level: 1, name: 'twice' })).toBeVisible()
    expect(screen.getByText('First wording')).toBeVisible()
    // jsdom keeps both tabs' panels.
    const correct = (wording: number) =>
      within(screen.getAllByRole('list', { name: 'Options' })[wording])
        .getAllByRole('listitem')
        .filter((li) => li.hasAttribute('data-correct'))
        .map((li) => li.textContent)
    expect(correct(0)).toEqual(['yesCorrect'])
    await userEvent.click(screen.getByRole('tab', { name: 'Wording 2' }))
    expect(screen.getByText('Second wording')).toBeVisible()
    expect(correct(1)).toEqual(['yepCorrect'])
    expect(screen.getByRole('region', { name: 'Explanation' })).toHaveTextContent('Because yes.')
    expect(screen.queryByRole('button', { name: 'Try it' })).toBeNull()

    await userEvent.click(screen.getByRole('link', { name: 'Back to quiz questions' }))
    expect(window.location.hash).toBe('#/settings/questions')
  })

  it('shows why a question is not served, and deletes it', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const put = renderApp(
      fakeRunner(),
      { topics: stored() },
      { page: 'library-item', list: 'questions', topic: 't', item: 'broken' },
    )
    expect(screen.getByRole('alert')).toHaveTextContent('a single choice has exactly one answer')
    expect(screen.getByRole('textbox', { name: 'Stored question' })).toHaveTextContent(
      '"id": "broken"',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(window.confirm).toHaveBeenCalledWith('Delete "broken"?')
    expect(put.topics.put.mock.lastCall![0].questions.map((q) => q.id)).toEqual([
      'pick-one',
      'pick-all',
      'twice',
    ])
    expect(window.location.hash).toBe('#/settings/questions')

    act(() => {
      window.location.hash = href({
        page: 'library-item',
        list: 'questions',
        topic: 't',
        item: 'broken',
      })
    })
    expect(await screen.findByText('This question is not available')).toBeInTheDocument()
  })

  it('edits a question as JSON beside a live preview, checked without Python', async () => {
    const runner = fakeRunner()
    const put = renderApp(
      runner,
      { topics: stored() },
      { page: 'library-item', list: 'questions', topic: 't', item: 'pick-one' },
    )
    await userEvent.click(screen.getByRole('link', { name: 'Edit' }))
    expect(window.location.hash).toBe('#/settings/questions/t/pick-one/edit')
    const preview = screen.getByRole('region', { name: 'Preview' })
    const text = EditorView.findFromDOM(
      screen.getByRole('textbox', { name: 'Question JSON' }),
    )!.state.doc.toString()
    expect(text).toContain('"name": "C"')

    enter('Question JSON', text.replace('"right"', '"correct"'))
    expect(
      within(preview)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toContain('correctCorrect')
    enter('Question JSON', text.replace('"answers": [\n    1\n  ]', '"answers": [0, 1]'))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent('a single choice has exactly one answer')
    expect(put.topics.put).not.toHaveBeenCalled()

    enter('Question JSON', text.replace('"right"', '"correct"'))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(window.location.hash).toBe('#/settings/questions/t/pick-one')
    expect(put.topics.put.mock.lastCall![0].questions[0]).toMatchObject({
      id: 'pick-one',
      wordings: [{ options: ['wrong', 'correct'] }],
      source: 'user',
    })
    expect(runner.test).not.toHaveBeenCalled()
  })

  it('opens a broken question to fix it', async () => {
    renderApp(
      fakeRunner(),
      { topics: stored() },
      { page: 'library-item', list: 'questions', topic: 't', item: 'broken' },
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Edit it to fix it.')
    await userEvent.click(screen.getByRole('link', { name: 'Edit' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Not served, because:a single choice has exactly one answer',
    )
    expect(screen.getByRole('region', { name: 'Preview' })).toHaveTextContent(
      'The preview shows once the JSON reads as a question.',
    )
  })

  it('opens from the question count of a concept on the topic page', async () => {
    renderApp(fakeRunner(), { topics: stored() })
    await userEvent.click(screen.getByRole('link', { name: 'Settings' }))
    await userEvent.click(screen.getByRole('link', { name: 'Topics' }))
    await userEvent.click(screen.getByRole('link', { name: 'Topic' }))
    // Broken questions count too, as the library lists them.
    await userEvent.click(screen.getByRole('link', { name: '4 questions of C' }))
    expect(window.location.hash).toBe('#/settings/questions?topic=t')
    expect(rows()).toHaveLength(4)
  })
})
