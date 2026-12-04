import { describe, expect, test } from 'bun:test'

import type { CommentReply, CommentThread } from '@open-pencil/scene-graph'

import {
  commentReadKey,
  isThreadUnread,
  MARKED_UNREAD,
  parseReadMarks,
  READ_MARK_FILES,
  threadReadStamp,
  withThreadMark,
  type ReadMarks
} from '@/app/comments/read-state'

function thread(patch: Partial<CommentThread> = {}): CommentThread {
  return {
    id: 't',
    pageId: '0:1',
    x: 0,
    y: 0,
    author: 'Ada',
    text: 'Spacing',
    createdAt: '2026-12-04T10:00:00.000Z',
    updatedAt: '2026-12-04T10:00:00.000Z',
    resolved: false,
    replies: [],
    ...patch
  }
}

function reply(author: string, createdAt: string, patch: Partial<CommentReply> = {}): CommentReply {
  return { id: `${author}-${createdAt}`, author, text: 'Yes', createdAt, ...patch }
}

describe('comment read state', () => {
  test('a thread someone else started is unread until it is read', () => {
    const theirs = thread()
    expect(isThreadUnread(theirs, undefined, 'Grace')).toBe(true)
    expect(isThreadUnread(theirs, threadReadStamp(theirs), 'Grace')).toBe(false)
  })

  test('nothing one writes oneself makes a thread unread', () => {
    const mine = thread({ replies: [reply('Ada', '2026-12-04T11:00:00.000Z')] })
    expect(isThreadUnread(mine, undefined, 'Ada')).toBe(false)
    expect(isThreadUnread(mine, '2026-12-04T10:00:00.000Z', 'Ada')).toBe(false)
  })

  test('a reply from someone else after it was read makes it unread again', () => {
    const read = threadReadStamp(thread())
    const replied = thread({ replies: [reply('Grace', '2026-12-04T11:00:00.000Z')] })
    expect(isThreadUnread(replied, read, 'Ada')).toBe(true)
    expect(isThreadUnread(replied, threadReadStamp(replied), 'Ada')).toBe(false)
  })

  test('an agent counts as someone else, even one working for me', () => {
    const read = threadReadStamp(thread())
    const agent = thread({
      replies: [reply('Ada', '2026-12-04T11:00:00.000Z', { agent: 'claude' })]
    })
    expect(isThreadUnread(agent, read, 'Ada')).toBe(true)
  })

  test('a deleted reply or thread leaves nothing to read', () => {
    const read = threadReadStamp(thread())
    const gone = thread({
      replies: [reply('Grace', '2026-12-04T11:00:00.000Z', { deleted: true })]
    })
    expect(isThreadUnread(gone, read, 'Ada')).toBe(false)
    expect(isThreadUnread(thread({ deleted: true }), undefined, 'Grace')).toBe(false)
  })

  test('a thread marked unread stays unread, even one only I wrote in', () => {
    expect(isThreadUnread(thread(), MARKED_UNREAD, 'Ada')).toBe(true)
  })

  test('a review someone asked of me is unread until I open it', () => {
    const review = thread({
      author: 'Grace',
      review: {
        number: 3,
        title: 'Checkout',
        pageId: '0:1',
        frameIds: [],
        requester: { id: 'person:Grace', kind: 'person', name: 'Grace' },
        reviewers: [{ id: 'person:Ada', kind: 'person', name: 'Ada' }],
        requestedAt: '2026-12-04T10:00:00.000Z'
      }
    })
    expect(isThreadUnread(review, undefined, 'Ada')).toBe(true)
    expect(isThreadUnread(review, threadReadStamp(review), 'Ada')).toBe(false)
  })

  test('a thread reads up to its last change or newest message', () => {
    const later = thread({
      updatedAt: '2026-12-04T12:00:00.000Z',
      replies: [reply('Grace', '2026-12-04T11:00:00.000Z')]
    })
    expect(threadReadStamp(later)).toBe('2026-12-04T12:00:00.000Z')
  })

  test('marks are kept per file and per thread, and taken off again', () => {
    const one = withThreadMark({}, 'file:a.fig', 't1', '2026-12-04T10:00:00.000Z', 1)
    const two = withThreadMark(one, 'file:b.fig', 't1', MARKED_UNREAD, 2)
    expect(two['file:a.fig']?.threads).toEqual({ t1: '2026-12-04T10:00:00.000Z' })
    expect(two['file:b.fig']?.threads).toEqual({ t1: MARKED_UNREAD })
    expect(withThreadMark(two, 'file:a.fig', 't1', '2026-12-04T10:00:00.000Z', 3)).toBe(two)
    expect(withThreadMark(two, 'file:b.fig', 't1', null, 4)['file:b.fig']?.threads).toEqual({})
  })

  test('the files read longest ago give way past the limit', () => {
    let marks: ReadMarks = {}
    for (let index = 0; index <= READ_MARK_FILES; index++) {
      marks = withThreadMark(marks, `file:${index}`, 't', 'x', index)
    }
    expect(Object.keys(marks)).toHaveLength(READ_MARK_FILES)
    expect(marks['file:0']).toBeUndefined()
    expect(marks[`file:${READ_MARK_FILES}`]).toBeDefined()
  })

  test('stored marks that do not parse read as none', () => {
    expect(parseReadMarks('{"file:a":{"at":1,"threads":{"t":"x"}}}')).toEqual({
      'file:a': { at: 1, threads: { t: 'x' } }
    })
    expect(parseReadMarks('not json')).toEqual({})
    expect(parseReadMarks('{"file:a":{"threads":3}}')).toEqual({})
  })

  test('a file without an identity of its own is known by its room', () => {
    expect(commentReadKey('file:/a.fig', true, 'room-1')).toBe('file:/a.fig')
    expect(commentReadKey('recovery:1', false, 'room-1')).toBe('room:room-1')
    expect(commentReadKey('recovery:1', false)).toBe('recovery:1')
  })
})
