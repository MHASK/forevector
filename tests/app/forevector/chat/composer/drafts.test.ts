import { describe, expect, test } from 'bun:test'

import {
  CHAT_DRAFT_PREFIX,
  composerKey,
  HISTORY_CAP,
  parseHistory,
  pushHistory
} from '@/app/forevector/chat/composer/drafts'

describe('chat composer draft keys', () => {
  test('are one per conversation, and a chat with none yet shares one slot', () => {
    expect(composerKey(CHAT_DRAFT_PREFIX, 'a')).toBe('forevector:chat-draft:a')
    expect(composerKey(CHAT_DRAFT_PREFIX, 'a')).not.toBe(composerKey(CHAT_DRAFT_PREFIX, 'b'))
    expect(composerKey(CHAT_DRAFT_PREFIX, null)).toBe(composerKey(CHAT_DRAFT_PREFIX, undefined))
  })
})

describe('chat composer recall ring', () => {
  test('keeps sent messages newest last, without a repeat of the newest', () => {
    expect(pushHistory(pushHistory(pushHistory([], 'a'), 'b'), 'b')).toEqual(['a', 'b'])
    expect(pushHistory(['a', 'b'], 'a')).toEqual(['a', 'b', 'a'])
  })

  test('drops the oldest past the cap', () => {
    let ring: string[] = []
    for (let index = 0; index <= HISTORY_CAP; index++) ring = pushHistory(ring, `m${index}`)
    expect(ring).toHaveLength(HISTORY_CAP)
    expect(ring[0]).toBe('m1')
    expect(ring.at(-1)).toBe(`m${HISTORY_CAP}`)
  })

  test('reads back from storage, ignoring what is not a list of messages', () => {
    expect(parseHistory(JSON.stringify(['/review', 'make the header taller']))).toEqual([
      '/review',
      'make the header taller'
    ])
    expect(parseHistory(null)).toEqual([])
    expect(parseHistory('{"not":"a list"}')).toEqual([])
    expect(parseHistory('["ok", 3, null]')).toEqual(['ok'])
    expect(parseHistory('["cut sh')).toEqual([])
  })
})
