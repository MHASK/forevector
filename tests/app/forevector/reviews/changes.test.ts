import { afterEach, describe, expect, test } from 'bun:test'

import type { CommentReview, CommentThread } from '@open-pencil/scene-graph'
import { SceneGraph } from '@open-pencil/scene-graph'
import {
  agentReviewerId,
  commentTimestamp,
  decideReview,
  readComments
} from '@open-pencil/scene-graph/comments'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createEditorStore, type EditorStore } from '@/app/editor/session'
import { changeComments, decide, requestReview } from '@/app/forevector/reviews/actions'
import {
  changeTotals,
  restoreFrame,
  reviewChangeGroups,
  type ChangeGroup
} from '@/app/forevector/reviews/changes'
import { meAsReviewer } from '@/app/forevector/reviews/people'
import { watchReviews } from '@/app/forevector/reviews/watch'

const tabs: EditorStore[] = []
const stops: (() => void)[] = []

afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  for (const tab of tabs.splice(0)) tab.dispose()
})

const CODEX = { id: agentReviewerId({ name: 'Codex', owner: 'Nblessing' }), kind: 'agent' as const }

const settled = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 5)
  })

function screens() {
  const tab = createEditorStore(new SceneGraph())
  tabs.push(tab)
  const pageId = tab.state.currentPageId
  const frame = (name: string, x: number) =>
    tab.graph.createNode('FRAME', pageId, { name, x, width: 300, height: 600 })
  const shipping = frame('Shipping', 0)
  const delivery = frame('Delivery', 400)
  const total = tab.graph.createNode('TEXT', shipping.id, { name: 'Total', x: 20, y: 20 })
  stops.push(watchReviews(tab))
  const id = requestReview(tab, {
    frameIds: [shipping.id, delivery.id],
    note: 'Ready for a look.',
    reviewers: [meAsReviewer(tab), { ...CODEX, name: 'Codex', owner: 'Nblessing' }]
  })
  return { tab, shipping, delivery, total, id: expectDefined(id) }
}

function review(tab: EditorStore, id: string) {
  const found = expectDefined(readComments(tab.graph).find((entry) => entry.id === id))
  expect(found.review).toBeDefined()
  return found as CommentThread & { review: CommentReview }
}

function approveAll(tab: EditorStore, id: string) {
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
  decide(tab, id, 'approved')
}

const summary = (groups: readonly ChangeGroup[]) =>
  groups.map((group) => ({
    id: group.id,
    frames: group.frames
      .map((frame) => ({
        name: frame.name,
        added: frame.added,
        changed: frame.changed,
        removed: frame.removed,
        layers: frame.layers.map((layer) => `${layer.change} ${layer.name}`)
      }))
      .toSorted((a, b) => a.name.localeCompare(b.name))
  }))

describe('the Changes tab', () => {
  test('counts what changed in each frame since the review opened', async () => {
    const { tab, delivery, total, id } = screens()
    await settled()
    expect(reviewChangeGroups(tab, review(tab, id))).toEqual([])

    tab.recordEdit({ label: 'Edit' }, () => {
      tab.graph.createNode('RECTANGLE', delivery.id, { name: 'Pick up', width: 20, height: 20 })
      tab.graph.updateNode(total.id, { x: 60 })
    })
    const groups = reviewChangeGroups(tab, review(tab, id))
    expect(summary(groups)).toEqual([
      {
        id: 'since',
        frames: [
          { name: 'Delivery', added: 1, changed: 0, removed: 0, layers: ['added Pick up'] },
          { name: 'Shipping', added: 0, changed: 1, removed: 0, layers: ['changed Total'] }
        ]
      }
    ])
    expect(changeTotals(groups)).toEqual({ added: 1, changed: 1, removed: 0 })
  })

  test('a review changed after approval splits what came after from what was approved', async () => {
    const { tab, shipping, delivery, total, id } = screens()
    await settled()
    tab.recordEdit({ label: 'Add' }, () => {
      tab.graph.createNode('RECTANGLE', delivery.id, { name: 'Pick up', width: 20, height: 20 })
    })
    approveAll(tab, id)
    await settled()
    expect(summary(reviewChangeGroups(tab, review(tab, id))).map((group) => group.id)).toEqual([
      'approved'
    ])

    tab.recordEdit({ label: 'Move' }, () => {
      tab.graph.updateNode(total.id, { x: 60 })
    })
    await settled()
    const groups = reviewChangeGroups(tab, review(tab, id))
    expect(summary(groups)).toEqual([
      {
        id: 'after-approval',
        frames: [{ name: 'Shipping', added: 0, changed: 1, removed: 0, layers: ['changed Total'] }]
      },
      {
        id: 'approved',
        frames: [{ name: 'Delivery', added: 1, changed: 0, removed: 0, layers: ['added Pick up'] }]
      }
    ])

    const after = expectDefined(groups[0])
    const frame = expectDefined(after.frames.find((entry) => entry.frameId === shipping.id))
    expect(restoreFrame(tab, expectDefined(after.from), frame)).toBe(true)
    expect(tab.graph.getNode(total.id)?.x).toBe(20)
  })
})
