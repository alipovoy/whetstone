export const searchWords = (text: string): string[] =>
  text.toLowerCase().split(/\s+/).filter(Boolean)

export const hasWords = (text: string, words: string[]): boolean => {
  const lower = text.toLowerCase()
  return words.every((w) => lower.includes(w))
}
