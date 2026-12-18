import { DEFAULT_PRACTICE_DAYS, PRACTICE_DAY_CHOICES } from '@/core/practice'
import { preference } from './preference'

export const conceptsHidden = preference(
  'whetstone.concepts',
  (stored) => stored === 'hidden',
  (hidden) => (hidden ? 'hidden' : 'shown'),
  false,
)

// Read when a result is decided, so a change applies from then on.
export const practiceDays = preference(
  'whetstone.practice-days',
  (stored) => PRACTICE_DAY_CHOICES.find((d) => String(d) === stored),
  String,
  DEFAULT_PRACTICE_DAYS,
)
