export function plural(n: number, noun: string, nouns = `${noun}s`): string {
  return `${n} ${n === 1 ? noun : nouns}`
}

// Saved work by kind, leaving out a kind with none: "1 attempt and 2 quizzes".
export const workCount = (attempts: number, quizzes: number): string =>
  [attempts && plural(attempts, 'attempt'), quizzes && plural(quizzes, 'quiz', 'quizzes')]
    .filter(Boolean)
    .join(' and ')

export function formatWhen(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export const toggled = <T>(list: T[], item: T): T[] =>
  list.includes(item) ? list.filter((i) => i !== item) : [...list, item]

export const capital = (s: string) => s[0].toUpperCase() + s.slice(1)
