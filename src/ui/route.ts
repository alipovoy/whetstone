import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { DIFFICULTIES, QUESTION_TYPES, SOURCES, type Difficulty } from '@/content/schema'
import type { ItemList } from '@/core/topics'
import { conceptGroups, PROBLEM_STATUSES, type Filterable, type ItemFilter } from '@/core/problems'
import { ask, dismiss } from './Ask'

// Hash addresses need no server rewrite on GitHub Pages.
export type Route =
  | { page: 'home' }
  // An address no page has: it stays in the address bar as it was.
  | { page: 'not-found'; address: string }
  | { page: 'problems'; filter?: ItemFilter }
  | { page: 'solve'; topic: string; problem: string }
  | { page: 'quizzes' }
  | { page: 'quiz'; id: string }
  | { page: 'reports'; section: 'concepts' }
  | { page: 'reports'; section: 'coding'; filter?: ItemFilter }
  | { page: 'reports'; section: 'quizzes' }
  | { page: 'attempt'; id: string }
  | { page: 'appearance' }
  | { page: 'practice' }
  | { page: 'data' }
  | { page: 'topics' }
  | { page: 'topic'; id: string }
  // Settings, Coding problems or Quiz questions: every stored item; those of disabled topics on
  // request.
  | { page: 'library'; list: ItemList; filter?: ItemFilter; disabled?: boolean }
  | { page: 'library-item'; list: ItemList; topic: string; item: string }
  | { page: 'edit-item'; list: ItemList; topic: string; item: string }
  // Prefilled from where it was opened: concepts by name.
  | {
      page: 'add-items'
      list: ItemList
      topic?: string
      concepts?: string[]
      difficulty?: Difficulty
      special?: string
    }

export type Section = 'home' | 'coding' | 'quizzes' | 'reports' | 'settings'

export function parseRoute(hash: string): Route {
  const mark = hash.indexOf('?')
  const address = mark < 0 ? hash : hash.slice(0, mark)
  const query = mark < 0 ? '' : hash.slice(mark + 1)
  const parts = address
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p)
      } catch {
        return p
      }
    })
  if (parts.length === 0) return { page: 'home' }
  const notFound: Route = { page: 'not-found', address: hash }
  const [first, second, third, fourth, fifth, ...rest] = parts
  if (rest.length > 0) return notFound
  const list = LISTS.find((l) => first === 'settings' && second === l)
  if (list) {
    if (fifth === EDIT && third && fourth)
      return { page: 'edit-item', list, topic: third, item: fourth }
    if (fifth) return notFound
    if (third && fourth) return { page: 'library-item', list, topic: third, item: fourth }
    if (third === ADD) return addRoute(list, query)
    if (third) return notFound
    const library = withFilter({ page: 'library', list }, query)
    return new URLSearchParams(query).get(DISABLED) === SHOWN
      ? { ...library, disabled: true }
      : library
  }
  if (fourth) return notFound
  switch (first) {
    case 'coding':
      if (second && third) return { page: 'solve', topic: second, problem: third }
      if (second) return notFound
      return withFilter({ page: 'problems' }, query)
    case 'quizzes':
      if (third) return notFound
      return second ? { page: 'quiz', id: second } : { page: 'quizzes' }
    case 'reports':
      if (second === 'coding' && third) return { page: 'attempt', id: third }
      if (third) return notFound
      if (second === 'coding') return withFilter({ page: 'reports', section: 'coding' }, query)
      if (second === 'quizzes') return { page: 'reports', section: 'quizzes' }
      if (second && second !== 'concepts') return notFound
      return { page: 'reports', section: 'concepts' }
    case 'settings':
      if (second === 'topics') return third ? { page: 'topic', id: third } : { page: 'topics' }
      if (third) return notFound
      if (second === 'data') return { page: 'data' }
      if (second === 'practice') return { page: 'practice' }
      if (second && second !== 'appearance') return notFound
      return { page: 'appearance' }
    default:
      return notFound
  }
}

export function href(route: Route): string {
  const path = (...parts: string[]) => '#/' + parts.map(encodeURIComponent).join('/')
  switch (route.page) {
    case 'home':
      return '#/'
    case 'not-found':
      return route.address
    case 'problems':
      return path('coding') + filterQuery(route.filter)
    case 'solve':
      return path('coding', route.topic, route.problem)
    case 'quizzes':
      return path('quizzes')
    case 'quiz':
      return path('quizzes', route.id)
    case 'reports':
      return route.section === 'coding'
        ? path('reports', 'coding') + filterQuery(route.filter)
        : path('reports', route.section)
    case 'attempt':
      return path('reports', 'coding', route.id)
    case 'appearance':
      return path('settings', 'appearance')
    case 'practice':
      return path('settings', 'practice')
    case 'data':
      return path('settings', 'data')
    case 'topics':
      return path('settings', 'topics')
    case 'topic':
      return path('settings', 'topics', route.id)
    case 'library': {
      const params = filterParams(route.filter)
      if (route.disabled) params.set(DISABLED, SHOWN)
      return path('settings', route.list) + queryText(params)
    }
    case 'library-item':
      return path('settings', route.list, route.topic, route.item)
    case 'edit-item':
      return path('settings', route.list, route.topic, route.item, EDIT)
    case 'add-items': {
      const params = new URLSearchParams()
      if (route.topic) params.set('topic', route.topic)
      for (const name of route.concepts ?? []) params.append(CONCEPT, name)
      if (route.difficulty) params.set('difficulty', route.difficulty)
      if (route.special) params.set('special', route.special)
      return path('settings', route.list, ADD) + queryText(params)
    }
  }
}

const LISTS: ItemList[] = ['problems', 'questions']
const TEXT_FILTERS = ['search', 'topic'] as const
const OFF_CONCEPTS = 'without'
const DISABLED = 'disabled'
const ADD = 'add'
const EDIT = 'edit'
const CONCEPT = 'concept'
const SHOWN = 'shown'

function withFilter<R extends Route & { filter?: ItemFilter }>(route: R, query: string): R {
  const params = new URLSearchParams(query)
  const filter: ItemFilter = {}
  for (const key of TEXT_FILTERS) {
    const value = params.get(key)
    if (value) filter[key] = value
  }
  const off = params.getAll(OFF_CONCEPTS).filter(Boolean)
  if (off.length) filter.offConcepts = off
  const difficulty = DIFFICULTIES.find((d) => d === params.get('difficulty'))
  if (difficulty) filter.difficulty = difficulty
  const status = PROBLEM_STATUSES.find((s) => s === params.get('status'))
  if (status) filter.status = status
  const source = SOURCES.find((s) => s === params.get('source'))
  if (source) filter.source = source
  const type = QUESTION_TYPES.find((t) => t === params.get('type'))
  if (type) filter.type = type
  return Object.keys(filter).length ? { ...route, filter } : route
}

function addRoute(list: ItemList, query: string): Route {
  const params = new URLSearchParams(query)
  const route: Route = { page: 'add-items', list }
  const topic = params.get('topic')
  if (topic) route.topic = topic
  const concepts = params.getAll(CONCEPT).filter(Boolean)
  if (concepts.length) route.concepts = concepts
  const difficulty = DIFFICULTIES.find((d) => d === params.get('difficulty'))
  if (difficulty) route.difficulty = difficulty
  const special = params.get('special')
  if (special) route.special = special
  return route
}

function filterQuery(filter?: ItemFilter): string {
  return queryText(filterParams(filter))
}

function queryText(params: URLSearchParams): string {
  const text = params.toString()
  return text && '?' + text
}

function filterParams(filter: ItemFilter = {}): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of TEXT_FILTERS) {
    const value = filter[key]
    if (value) params.set(key, value)
  }
  for (const name of filter.offConcepts ?? []) params.append(OFF_CONCEPTS, name)
  if (filter.difficulty) params.set('difficulty', filter.difficulty)
  if (filter.status) params.set('status', filter.status)
  if (filter.source) params.set('source', filter.source)
  if (filter.type) params.set('type', filter.type)
  return params
}

// Add items, prefilled from a filter: its topic, the concepts it keeps of that topic, and its
// difficulty.
export function addItemsFor(list: ItemList, filter: ItemFilter, entries: Filterable[]): Route {
  const { topic, offConcepts, difficulty } = filter
  const kept =
    topic && offConcepts
      ? conceptGroups(entries, topic)
          .flatMap((g) => g.names)
          .filter((n) => !offConcepts.includes(n))
      : []
  return {
    page: 'add-items',
    list,
    topic,
    concepts: kept.length ? kept : undefined,
    difficulty,
  }
}

// The last route shown of those `of` takes, for the way back to it as it was filtered.
export function useLastRoute(route: Route, initial: Route, of: (route: Route) => boolean): Route {
  const [last, setLast] = useState(initial)
  if (of(route) && href(route) !== href(last)) setLast(route)
  return last
}

export function sectionOf(route: Route): Section {
  switch (route.page) {
    case 'home':
    case 'not-found':
      return 'home'
    case 'problems':
    case 'solve':
      return 'coding'
    case 'quizzes':
    case 'quiz':
      return 'quizzes'
    case 'reports':
    case 'attempt':
      return 'reports'
    case 'appearance':
    case 'practice':
    case 'data':
    case 'topics':
    case 'topic':
    case 'library':
    case 'library-item':
    case 'add-items':
    case 'edit-item':
      return 'settings'
  }
}

const listeners = new Set<() => void>()

// While Python checks code, the page is held: links are off and a change of address is undone.
let holds = 0
const holdListeners = new Set<() => void>()
const setHolds = (n: number) => {
  holds = n
  holdListeners.forEach((l) => l())
}

export function useHold(held: boolean): void {
  useEffect(() => {
    if (!held) return
    setHolds(holds + 1)
    return () => setHolds(holds - 1)
  }, [held])
}

const onHolds = (listener: () => void) => {
  holdListeners.add(listener)
  return () => holdListeners.delete(listener)
}
export const useHeld = (): boolean => useSyncExternalStore(onHolds, () => holds > 0)

// A page with unsaved work asks before it is left or closed; only the browser can ask on
// closing. Gives the question while the work is unsaved.
let leaveQuestion: (() => string | undefined) | null = null
// Returns a mark of the work as saved, for a save that leaves the page in the same click.
export function useUnsavedGuard(unsaved: boolean, question: string): () => void {
  const latest = useRef({ unsaved, question })
  useEffect(() => {
    latest.current = { unsaved, question }
  })
  useEffect(() => {
    leaveQuestion = () => (latest.current.unsaved ? latest.current.question : undefined)
    const unload = (event: BeforeUnloadEvent) => {
      if (latest.current.unsaved) event.preventDefault()
    }
    window.addEventListener('beforeunload', unload)
    return () => {
      leaveQuestion = null
      window.removeEventListener('beforeunload', unload)
    }
  }, [])
  return () => {
    latest.current.unsaved = false
  }
}

// The app's own navigation passed the guard already, and may come as a check ends, before the
// page is told it is no longer held.
let navigating = false

// Shows the page at once; the browser's hashchange arrives later and finds it shown.
export function navigate(route: Route): void {
  const question = leaveQuestion?.()
  if (!question) return go(route)
  void ask(question, 'Leave').then((yes) => {
    if (yes) go(route)
  })
}

function go(route: Route) {
  window.location.hash = href(route)
  navigating = true
  listeners.forEach((l) => l())
  navigating = false
}

// For changes within a page, such as a filter: Back skips them. replaceState fires no hashchange.
export function replaceRoute(route: Route): void {
  window.history.replaceState(null, '', href(route))
  listeners.forEach((l) => l())
}

// While held, or while the page asks whether to leave, a change of address (Back, a typed URL)
// is undone, so a running check or unsaved work is not left behind. pushState does not fire
// hashchange, so undoing does not loop. Leaving after all goes back over the undo, to the
// address that was asked for, and finds it shown.
export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash)
  const shown = useRef(hash)
  useEffect(() => {
    const show = (next: string) => {
      dismiss()
      shown.current = next
      setHash(next)
    }
    const onChange = () => {
      const next = window.location.hash
      if (next === shown.current) return
      const question = leaveQuestion?.()
      if (navigating || (holds === 0 && !question)) return show(next)
      window.history.pushState(null, '', shown.current || '#/')
      if (holds === 0 && question)
        void ask(question, 'Leave').then((yes) => {
          if (!yes) return
          show(next)
          window.history.back()
        })
    }
    window.addEventListener('hashchange', onChange)
    listeners.add(onChange)
    return () => {
      window.removeEventListener('hashchange', onChange)
      listeners.delete(onChange)
    }
  }, [])
  return parseRoute(hash)
}
