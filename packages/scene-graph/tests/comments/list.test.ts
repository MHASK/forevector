import { describe, expect, test } from 'bun:test'

import type { CommentThread } from '@open-pencil/scene-graph'
import {
  commentListAuthors,
  commentListText,
  commentThreadNumbers,
  listCommentThreads,
  type CommentListOptions
} from '@open-pencil/scene-graph/comments'

function thread(id: string, patch: Partial<CommentThread> = {}): CommentThread {
  return {
    id,
    pageId: '0:1',
    x: 0,
    y: 0,
    author: 'Ada',
    text: id,
    createdAt: '2026-10-08T10:00:00.000Z',
    updatedAt: '2026-10-08T10:00:00.000Z',
    resolved: false,
    replies: [],
    ...patch
  }
}

const base: CommentListOptions = {
  query: '',
  showResolved: false,
  author: null,
  pageId: null,
  sort: 'newest'
}

const ids = (threads: CommentThread[]) => threads.map((entry) => entry.id)

describe('comments list', () => {
  test('hides resolved threads until asked and never lists deleted ones', () => {
    const threads = [thread('a'), thread('b', { resolved: true }), thread('c', { deleted: true })]
    expect(ids(listCommentThreads(threads, base))).toEqual(['a'])
    expect(ids(listCommentThreads(threads, { ...base, showResolved: true }))).toEqual(['a', 'b'])
  })

  test('searches text, authors and replies', () => {
    const threads = [
      thread('a', { text: 'Bigger button' }),
      thread('b', {
        replies: [{ id: 'r', author: 'Claude', text: 'Moved the logo', createdAt: '' }]
      })
    ]
    expect(ids(listCommentThreads(threads, { ...base, query: 'button' }))).toEqual(['a'])
    expect(ids(listCommentThreads(threads, { ...base, query: 'LOGO' }))).toEqual(['b'])
  })

  test('filters to a page and to the threads a person started or replied to', () => {
    const threads = [
      thread('mine'),
      thread('replied', {
        author: 'Claude',
        replies: [{ id: 'r', author: 'Ada', text: 'Done', createdAt: '' }]
      }),
      thread('theirs', { pageId: '0:2', author: 'Claude' })
    ]
    expect(ids(listCommentThreads(threads, { ...base, pageId: '0:1' }))).toEqual([
      'mine',
      'replied'
    ])
    expect(ids(listCommentThreads(threads, { ...base, author: 'Ada' }))).toEqual([
      'mine',
      'replied'
    ])
    expect(ids(listCommentThreads(threads, { ...base, author: 'Claude', pageId: '0:2' }))).toEqual([
      'theirs'
    ])
  })

  test('a deleted reply no longer counts its author in', () => {
    const threads = [
      thread('a', {
        author: 'Claude',
        replies: [{ id: 'r', author: 'Ada', text: 'Gone', createdAt: '', deleted: true }]
      })
    ]
    expect(ids(listCommentThreads(threads, { ...base, author: 'Ada' }))).toEqual([])
  })

  test('finds a review by its title', () => {
    const threads = [
      thread('review', {
        text: 'Please look',
        review: {
          number: 1,
          title: 'Checkout flow',
          pageId: '0:1',
          frameIds: [],
          requester: { id: 'person:Ada', kind: 'person', name: 'Ada' },
          reviewers: [],
          requestedAt: ''
        }
      }),
      thread('plain')
    ]
    expect(ids(listCommentThreads(threads, { ...base, query: 'checkout' }))).toEqual(['review'])
  })

  test('sorts by when each thread was started', () => {
    const threads = [
      thread('old', {
        createdAt: '2026-10-07T10:00:00.000Z',
        updatedAt: '2026-10-09T10:00:00.000Z'
      }),
      thread('new', { createdAt: '2026-10-08T12:00:00.000Z' })
    ]
    expect(ids(listCommentThreads(threads, base))).toEqual(['new', 'old'])
    expect(ids(listCommentThreads(threads, { ...base, sort: 'oldest' }))).toEqual(['old', 'new'])
  })

  test('by page follows the page order, then oldest first, with lost pages last', () => {
    const threads = [
      thread('second-new', { pageId: '0:2', createdAt: '2026-10-08T12:00:00.000Z' }),
      thread('first-new', { pageId: '0:1', createdAt: '2026-10-08T11:00:00.000Z' }),
      thread('gone', { pageId: '0:9', createdAt: '2026-10-08T09:00:00.000Z' }),
      thread('second-old', { pageId: '0:2', createdAt: '2026-10-08T08:00:00.000Z' }),
      thread('first-old', { pageId: '0:1', createdAt: '2026-10-08T07:00:00.000Z' })
    ]
    expect(
      ids(listCommentThreads(threads, { ...base, sort: 'page', pageOrder: ['0:2', '0:1'] }))
    ).toEqual(['second-old', 'second-new', 'first-old', 'first-new', 'gone'])
  })

  test('names everyone who wrote, once each, by name', () => {
    const threads = [
      thread('a', {
        author: 'Grace',
        replies: [
          { id: 'r1', author: 'Ada', text: 'Yes', createdAt: '' },
          { id: 'r2', author: 'Linus', text: 'Gone', createdAt: '', deleted: true }
        ]
      }),
      thread('b', { author: 'Ada' }),
      thread('c', { author: 'Ken', deleted: true }),
      thread('d', { author: '' })
    ]
    expect(commentListAuthors(threads)).toEqual(['Ada', 'Grace'])
  })

  test('a row keeps the line breaks of a comment and drops its Markdown', () => {
    expect(
      commentListText('**Spacing** feels tight here\naround the [header](https://x.y) block.')
    ).toBe('Spacing feels tight here\naround the header block.')
    expect(commentListText('- one\n- two\n\n\n3. three  ')).toBe('one\ntwo\nthree')
    expect(commentListText('  a  \n   b')).toBe('a\nb')
  })

  test('numbers threads in the order they were started, deleted ones included', () => {
    const threads = [
      thread('second', { createdAt: '2026-10-08T11:00:00.000Z' }),
      thread('first', { createdAt: '2026-10-08T10:00:00.000Z', deleted: true }),
      thread('third', { createdAt: '2026-10-08T12:00:00.000Z' })
    ]
    expect([...commentThreadNumbers(threads)]).toEqual([
      ['first', 1],
      ['second', 2],
      ['third', 3]
    ])
  })
})
