import { describe, expect, test } from 'bun:test'

import {
  CHAT_CLOSED,
  CHAT_HOLD_MS,
  CHAT_MAX_LENGTH,
  chatWire,
  clampChatText,
  reduceChat,
  type ChatEvent,
  type ChatState
} from '@/app/forevector/presence/chat/state'

function play(events: ChatEvent[], from: ChatState = CHAT_CLOSED): ChatState {
  return events.reduce(reduceChat, from)
}

describe('cursor chat', () => {
  test('/ opens an empty bubble, and only for someone who may chat', () => {
    expect(play([{ type: 'open', allowed: true }])).toEqual({ kind: 'composing', text: '' })
    expect(play([{ type: 'open', allowed: false }])).toBe(CHAT_CLOSED)
  })

  test('what is typed shows as it is typed', () => {
    const state = play([
      { type: 'open', allowed: true },
      { type: 'input', text: 'h' },
      { type: 'input', text: 'hi there' }
    ])
    expect(state).toEqual({ kind: 'composing', text: 'hi there' })
    expect(chatWire(state)).toEqual({ text: 'hi there', sent: false })
  })

  test('Enter keeps it a few seconds, then it goes', () => {
    const sent = play([
      { type: 'open', allowed: true },
      { type: 'input', text: '  look here  ' },
      { type: 'submit', now: 1_000 }
    ])
    expect(sent).toEqual({ kind: 'sent', text: 'look here', until: 1_000 + CHAT_HOLD_MS })
    expect(chatWire(sent)).toEqual({ text: 'look here', sent: true })
    expect(reduceChat(sent, { type: 'tick', now: 1_000 + CHAT_HOLD_MS - 1 })).toBe(sent)
    expect(reduceChat(sent, { type: 'tick', now: 1_000 + CHAT_HOLD_MS })).toBe(CHAT_CLOSED)
  })

  test('Enter on an empty bubble just closes it', () => {
    expect(
      play([
        { type: 'open', allowed: true },
        { type: 'submit', now: 0 }
      ])
    ).toBe(CHAT_CLOSED)
    expect(
      play([
        { type: 'open', allowed: true },
        { type: 'input', text: '   ' },
        { type: 'blur', now: 0 }
      ])
    ).toBe(CHAT_CLOSED)
  })

  test('Escape takes it away at once, typed or sent', () => {
    const typing = play([
      { type: 'open', allowed: true },
      { type: 'input', text: 'oops' }
    ])
    expect(reduceChat(typing, { type: 'cancel' })).toBe(CHAT_CLOSED)
    const sent = reduceChat(typing, { type: 'submit', now: 0 })
    expect(reduceChat(sent, { type: 'cancel' })).toBe(CHAT_CLOSED)
    expect(chatWire(CHAT_CLOSED)).toBeNull()
  })

  test('/ while a message is up starts a new one', () => {
    const sent = play([
      { type: 'open', allowed: true },
      { type: 'input', text: 'one' },
      { type: 'submit', now: 0 }
    ])
    expect(reduceChat(sent, { type: 'open', allowed: true })).toEqual({
      kind: 'composing',
      text: ''
    })
  })

  test('input outside a bubble does nothing', () => {
    expect(reduceChat(CHAT_CLOSED, { type: 'input', text: 'x' })).toBe(CHAT_CLOSED)
  })

  test('messages stay on one line and short, counting an emoji as one', () => {
    expect(clampChatText('a\nb\r\nc\u2028d')).toBe('a b c d')
    const long = 'x'.repeat(CHAT_MAX_LENGTH + 20)
    expect(clampChatText(long)).toHaveLength(CHAT_MAX_LENGTH)
    const family = '\u{1F468}‍\u{1F469}‍\u{1F467}'
    const emoji = family.repeat(CHAT_MAX_LENGTH + 5)
    const clamped = clampChatText(emoji)
    expect([
      ...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(clamped)
    ]).toHaveLength(CHAT_MAX_LENGTH)
    expect(clampChatText('Größe 日本語')).toBe('Größe 日本語')
  })
})
