import { describe, expect, test } from 'bun:test'

import { commentEscapeStep, type CommentEscapeState } from '@/app/forevector/comments/escape'

const plain: CommentEscapeState = {
  inWidget: false,
  searchFocused: false,
  asking: false,
  cardOpen: false,
  unsent: false,
  commenting: true
}

function step(change: Partial<CommentEscapeState>) {
  return commentEscapeStep({ ...plain, ...change })
}

// The measured reference's Escape: one step per press.
describe('comment mode Escape', () => {
  test('a menu, picker, dialog or field takes the key itself', () => {
    expect(step({ inWidget: true, cardOpen: true })).toBe('none')
    expect(step({ inWidget: true })).toBe('none')
  })

  test('nothing more happens while "Discard changes?" waits', () => {
    expect(step({ asking: true, cardOpen: true, unsent: true })).toBe('none')
  })

  test('unsent text asks before the card closes', () => {
    expect(step({ cardOpen: true, unsent: true })).toBe('discard')
  })

  test('an open card closes before anything else', () => {
    expect(step({ cardOpen: true })).toBe('close-card')
    expect(step({ cardOpen: true, searchFocused: true, inWidget: true })).toBe('close-card')
  })

  test('the comments search lets go of focus next', () => {
    expect(step({ searchFocused: true, inWidget: true })).toBe('blur-search')
  })

  test('then the Comment tool is left', () => {
    expect(step({})).toBe('leave-tool')
  })

  test('outside comment mode it does nothing of its own', () => {
    expect(step({ commenting: false })).toBe('none')
  })
})
