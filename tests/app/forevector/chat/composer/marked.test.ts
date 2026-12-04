import { describe, expect, test } from 'bun:test'

import { markedRuns, matchedLetters } from '@/app/forevector/chat/composer/marked'

describe('suggestion marking', () => {
  test('marks the first run that holds the query whole', () => {
    expect(matchedLetters('Header', 'ead')).toEqual([1, 2, 3])
    expect(markedRuns('Header', 'EAD')).toEqual([
      { text: 'H', matched: false },
      { text: 'ead', matched: true },
      { text: 'er', matched: false }
    ])
  })

  test('else marks each letter in order', () => {
    expect(matchedLetters('compact', 'cpt')).toEqual([0, 3, 6])
  })

  test('leaves the name plain when nothing matched or nothing was typed', () => {
    expect(matchedLetters('review', 'xyz')).toEqual([])
    expect(markedRuns('review', 'xyz')).toEqual([{ text: 'review', matched: true }])
    expect(markedRuns('review', '')).toEqual([{ text: 'review', matched: true }])
  })
})
