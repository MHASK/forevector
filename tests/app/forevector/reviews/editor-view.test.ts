import { describe, expect, test } from 'bun:test'

import { SceneGraph, type CommentReviewer, type CommentThread } from '@open-pencil/scene-graph'
import {
  agentReviewerId,
  createCommentReply,
  createReviewThread,
  decideReview,
  personReviewerId,
  reopenReview,
  reviewState
} from '@open-pencil/scene-graph/comments'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { expectDefined } from '@open-pencil/test-support/assert'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

import {
  agentAuthorParts,
  candidateMatches,
  colorOfName,
  knownColors,
  reviewerToAdd,
  reviewFrameIds,
  reviewListStatus,
  reviewTimeline,
  withReviewRequest,
  writtenReplyCount
} from '@/app/forevector/reviews/view'

const MO: CommentReviewer = { id: personReviewerId({ name: 'Mo' }), kind: 'person', name: 'Mo' }
const NB: CommentReviewer = {
  id: personReviewerId({ name: 'Nblessing' }),
  kind: 'person',
  name: 'Nblessing'
}
const CODEX: CommentReviewer = {
  id: agentReviewerId({ name: 'Codex', owner: 'Nblessing' }),
  kind: 'agent',
  name: 'Codex',
  owner: 'Nblessing',
  logo: 'codex'
}
const person = (name: string): CommentReviewer => ({
  id: personReviewerId({ name }),
  kind: 'person',
  name
})
const RED: Color = { r: 1, g: 0, b: 0, a: 1 }
const BLUE: Color = { r: 0, g: 0, b: 1, a: 1 }

function screens() {
  const graph = new SceneGraph()
  const pageId = expectDefined(graph.getPages()[0]).id
  const frame = (name: string, x: number) =>
    graph.createNode('FRAME', pageId, { name, x, width: 300, height: 600 })
  const cart = frame('Cart', 0)
  const shipping = frame('Shipping', 400)
  const section = graph.createNode('SECTION', pageId, { name: 'Flow', x: 0, y: 900 })
  const payment = graph.createNode('FRAME', section.id, { name: 'Payment', width: 300 })
  const nested = graph.createNode('SECTION', section.id, { name: 'More' })
  const review = graph.createNode('FRAME', nested.id, { name: 'Review', width: 300 })
  const total = graph.createNode('TEXT', shipping.id, { name: 'Total' })
  const inPayment = graph.createNode('RECTANGLE', payment.id, { name: 'Pay' })
  const shape = graph.createNode('RECTANGLE', pageId, { name: 'Loose' })
  return { graph, pageId, cart, shipping, section, payment, review, total, inPayment, shape }
}

function asked(at = '2026-12-04T10:00:00.000Z'): CommentThread {
  const { graph, pageId, cart, shipping } = screens()
  return createReviewThread(graph, [], {
    pageId,
    frameIds: [cart.id, shipping.id],
    note: 'Ready for a look.',
    author: { name: 'Mo', color: RED },
    requester: MO,
    reviewers: [NB, CODEX],
    now: at
  })
}

describe('Request review in the editor', () => {
  test('a selection asks about the top-level frames it is in, each once, in the order chosen', () => {
    const { graph, cart, shipping, total, inPayment, payment } = screens()
    expect(reviewFrameIds(graph, [shipping.id, cart.id])).toEqual([shipping.id, cart.id])
    expect(reviewFrameIds(graph, [total.id, shipping.id, cart.id])).toEqual([shipping.id, cart.id])
    expect(reviewFrameIds(graph, [inPayment.id])).toEqual([payment.id])
  })

  test('a section stands for the frames in it; a loose shape asks about nothing', () => {
    const { graph, section, payment, review, shape } = screens()
    expect(reviewFrameIds(graph, [section.id])).toEqual([payment.id, review.id])
    expect(reviewFrameIds(graph, [shape.id])).toEqual([])
    expect(reviewFrameIds(graph, ['missing'])).toEqual([])
  })

  test('the menu item is a group of its own after Select layer, or first without it', () => {
    const item: MenuEntry = { label: 'Request review…', testId: 'context-request-review' }
    const copy: MenuEntry = { label: 'Copy', testId: 'context-copy' }
    const select: MenuEntry = { label: 'Select layer', testId: 'context-select-layer', sub: [] }
    const ids = (entries: MenuEntry[]) =>
      entries.map((entry) => (entry.separator ? '—' : (entry.testId ?? entry.label)))
    expect(ids(withReviewRequest([select, { separator: true }, copy], item))).toEqual([
      'context-select-layer',
      '—',
      'context-request-review',
      '—',
      'context-copy'
    ])
    expect(ids(withReviewRequest([copy], item))).toEqual([
      'context-request-review',
      '—',
      'context-copy'
    ])
  })
})

describe('a review thread as it reads', () => {
  test('the note, replies and steps in order; a step says nothing of its own', () => {
    const thread = asked()
    const replied = {
      ...thread,
      replies: [
        createCommentReply(
          { name: 'Nblessing' },
          'Postcode next to the city.',
          '2026-12-04T11:00:00.000Z'
        ),
        createCommentReply({ name: 'Nblessing' }, '', '2026-12-04T11:00:01.000Z')
      ]
    }
    const decided = decideReview(replied, {
      reviewer: NB.id,
      kind: 'approved',
      author: { name: 'Nblessing' },
      now: '2026-12-04T11:00:00.500Z'
    })
    const timeline = reviewTimeline(decided)
    expect(timeline.map((entry) => entry.kind)).toEqual(['message', 'message', 'event'])
    expect(timeline[0]).toMatchObject({ text: 'Ready for a look.', reply: false, color: RED })
    expect(timeline[2]).toMatchObject({ event: { kind: 'approved', reviewer: NB.id } })
    expect(writtenReplyCount(decided)).toBe(2)
  })

  test('replies written at the same moment keep the order they were stored in', () => {
    const at = '2026-12-04T11:00:00.000Z'
    const thread = {
      ...asked(),
      replies: [
        createCommentReply({ name: 'Mo' }, 'first', at),
        createCommentReply({ name: 'Mo' }, 'second', at)
      ]
    }
    expect(
      reviewTimeline(thread).map((entry) => (entry.kind === 'message' ? entry.text : ''))
    ).toEqual(['Ready for a look.', 'first', 'second'])
  })
})

describe('where a review stands in the comments list', () => {
  const decide = (
    thread: CommentThread,
    reviewer: string,
    kind: 'approved' | 'changes',
    at: string
  ) => decideReview(thread, { reviewer, kind, author: { name: 'x' }, now: at })

  test('how many approved, waiting for you, or that changes were asked', () => {
    const thread = asked()
    const one = decide(thread, NB.id, 'approved', '2026-12-04T11:00:00.000Z')
    const state = expectDefined(reviewState(one))
    expect(reviewListStatus(state, NB.id)).toEqual({ kind: 'approved', approved: 1, total: 2 })
    expect(reviewListStatus(expectDefined(reviewState(thread)), NB.id)).toEqual({
      kind: 'waitingForYou'
    })
    expect(reviewListStatus(expectDefined(reviewState(thread)), null)).toEqual({
      kind: 'approved',
      approved: 0,
      total: 2
    })
    const changes = decide(thread, CODEX.id, 'changes', '2026-12-04T11:00:00.000Z')
    expect(reviewListStatus(expectDefined(reviewState(changes)), MO.id)).toEqual({
      kind: 'changes'
    })
  })

  test('a review a change reopened says so, even to a reviewer it waits on', () => {
    let thread = asked()
    thread = decide(thread, NB.id, 'approved', '2026-12-04T11:00:00.000Z')
    thread = decide(thread, CODEX.id, 'approved', '2026-12-04T11:01:00.000Z')
    thread = reopenReview(thread, {
      layers: 2,
      by: 'Claude Code · Mo',
      author: { name: 'Mo' },
      now: '2026-12-04T12:00:00.000Z'
    })
    expect(reviewListStatus(expectDefined(reviewState(thread)), NB.id)).toEqual({
      kind: 'reopened'
    })
  })
})

describe('faces and whom to add', () => {
  test('a name keeps the colour its thread recorded, else one it always picks', () => {
    const thread = asked()
    const known = knownColors(thread, [{ name: 'Nblessing', color: BLUE }])
    expect(colorOfName('Mo', known, [BLUE])).toEqual(RED)
    expect(colorOfName('Nblessing', known, [RED])).toEqual(BLUE)
    const palette = [RED, BLUE]
    expect(colorOfName('Ada', known, palette)).toEqual(colorOfName('Ada', known, palette))
    expect(colorOfName('Ada', new Map(), [])).toBeUndefined()
  })

  test('the field offers whoever is not chosen yet, by any part of their name', () => {
    const candidates = [NB, CODEX, person('Ada')]
    expect(candidateMatches(candidates, [NB], '')).toEqual([CODEX, candidates[2]])
    expect(candidateMatches(candidates, [], 'nbless')).toEqual([NB, CODEX])
    expect(candidateMatches(candidates, [], 'codex · n')).toEqual([CODEX])
  })

  test('Add takes the named candidate, else the first match, else a person by that name', () => {
    const candidates = [NB, CODEX]
    expect(reviewerToAdd(candidates, [], 'Codex · Nblessing', person)).toEqual(CODEX)
    expect(reviewerToAdd(candidates, [], 'nbl', person)).toEqual(NB)
    expect(reviewerToAdd(candidates, [], 'Ada', person)).toEqual(person('Ada'))
    expect(reviewerToAdd(candidates, [person('Ada')], 'Ada', person)).toBeNull()
    expect(reviewerToAdd(candidates, [], '  ', person)).toBeNull()
  })

  test("an agent's message names the agent, then the person it works for", () => {
    expect(agentAuthorParts('Claude Code · Mo')).toEqual({ name: 'Claude Code', owner: 'Mo' })
    expect(agentAuthorParts('A · B · Mo')).toEqual({ name: 'A · B', owner: 'Mo' })
    expect(agentAuthorParts('Codex')).toEqual({ name: 'Codex', owner: null })
  })
})
