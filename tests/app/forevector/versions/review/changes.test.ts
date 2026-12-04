import { describe, expect, test } from 'bun:test'

import {
  bothSides,
  changeLines,
  pointKey,
  screenPieces,
  sinceLastReview
} from '@/app/forevector/versions/review/changes'

import { branchWork, frame, welcomeChanges } from './fixtures'

function pieceOf(id: string) {
  const found = welcomeChanges().pieces.find((piece) => piece.id === id)
  if (!found) throw new Error(`No piece ${id}`)
  return found
}

describe('since my last review', () => {
  test('is what changed after the round the viewer last reviewed', async () => {
    const work = await branchWork()
    await work.edit()
    await work.round()
    // Bo never reviewed: there is nothing to compare from.
    expect(sinceLastReview(work.branch(), 'bo')).toBeNull()
    await work.verdict('changes')
    // Nothing new since Bo reviewed round 1.
    expect(sinceLastReview(work.branch(), 'bo')).toBeNull()
    await work.edit()
    await work.round()
    const range = sinceLastReview(work.branch(), 'bo')
    expect(range && pointKey(range.from)).toBe('round:1')
    expect(range && pointKey(range.to)).toBe('latest')
    expect(sinceLastReview(work.branch(), 'ana')).toBeNull()
  })
})

describe('a screen’s layers', () => {
  test('are its changed layers in order, nudges left out', () => {
    const changes = welcomeChanges()
    const [welcome] = changes.frames
    if (!welcome) throw new Error('No frame')
    expect(screenPieces(changes, welcome).map((piece) => piece.id)).toEqual([
      'card',
      'badge',
      'caption'
    ])
  })

  test('read as plain lines: what it was, what it is', () => {
    expect(changeLines(pieceOf('card'))).toEqual([
      { key: 'fills', label: 'Fill', before: 'Neutral/900', after: 'Sand/500' }
    ])
    expect(changeLines(pieceOf('badge')).map((line) => line.before)).toEqual([null, null])
    expect(changeLines(pieceOf('caption'))[0]?.after).toBeNull()
    expect(changeLines(pieceOf('title'))).toEqual([])
  })

  test('only a screen on both sides takes the slider', () => {
    expect(bothSides(frame({ id: 'a' }))).toBe(true)
    expect(bothSides(frame({ id: 'b', status: 'added' }))).toBe(false)
    expect(bothSides(frame({ id: 'c', status: 'deleted' }))).toBe(false)
  })
})
