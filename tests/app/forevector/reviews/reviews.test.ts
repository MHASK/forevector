import { afterEach, describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import {
  agentReviewerId,
  approvalIsCurrent,
  commentTimestamp,
  decideReview,
  readComments,
  reviewState
} from '@open-pencil/scene-graph/comments'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createEditorStore, type EditorStore } from '@/app/editor/session'
import { changeComments, decide, requestReview } from '@/app/forevector/reviews/actions'
import { approvalGraph, changedFrames, changedLayers } from '@/app/forevector/reviews/baseline'
import { reviewGroupOf, reviewGroups, reviewMatches } from '@/app/forevector/reviews/home'
import { meAsReviewer, myName } from '@/app/forevector/reviews/people'
import type { ReviewSummary } from '@/app/forevector/reviews/space'
import { publishReviewSummaries, reviewSummaries } from '@/app/forevector/reviews/summary'
import { watchReviews } from '@/app/forevector/reviews/watch'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import { useWorkStore } from '@/app/forevector/work/use'

const tabs: EditorStore[] = []
const stops: (() => void)[] = []

afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  for (const tab of tabs.splice(0)) tab.dispose()
})

const CODEX = { id: agentReviewerId({ name: 'Codex', owner: 'Nblessing' }), kind: 'agent' as const }

function screens(watch = true) {
  const tab = createEditorStore(new SceneGraph())
  tabs.push(tab)
  const pageId = tab.state.currentPageId
  const frame = (name: string, x: number) =>
    tab.graph.createNode('FRAME', pageId, { name, x, width: 300, height: 600 })
  const cart = frame('Cart', 0)
  const shipping = frame('Shipping', 400)
  const delivery = frame('Delivery', 800)
  const total = tab.graph.createNode('TEXT', shipping.id, { name: 'Total', x: 20, y: 20 })
  if (watch) stops.push(watchReviews(tab))
  return { tab, cart, shipping, delivery, total }
}

/** Lets queued answers run: the step's microtask and the comments check's timer. */
const settled = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 5)
  })

function ask(tab: EditorStore, frameIds: string[]) {
  return requestReview(tab, {
    frameIds,
    note: 'Ready for a look.',
    reviewers: [meAsReviewer(tab), { ...CODEX, name: 'Codex', owner: 'Nblessing' }]
  })
}

function thread(tab: EditorStore, id: string) {
  return expectDefined(readComments(tab.graph).find((entry) => entry.id === id))
}

/** Codex approves, as the MCP tool writes it. */
function codexApproves(tab: EditorStore, id: string) {
  changeComments(tab, (threads) =>
    threads.map((entry) =>
      entry.id === id
        ? decideReview(entry, {
            reviewer: CODEX.id,
            kind: 'approved',
            author: { name: 'Codex · Nblessing' },
            now: commentTimestamp()
          })
        : entry
    )
  )
}

describe('reviews in the editor', () => {
  test('asking titles the review by its frames and waits on every reviewer', () => {
    const { tab, cart, shipping, delivery } = screens(false)
    const id = ask(tab, [cart.id, shipping.id, delivery.id])
    const asked = thread(tab, id)
    expect(asked.review?.title).toBe('Cart, Shipping, Delivery')
    expect(asked.review?.requester.name).toBe(myName(tab))
    const state = expectDefined(reviewState(asked))
    expect(state.phase).toBe('open')
    expect(state.reviewers.map((reviewer) => reviewer.status)).toEqual(['waiting', 'waiting'])
  })

  test('the last approval keeps the frames as they were, and a later edit reopens it', async () => {
    const { tab, cart, shipping, delivery, total } = screens()
    const id = ask(tab, [cart.id, shipping.id, delivery.id])
    codexApproves(tab, id)
    expect(decide(tab, id, 'approved', 'Looks right.')).toBe(true)
    await settled()

    const approved = thread(tab, id)
    expect(reviewState(approved)?.phase).toBe('approved')
    expect(approved.resolved).toBe(true)
    expect(approvalIsCurrent(approved)).toBe(true)
    const approval = expectDefined(approved.review?.approval)
    expect(approval.frames.map((frame) => frame.name)).toEqual(['Cart', 'Shipping', 'Delivery'])
    expect(changedFrames(tab.graph, approval)).toEqual([])

    tab.recordEdit({ label: 'Move' }, () => {
      tab.graph.updateNode(total.id, { x: 60 })
    })
    await settled()

    const reopened = thread(tab, id)
    const state = expectDefined(reviewState(reopened))
    expect(state.phase).toBe('reopened')
    expect(state.reviewers.map((reviewer) => reviewer.status)).toEqual(['waiting', 'waiting'])
    expect(state.reopened?.layers).toBe(1)
    expect(state.reopened?.by).toBe(myName(tab))
    expect(reopened.resolved).toBe(false)
    expect(changedFrames(tab.graph, approval)).toEqual([shipping.id])
    expect(changedLayers(tab.graph, approval)).toEqual([
      { id: total.id, name: 'Total', frameId: shipping.id, change: 'changed' }
    ])
    const before = expectDefined(approvalGraph(tab.graph, approval))
    expect(before.getNode(total.id)?.x).toBe(20)
    expect(before.getNode(cart.id)?.name).toBe('Cart')
  })

  test('an approval written elsewhere still gets its frames kept', async () => {
    const { tab, cart } = screens()
    const id = requestReview(tab, {
      frameIds: [cart.id],
      note: '',
      reviewers: [{ ...CODEX, name: 'Codex', owner: 'Nblessing' }]
    })
    codexApproves(tab, id)
    await settled()
    const approved = thread(tab, id)
    expect(reviewState(approved)?.phase).toBe('approved')
    expect(approvalIsCurrent(approved)).toBe(true)
  })

  test('an edit outside the frames leaves the approval alone', async () => {
    const { tab, cart, delivery } = screens()
    const id = ask(tab, [cart.id])
    codexApproves(tab, id)
    decide(tab, id, 'approved')
    await settled()
    tab.recordEdit({ label: 'Rename' }, () => {
      tab.graph.updateNode(delivery.id, { name: 'Delivery options' })
    })
    await settled()
    expect(reviewState(thread(tab, id))?.phase).toBe('approved')
  })

  test('someone who may only view cannot decide', () => {
    const { tab, cart } = screens(false)
    const id = ask(tab, [cart.id])
    tab.state.hostRestrictions = { ...tab.state.hostRestrictions, readOnly: true, comments: false }
    expect(decide(tab, id, 'approved')).toBe(false)
    expect(reviewState(thread(tab, id))?.reviewers[0]?.status).toBe('waiting')
  })

  test('someone who is not a reviewer cannot decide', () => {
    const { tab, cart } = screens(false)
    const id = requestReview(tab, {
      frameIds: [cart.id],
      note: '',
      reviewers: [{ ...CODEX, name: 'Codex', owner: 'Nblessing' }]
    })
    expect(decide(tab, id, 'approved')).toBe(false)
  })

  test('the reviews are summed up in the work store for Home', async () => {
    const { tab, cart, shipping } = screens(false)
    const id = ask(tab, [cart.id, shipping.id])
    const summaries = reviewSummaries(readComments(tab.graph), { key: 'file-1', name: 'Checkout' })
    expect(summaries).toHaveLength(1)
    expect(summaries[0]).toMatchObject({
      fileKey: 'file-1',
      fileName: 'Checkout',
      threadId: id,
      number: 1,
      title: 'Cart, Shipping',
      frames: 2,
      phase: 'open'
    })

    publishReviewSummaries(tab, readComments(tab.graph))
    await settled()
    const listed = [...(useWorkStore().snapshot.value.reviews?.values() ?? [])]
    const mine = listed.find((summary) => summary.threadId === id)
    expect(mine?.fileKey).toBe(taskFileKey(tab))
    expect(mine?.reviewers.map((reviewer) => reviewer.status)).toEqual(['waiting', 'waiting'])

    changeComments(tab, () => [])
    publishReviewSummaries(tab, [])
    await settled()
    const gone = [...(useWorkStore().snapshot.value.reviews?.values() ?? [])].find(
      (summary) => summary.threadId === id
    )
    expect(gone?.deleted).toBe(true)
  })
})

function summary(fields: Partial<ReviewSummary>): ReviewSummary {
  return {
    fileKey: 'file',
    threadId: 'thread',
    number: 1,
    title: 'Payment',
    pageId: 'page',
    frames: 1,
    requester: { id: 'person:Mo', kind: 'person', name: 'Mo' },
    reviewers: [{ id: 'person:Nblessing', kind: 'person', name: 'Nblessing', status: 'waiting' }],
    phase: 'open',
    updatedAt: 1,
    ...fields
  }
}

describe('Home › Reviews', () => {
  const byAgent = summary({
    threadId: 'agent',
    requester: { id: 'agent:Claude Code:Mo', kind: 'agent', name: 'Claude Code', owner: 'Mo' },
    updatedAt: 3
  })
  const mine = summary({ threadId: 'mine', updatedAt: 2 })
  const reopened = summary({ threadId: 'reopened', phase: 'reopened', updatedAt: 5 })
  const approved = summary({ threadId: 'approved', phase: 'approved' })
  const deleted = summary({ threadId: 'deleted', deleted: true })

  test('the person who asked sees what they and their agents asked, and what reopened', () => {
    const groups = reviewGroups([mine, byAgent, reopened, approved, deleted], 'Mo')
    expect(groups.map((group) => [group.id, group.reviews.map((entry) => entry.threadId)])).toEqual(
      [
        ['asked', ['agent', 'mine']],
        ['reopened', ['reopened']]
      ]
    )
  })

  test('a reviewer sees what waits for them until they decide', () => {
    expect(reviewGroupOf(mine, 'Nblessing')).toBe('waiting')
    expect(reviewGroupOf(reopened, 'Nblessing')).toBe('reopened')
    const decided = summary({
      reviewers: [{ id: 'person:Nblessing', kind: 'person', name: 'Nblessing', status: 'approved' }]
    })
    expect(reviewGroupOf(decided, 'Nblessing')).toBeNull()
    expect(reviewGroupOf(mine, 'Someone else')).toBeNull()
  })

  test('an agent waiting is not waiting for its person', () => {
    const forCodex = summary({
      reviewers: [
        {
          id: 'agent:Codex:Nblessing',
          kind: 'agent',
          name: 'Codex',
          owner: 'Nblessing',
          status: 'waiting'
        }
      ]
    })
    expect(reviewGroupOf(forCodex, 'Nblessing')).toBeNull()
  })

  test('search reads the title, the file and who asked', () => {
    expect(reviewMatches(byAgent, 'claude pay')).toBe(true)
    expect(reviewMatches(mine, 'checkout', 'Checkout')).toBe(true)
    expect(reviewMatches(mine, 'cart')).toBe(false)
  })
})
