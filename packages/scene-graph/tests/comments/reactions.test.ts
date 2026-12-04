import { describe, expect, test } from 'bun:test'

import * as v from 'valibot'

import { SceneGraph } from '@open-pencil/scene-graph'
import type { CommentReply, CommentThread } from '@open-pencil/scene-graph'
import {
  commentThreadsSchema,
  editMessage,
  findCommentMessage,
  hasNewerComments,
  mergeCommentThreads,
  mergeReactions,
  readComments,
  shownReactions,
  toggleReaction,
  writeComments
} from '@open-pencil/scene-graph/comments'

const T = (minute: number) => `2026-12-04T10:${String(minute).padStart(2, '0')}:00.000Z`

function reply(id: string, patch: Partial<CommentReply> = {}): CommentReply {
  return { id, author: 'Mo', text: id, createdAt: T(1), ...patch }
}

function thread(patch: Partial<CommentThread> = {}): CommentThread {
  return {
    id: 't',
    pageId: '0:1',
    x: 0,
    y: 0,
    author: 'Mo',
    text: 'Spacing feels tight',
    createdAt: T(0),
    updatedAt: T(0),
    resolved: false,
    replies: [reply('r')],
    ...patch
  }
}

/** Who reacts with each emoji, as the chips show it. */
const chips = (entry: { reactions?: CommentThread['reactions'] } | undefined) =>
  shownReactions(entry?.reactions).map((reaction) => [reaction.emoji, reaction.by.toSorted()])

describe('reactions', () => {
  test('a person reacts, a second joins, and the first takes theirs back', () => {
    let next = toggleReaction(thread(), 't', '👍', 'Mo', T(2))
    expect(chips(next)).toEqual([['👍', ['Mo']]])
    next = toggleReaction(next, 't', '👍', 'Nblessing', T(3))
    next = toggleReaction(next, 't', '🎉', 'Nblessing', T(3))
    expect(chips(next)).toEqual([
      ['👍', ['Mo', 'Nblessing']],
      ['🎉', ['Nblessing']]
    ])
    next = toggleReaction(next, 't', '👍', 'Mo', T(4))
    expect(chips(next)).toEqual([
      ['👍', ['Nblessing']],
      ['🎉', ['Nblessing']]
    ])
    // Taken back, Mo stays listed with the time, so an older copy cannot bring it back.
    expect(next.reactions?.[0]?.at?.Mo).toBe(T(4))
  })

  test('reacts to a reply, never to a deleted one, and leaves the others alone', () => {
    const base = thread({ replies: [reply('r'), reply('gone', { deleted: true })] })
    const next = toggleReaction(base, 'r', '👀', 'Mo', T(2))
    expect(chips(findCommentMessage(next, 'r'))).toEqual([['👀', ['Mo']]])
    expect(next.reactions).toBeUndefined()
    expect(toggleReaction(base, 'gone', '👀', 'Mo', T(2))).toBe(base)
    expect(toggleReaction(base, 'missing', '👀', 'Mo', T(2))).toBe(base)
  })

  test('a change made on a slow clock still lands after what the copy knew', () => {
    const added = toggleReaction(thread(), 't', '👍', 'Mo', T(5))
    const removed = toggleReaction(added, 't', '👍', 'Mo', T(4))
    expect(chips(removed)).toEqual([])
    expect(removed.reactions?.[0]?.at?.Mo && removed.reactions[0].at.Mo > T(5)).toBe(true)
    expect(chips(mergeCommentThreads([added], [removed])[0])).toEqual([])
  })

  test('merging joins people per emoji and keeps a removal over an older addition', () => {
    const merged = mergeReactions(
      [
        { emoji: '👍', by: ['Mo'], at: { Mo: T(1) } },
        { emoji: '🎉', by: [], at: { Mo: T(5) } }
      ],
      [
        { emoji: '👍', by: ['Nblessing'], at: { Nblessing: T(2) } },
        { emoji: '🎉', by: ['Mo'], at: { Mo: T(3) } },
        { emoji: '🔥', by: ['Ada'] }
      ]
    )
    expect(chips({ reactions: merged })).toEqual([
      ['👍', ['Mo', 'Nblessing']],
      ['🔥', ['Ada']]
    ])
    expect(merged?.find((reaction) => reaction.emoji === '🎉')?.at).toEqual({ Mo: T(5) })
    expect(mergeReactions(undefined, undefined)).toBeUndefined()
  })

  test('at the same moment, adding wins over taking back', () => {
    const merged = mergeReactions(
      [{ emoji: '👍', by: [], at: { Mo: T(1) } }],
      [{ emoji: '👍', by: ['Mo'], at: { Mo: T(1) } }]
    )
    expect(chips({ reactions: merged })).toEqual([['👍', ['Mo']]])
  })
})

describe('editing a message', () => {
  test('changes the first comment or a reply, marking only when, never a deleted one', () => {
    const base = thread({ replies: [reply('r'), reply('gone', { deleted: true })] })
    const first = editMessage(base, 't', 'Spacing feels tight\naround the header', T(2))
    expect(first.text).toBe('Spacing feels tight\naround the header')
    expect(first.editedAt).toBe(T(2))
    const second = editMessage(base, 'r', 'Agreed, 16px', T(3))
    expect(findCommentMessage(second, 'r')).toMatchObject({ text: 'Agreed, 16px', editedAt: T(3) })
    expect(second.text).toBe(base.text)
    expect(editMessage(base, 'gone', 'back', T(3))).toBe(base)
  })

  test('the latest edit wins a merge even when the other copy changed the thread later', () => {
    // Mo edits the comment; Nblessing, not having seen it yet, reacts later.
    const mine = editMessage(thread(), 't', 'Edited by Mo', T(2))
    const theirs = toggleReaction(thread(), 't', '👍', 'Nblessing', T(3))
    for (const [local, remote] of [
      [mine, theirs],
      [theirs, mine]
    ] as const) {
      const [merged] = mergeCommentThreads(
        [{ ...local, updatedAt: T(2) }],
        [{ ...remote, updatedAt: T(3) }]
      )
      expect(merged?.text).toBe('Edited by Mo')
      expect(merged?.editedAt).toBe(T(2))
      expect(chips(merged)).toEqual([['👍', ['Nblessing']]])
    }
  })

  test('a reply edited in one copy and reacted to in another keeps both', () => {
    const mine = editMessage(thread(), 'r', 'Or 12px', T(2))
    const theirs = toggleReaction(thread(), 'r', '💯', 'Nblessing', T(3))
    const [merged] = mergeCommentThreads([mine], [theirs])
    expect(findCommentMessage(merged as CommentThread, 'r')?.text).toBe('Or 12px')
    expect(chips(findCommentMessage(merged as CommentThread, 'r'))).toEqual([['💯', ['Nblessing']]])
  })
})

describe('two peers', () => {
  /**
   * A room keeps one value per field, so two peers writing `reactions` at once leave one of them;
   * each peer then merges what it had with what arrived and writes again, as
   * `followDocumentComments` does, until neither holds anything the other lacks.
   */
  function settle(first: CommentThread[], second: CommentThread[], roomTakes: CommentThread[]) {
    let a = first
    let b = second
    let room = roomTakes
    for (let round = 0; round < 4; round++) {
      for (const side of ['a', 'b'] as const) {
        const local = side === 'a' ? a : b
        const next = hasNewerComments(local, room) ? mergeCommentThreads(local, room) : room
        room = next
        if (side === 'a') a = next
        else b = next
      }
    }
    return { a, b }
  }

  test('one adds while the other takes a reaction back, and both see the same', () => {
    // Both start with Mo's 👍; Mo takes it back while Nblessing adds 👍 and 🔥.
    const start = toggleReaction(thread(), 't', '👍', 'Mo', T(1))
    const mo = toggleReaction(start, 't', '👍', 'Mo', T(2))
    const nb = toggleReaction(
      toggleReaction(start, 't', '👍', 'Nblessing', T(3)),
      't',
      '🔥',
      'Nblessing',
      T(3)
    )
    for (const winner of [mo, nb]) {
      const { a, b } = settle([mo], [nb], [winner])
      expect(chips(a[0])).toEqual([
        ['👍', ['Nblessing']],
        ['🔥', ['Nblessing']]
      ])
      expect(chips(b[0])).toEqual(chips(a[0]))
      expect(hasNewerComments(a, b)).toBe(false)
      expect(hasNewerComments(b, a)).toBe(false)
    }
  })

  test('a removal reaches a peer that still has the reaction', () => {
    const start = toggleReaction(thread(), 'r', '👍', 'Mo', T(1))
    const removed = toggleReaction(start, 'r', '👍', 'Mo', T(2))
    expect(hasNewerComments([removed], [start])).toBe(true)
    expect(hasNewerComments([start], [removed])).toBe(false)
    const { a, b } = settle([removed], [start], [start])
    expect(chips(findCommentMessage(a[0] as CommentThread, 'r'))).toEqual([])
    expect(chips(findCommentMessage(b[0] as CommentThread, 'r'))).toEqual([])
  })

  test('an edit reaches a peer even when its copy of the thread is newer', () => {
    const edited = { ...editMessage(thread(), 'r', 'Or 12px', T(2)), updatedAt: T(2) }
    const later = { ...thread(), updatedAt: T(4), resolved: true }
    expect(hasNewerComments([edited], [later])).toBe(true)
    const { a, b } = settle([edited], [later], [later])
    for (const copy of [a[0], b[0]]) {
      expect(findCommentMessage(copy as CommentThread, 'r')?.text).toBe('Or 12px')
      expect(copy?.resolved).toBe(true)
    }
  })
})

describe('kept in the file', () => {
  test('reactions and edits read back from what a file or room holds', () => {
    // As the file's plugin data stores it: JSON text.
    const text = JSON.stringify([
      toggleReaction(editMessage(thread(), 'r', 'Or 12px', T(2)), 't', '👍', 'Mo', T(3))
    ])
    const [read] = v.parse(v.pipe(v.string(), v.parseJson(), commentThreadsSchema), text)
    expect(chips(read)).toEqual([['👍', ['Mo']]])
    expect(read?.reactions?.[0]?.at).toEqual({ Mo: T(3) })
    expect(findCommentMessage(read as CommentThread, 'r')).toMatchObject({
      text: 'Or 12px',
      editedAt: T(2)
    })
  })

  test('reactions that cannot be read are left out, and the thread still reads', () => {
    const [read] = v.parse(commentThreadsSchema, [
      {
        ...thread(),
        reactions: [{ emoji: '' }, { emoji: '👍', by: ['Mo'] }, 7, { emoji: '🎉', by: 'x' }],
        editedAt: 5,
        replies: [{ ...reply('r'), reactions: 'nope' }]
      }
    ])
    // 🎉's unreadable people read as nobody, so it shows no chip.
    expect(read?.reactions?.map((reaction) => reaction.emoji)).toEqual(['👍', '🎉'])
    expect(chips(read)).toEqual([['👍', ['Mo']]])
    expect(read?.editedAt).toBeUndefined()
    expect(read?.replies[0]?.reactions).toBeUndefined()
  })

  test('the document node keeps them', () => {
    const graph = new SceneGraph()
    const reacted = toggleReaction(
      editMessage(thread(), 't', 'Edited', T(2)),
      'r',
      '🔥',
      'Mo',
      T(3)
    )
    writeComments(graph, [reacted])
    const [read] = readComments(graph)
    expect(read?.text).toBe('Edited')
    expect(read?.editedAt).toBe(T(2))
    expect(chips(findCommentMessage(read as CommentThread, 'r'))).toEqual([['🔥', ['Mo']]])
  })
})
