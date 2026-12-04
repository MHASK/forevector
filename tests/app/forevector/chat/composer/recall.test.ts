import { describe, expect, test } from 'bun:test'

import { createPromptRecall } from '@/app/forevector/chat/composer/recall'

const RING = ['oldest', 'middle', 'newest']

describe('prompt recall', () => {
  test('Up walks back from the newest and stops at the oldest, keeping the field there', () => {
    const recall = createPromptRecall()
    expect(recall.step('up', RING, 'typed')).toEqual({ text: 'newest', caret: 'start' })
    expect(recall.step('up', RING, 'newest')).toEqual({ text: 'middle', caret: 'start' })
    expect(recall.step('up', RING, 'middle')).toEqual({ text: 'oldest', caret: 'start' })
    expect(recall.step('up', RING, 'oldest, edited')).toEqual({
      text: 'oldest, edited',
      caret: 'start'
    })
  })

  test('Down walks forward and past the newest puts back what was typed', () => {
    const recall = createPromptRecall()
    recall.step('up', RING, 'half typed')
    recall.step('up', RING, 'newest')
    expect(recall.step('down', RING, 'middle')).toEqual({ text: 'newest', caret: 'end' })
    expect(recall.step('down', RING, 'newest')).toEqual({ text: 'half typed', caret: 'end' })
    expect(recall.walking()).toBe(false)
    expect(recall.step('down', RING, 'half typed')).toBeNull()
  })

  test('leaves the keys to the caret with nothing to recall or no walk under way', () => {
    const recall = createPromptRecall()
    expect(recall.step('up', [], '')).toBeNull()
    expect(recall.step('down', RING, '')).toBeNull()
  })

  test('a reset starts the next walk from the newest again', () => {
    const recall = createPromptRecall()
    recall.step('up', RING, '')
    recall.step('up', RING, 'newest')
    recall.reset()
    expect(recall.walking()).toBe(false)
    expect(recall.step('up', RING, '')).toEqual({ text: 'newest', caret: 'start' })
  })
})
