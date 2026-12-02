import algorithms from './algorithms.json'
import bitsAndMath from './bits-and-math.json'
import complexityAnalysis from './complexity-analysis.json'
import dataStructures from './data-structures.json'
import objectOrientedDesign from './object-oriented-design.json'
import pythonAdvanced from './python-advanced.json'
import pythonBasics from './python-basics.json'
import pythonStandardLibrary from './python-standard-library.json'
import systemDesign from './system-design.json'
import testing from './testing.json'
import { validateTopicFile, type TopicFile } from './schema'

function load(input: unknown): TopicFile {
  const result = validateTopicFile(input)
  if (!result.ok) throw new Error(`Built-in topic is invalid:\n${result.errors.join('\n')}`)
  return result.file
}

// Each built-in topic with the database version that adds it: a new topic comes with a new version.
const tagged: [unknown, number][] = [
  [dataStructures, 7],
  [algorithms, 7],
  [complexityAnalysis, 7],
  [bitsAndMath, 7],
  [pythonBasics, 8],
  [pythonStandardLibrary, 8],
  [pythonAdvanced, 8],
  [objectOrientedDesign, 9],
  [testing, 9],
  [systemDesign, 9],
]

export type BuiltInTopic = TopicFile & { since: number }

export const builtInTopics: BuiltInTopic[] = tagged.map(([input, since]) => ({
  ...load(input),
  since,
}))
