import { afterEach, describe, expect, mock, test } from 'bun:test'

import {
  answerDiscard,
  askDiscard,
  claimDiscardDialog,
  discardAsked,
  dropUnsent,
  hasUnsentComment,
  holdUnsent
} from '@/app/forevector/comments/discard'

const releases: (() => void)[] = []

function hold(holds: () => boolean) {
  releases.push(holdUnsent(holds))
}

afterEach(() => {
  for (const release of releases.splice(0)) release()
  if (discardAsked.value) answerDiscard(false)
})

describe('unsent comments', () => {
  test('a composer tells while it holds text, and stops when it goes', () => {
    let text = ''
    const release = holdUnsent(() => text !== '')
    expect(hasUnsentComment()).toBe(false)
    text = 'draft'
    expect(hasUnsentComment()).toBe(true)
    release()
    expect(hasUnsentComment()).toBe(false)
  })

  test('nothing unsent drops at once, without asking', () => {
    const drop = mock(() => undefined)
    dropUnsent(drop)
    expect(drop).toHaveBeenCalledTimes(1)
    expect(discardAsked.value).toBe(false)
  })

  test('unsent text asks first; Discard drops it', async () => {
    hold(() => true)
    const drop = mock(() => undefined)
    const keep = mock(() => undefined)
    dropUnsent(drop, keep)
    expect(discardAsked.value).toBe(true)
    expect(drop).not.toHaveBeenCalled()
    answerDiscard(true)
    await Promise.resolve()
    expect(drop).toHaveBeenCalledTimes(1)
    expect(keep).not.toHaveBeenCalled()
    expect(discardAsked.value).toBe(false)
  })

  test('Keep editing keeps it', async () => {
    hold(() => true)
    const drop = mock(() => undefined)
    const keep = mock(() => undefined)
    dropUnsent(drop, keep)
    answerDiscard(false)
    await Promise.resolve()
    expect(drop).not.toHaveBeenCalled()
    expect(keep).toHaveBeenCalledTimes(1)
  })

  test('asking again while it waits asks the same question once', () => {
    hold(() => true)
    const first = askDiscard()
    expect(askDiscard()).toBe(first)
  })

  test('the first dialog still mounted shows the question', () => {
    const editor = claimDiscardDialog()
    const page = claimDiscardDialog()
    expect(editor.mine.value).toBe(true)
    expect(page.mine.value).toBe(false)
    editor.release()
    expect(page.mine.value).toBe(true)
    page.release()
  })
})
