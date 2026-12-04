import { describe, expect, test } from 'bun:test'

import { SceneGraph, type CommentReviewer } from '@open-pencil/scene-graph'
import {
  approvalIsCurrent,
  approveReview,
  createReviewThread,
  decideReview,
  mergeCommentThreads,
  readComments,
  reopenReview,
  reviewState,
  writeComments
} from '@open-pencil/scene-graph/comments'

const MO: CommentReviewer = { id: 'person:mo', kind: 'person', name: 'Mo', userId: 'mo' }
const NB: CommentReviewer = { id: 'person:nb', kind: 'person', name: 'Nblessing', userId: 'nb' }
const CODEX: CommentReviewer = {
  id: 'agent:Codex:Nblessing',
  kind: 'agent',
  name: 'Codex',
  owner: 'Nblessing',
  logo: 'codex'
}

function frames() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  if (!page) throw new Error('no page')
  const make = (name: string, x: number) =>
    graph.createNode('FRAME', page.id, { name, x, y: 0, width: 390, height: 844 })
  return { graph, page, cart: make('Cart', 0), shipping: make('Shipping', 430) }
}

function requested() {
  const { graph, page, cart, shipping } = frames()
  const thread = createReviewThread(graph, [], {
    pageId: page.id,
    frameIds: [cart.id, shipping.id],
    note: 'Ready for a look.',
    author: { name: 'Mo' },
    requester: MO,
    reviewers: [NB, CODEX, NB],
    now: '2026-12-04T10:00:00.000Z'
  })
  return { graph, thread, cart, shipping }
}

describe('reviews', () => {
  test('a review is pinned to the frame furthest right and titled by its frames', () => {
    const { thread, shipping } = requested()
    expect(thread.nodeId).toBe(shipping.id)
    expect(thread.offsetX).toBe(390)
    expect(thread.offsetY).toBe(0)
    expect(thread.text).toBe('Ready for a look.')
    expect(thread.review?.title).toBe('Cart, Shipping')
    expect(thread.review?.number).toBe(1)
    expect(thread.review?.reviewers.map((reviewer) => reviewer.id)).toEqual([NB.id, CODEX.id])
    expect(reviewState(thread)).toMatchObject({ phase: 'open', approved: 0, total: 2, round: 0 })
  })

  test('approved once every reviewer approved; asking for changes counts until they approve', () => {
    const { thread } = requested()
    const nb = decideReview(thread, {
      reviewer: NB.id,
      kind: 'changes',
      author: { name: 'Nblessing' },
      now: '2026-12-04T10:01:00.000Z'
    })
    expect(reviewState(nb)?.reviewers[0]?.status).toBe('changes')
    const both = [NB.id, CODEX.id].reduce(
      (current, reviewer, index) =>
        decideReview(current, {
          reviewer,
          kind: 'approved',
          author: { name: reviewer },
          now: `2026-12-04T10:0${index + 2}:00.000Z`
        }),
      nb
    )
    expect(reviewState(both)).toMatchObject({ phase: 'approved', approved: 2, reopened: null })
  })

  test('decisions made at once on two devices both stay when the copies merge', () => {
    const { thread } = requested()
    const here = decideReview(thread, {
      reviewer: NB.id,
      kind: 'approved',
      author: { name: 'Nblessing' },
      now: '2026-12-04T10:01:00.000Z'
    })
    const there = decideReview(thread, {
      reviewer: CODEX.id,
      kind: 'approved',
      author: { name: 'Codex', agent: 'Codex' },
      now: '2026-12-04T10:01:01.000Z'
    })
    const [merged] = mergeCommentThreads([here], [there])
    expect(merged && reviewState(merged)?.phase).toBe('approved')
  })

  test('a change after approval reopens it once, and everyone waits again', () => {
    const { thread } = requested()
    const approved = approveReview(
      [NB.id, CODEX.id].reduce(
        (current, reviewer) =>
          decideReview(current, {
            reviewer,
            kind: 'approved',
            author: { name: reviewer },
            now: '2026-12-04T10:02:00.000Z'
          }),
        thread
      ),
      { round: 0, at: '2026-12-04T10:02:00.000Z', frames: [] },
      '2026-12-04T10:02:00.000Z'
    )
    expect(approved.resolved).toBe(true)
    expect(approvalIsCurrent(approved)).toBe(true)
    const change = {
      layers: 2,
      by: 'Claude Code · Mo',
      author: { name: 'Mo' },
      now: '2026-12-04T10:05:00.000Z'
    }
    const here = reopenReview(approved, change)
    const there = reopenReview(approved, { ...change, now: '2026-12-04T10:05:01.000Z' })
    const [merged] = mergeCommentThreads([here], [there])
    if (!merged) throw new Error('no thread')
    expect(merged.replies.filter((reply) => reply.review?.kind === 'reopened')).toHaveLength(1)
    expect(merged.resolved).toBe(false)
    expect(reopenReview(merged, change)).toBe(merged)
    const state = reviewState(merged)
    expect(state).toMatchObject({ phase: 'reopened', round: 1, approved: 0 })
    expect(state?.reopened).toMatchObject({ layers: 2, by: 'Claude Code · Mo' })
    expect(approvalIsCurrent(merged)).toBe(false)
  })

  test('the review part and its steps survive the document round trip', () => {
    const { graph, thread } = requested()
    const decided = decideReview(thread, {
      reviewer: NB.id,
      kind: 'approved',
      author: { name: 'Nblessing' },
      now: '2026-12-04T10:01:00.000Z'
    })
    writeComments(graph, [decided])
    const [read] = readComments(graph)
    expect(read?.review).toEqual(decided.review)
    expect(read?.replies[0]?.review).toEqual({ kind: 'approved', reviewer: NB.id })
    expect(read && reviewState(read)?.approved).toBe(1)
  })
})
