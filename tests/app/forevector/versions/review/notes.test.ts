import { describe, expect, test } from 'bun:test'

import {
  conflictPieces,
  resolutionOf,
  unresolvedCount,
  withResolution
} from '@/app/forevector/versions/review/notes'

import { changeSet, piece } from './fixtures'

describe('conflicts note', () => {
  test('resolves one layer at a time, as Keep main or Keep this', () => {
    const pieces = conflictPieces(
      changeSet({
        pieces: [
          piece({ id: 'a', name: 'A', conflict: 'property' }),
          piece({ id: 'b', name: 'B' }),
          piece({ id: 'c', name: 'C', conflict: 'edit-delete' })
        ]
      })
    )
    expect(pieces.map((each) => each.id)).toEqual(['a', 'c'])
    const resolved = withResolution({}, 'a', 'main')
    expect(resolutionOf(resolved, 'a')).toBe('main')
    expect(resolutionOf(resolved, 'c')).toBeNull()
    expect(unresolvedCount(pieces, resolved)).toBe(1)
    expect(unresolvedCount(pieces, withResolution(resolved, 'c', 'branch'))).toBe(0)
  })
})
