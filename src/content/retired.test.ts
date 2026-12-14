import { describe, expect, it } from 'vitest'
import { builtInTopics } from '.'
import { RETIRED_CONCEPTS } from './retired'

describe('RETIRED_CONCEPTS', () => {
  it('names built-in topics, and concepts they no longer have', () => {
    for (const [id, retired] of RETIRED_CONCEPTS) {
      const file = builtInTopics.find((f) => f.topic.id === id)
      expect(file, id).toBeDefined()
      const concepts = file!.topic.concepts.map((c) => c.id)
      for (const concept of retired) expect(concepts).not.toContain(concept)
    }
  })
})
