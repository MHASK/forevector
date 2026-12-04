import { describe, expect, test } from 'bun:test'

import { SceneGraph, type CommentReviewer, type CommentThread } from '@open-pencil/scene-graph'
import {
  approveReview,
  createReviewThread,
  decideReview,
  personReviewerId
} from '@open-pencil/scene-graph/comments'
import { expectDefined } from '@open-pencil/test-support/assert'

import { changedLayerCount, changeTotals, framesOfPieces } from '@/app/forevector/reviews/changes'
import {
  ACTION_HOMES,
  branchActions,
  checkRows,
  footerActions,
  headerRound,
  panelHeader,
  type HeaderBranch,
  type HeaderFacts,
  type HeaderReview
} from '@/app/forevector/reviews/header'
import { pageReviews } from '@/app/forevector/reviews/view'
import { versionsEngine } from '@/app/forevector/versions/ports'

import { branchWork } from '../versions/review/fixtures'

const FILE: HeaderFacts = {
  known: true,
  working: null,
  branch: null,
  shared: true,
  canReview: true,
  canEdit: true,
  reviews: [],
  listed: 0,
  picked: null,
  sinceApproval: 0
}

function review(fields: Partial<HeaderReview> = {}): HeaderReview {
  return {
    threadId: 'review-12',
    number: 12,
    phase: 'open',
    asked: false,
    mine: null,
    waiting: ['Nblessing'],
    approvals: 0,
    changesBy: null,
    newChanges: 0,
    reopened: null,
    changed: 5,
    updatedAt: '2026-12-04T10:00:00.000Z',
    ...fields
  }
}

const REOPENED = review({
  phase: 'reopened',
  reopened: { layers: 2, by: 'Claude Code · Mo' },
  waiting: ['Nblessing', 'Codex · Nblessing'],
  changed: 7
})
const BRANCH: HeaderBranch = { edited: true, edits: 6, round: null, clashes: 0, canMerge: true }
const WAITING = { standing: 'waiting', changesBy: null } as const

const facts = (fields: Partial<HeaderFacts>): HeaderFacts => ({
  ...FILE,
  listed: fields.reviews?.length ?? 0,
  ...fields
})
const shown = (fields: Partial<HeaderFacts>) => {
  const header = panelHeader(facts(fields))
  return {
    state: header.state,
    action: header.action?.id ?? null,
    kind: header.action?.kind ?? null,
    pill: header.review?.number ?? null
  }
}

describe('the right panel header, state by state', () => {
  test('1 checking: muted, no action, the Design tab alone', () => {
    const header = panelHeader(facts({ known: false, reviews: [review()], listed: 1 }))
    expect(header).toMatchObject({ state: 'checking', muted: true, action: null, review: null })
    expect(header.tabs).toEqual({ changes: null, reviews: null, checks: false })
  })

  test('2 working: the agent by name, no action', () => {
    const header = panelHeader(
      facts({ working: 'Claude Code · Mo', branch: { ...BRANCH, edits: 3 }, reviews: [] })
    )
    expect(header).toMatchObject({ state: 'working', title: { agent: 'Claude Code · Mo' } })
    expect(header.action).toBeNull()
    expect(header.tabs.changes).toBe(3)
  })

  test('3 clashes: how many layers, Resolve, and the pill of the open review', () => {
    const header = panelHeader(
      facts({
        branch: { ...BRANCH, clashes: 2, round: WAITING },
        reviews: [review()],
        listed: 1
      })
    )
    expect(header).toMatchObject({
      state: 'clashes',
      title: { layers: 2 },
      action: { id: 'resolve', kind: 'primary' },
      review: { number: 12 }
    })
    expect(header.tabs).toEqual({ changes: 5, reviews: 1, checks: true })
  })

  test('5 reopened, for the person who asked: Ask again', () => {
    const header = panelHeader(facts({ reviews: [{ ...REOPENED, asked: true }] }))
    expect(header).toMatchObject({
      state: 'reopened',
      title: { layers: 2, by: 'Claude Code · Mo' },
      action: { id: 'ask-again', kind: 'primary' },
      review: { number: 12 }
    })
    expect(header.tabs).toEqual({ changes: 7, reviews: 1, checks: true })
  })

  test('6 reopened, for a reviewer: Approve, even one who approved before', () => {
    expect(shown({ reviews: [{ ...REOPENED, mine: 'waiting' }] })).toEqual({
      state: 'reopened',
      action: 'approve',
      kind: 'primary',
      pill: 12
    })
    expect(shown({ reviews: [{ ...REOPENED, mine: 'approved' }] }).action).toBe('approve')
    expect(shown({ reviews: [REOPENED] }).action).toBeNull()
  })

  test('new changes since it was asked, before anyone approved', () => {
    const changed = review({ newChanges: 3 })
    expect(shown({ reviews: [{ ...changed, asked: true }] })).toMatchObject({
      state: 'new-changes',
      action: 'ask-again'
    })
    expect(shown({ reviews: [{ ...changed, mine: 'waiting' }] }).action).toBe('approve')
    expect(shown({ reviews: [{ ...changed, approvals: 1 }] }).state).toBe('in-review')
  })

  test('7 changes asked: no button for anyone', () => {
    for (const fields of [{ asked: true }, { mine: 'changes' as const }, {}]) {
      const header = panelHeader(
        facts({ reviews: [review({ ...fields, changesBy: 'Nblessing' })] })
      )
      expect(header).toMatchObject({ state: 'changes-asked', title: { by: 'Nblessing' } })
      expect(header.action).toBeNull()
    }
  })

  test('8 in review, for a reviewer who owes a verdict: Approve', () => {
    expect(shown({ reviews: [review({ mine: 'waiting' })] })).toEqual({
      state: 'in-review',
      action: 'approve',
      kind: 'primary',
      pill: 12
    })
  })

  test('9 in review, for the person who asked: who it waits for, no action', () => {
    const header = panelHeader(facts({ reviews: [review({ asked: true })] }))
    expect(header).toMatchObject({ state: 'in-review', title: { waitingFor: ['Nblessing'] } })
    expect(header.action).toBeNull()
    expect(shown({ reviews: [review({ mine: 'approved' })] }).action).toBeNull()
  })

  test('10 approved: Merge on a branch for a person who may, nothing on main', () => {
    const approved = review({ phase: 'approved', waiting: [], approvals: 2 })
    expect(
      shown({ branch: { ...BRANCH, round: WAITING }, reviews: [approved], listed: 1 })
    ).toEqual({ state: 'approved', action: 'merge', kind: 'primary', pill: 12 })
    expect(shown({ reviews: [approved] })).toMatchObject({ state: 'approved', action: null })
    expect(
      shown({ branch: { ...BRANCH, round: WAITING }, reviews: [approved], canEdit: false }).action
    ).toBeNull()
    expect(
      panelHeader(facts({ branch: { ...BRANCH, round: WAITING }, reviews: [approved] })).tabs.checks
    ).toBe(false)
  })

  test('11 several reviews: the title picks one, and the pill and action follow it', () => {
    const mine = review({ threadId: 'review-13', number: 13, mine: 'waiting' })
    const theirs = review({ asked: true, updatedAt: '2026-12-04T11:00:00.000Z' })
    const header = panelHeader(facts({ reviews: [theirs, mine], listed: 2 }))
    expect(header).toMatchObject({ switcher: 2, review: { number: 13 }, action: { id: 'approve' } })
    expect(header.tabs.reviews).toBe(2)
    const picked = panelHeader(facts({ reviews: [theirs, mine], picked: 'review-12' }))
    expect(picked).toMatchObject({ review: { number: 12 }, title: { waitingFor: ['Nblessing'] } })
    expect(picked.action).toBeNull()
    const newest = panelHeader(facts({ reviews: [theirs, review({ threadId: 'old', number: 3 })] }))
    expect(newest.review?.number).toBe(12)
  })

  test('12 only on this device: Share, outlined', () => {
    const header = panelHeader(facts({ shared: false }))
    expect(header).toMatchObject({
      state: 'device-only',
      action: { id: 'share', kind: 'outline' },
      review: null
    })
    expect(header.tabs).toEqual({ changes: null, reviews: null, checks: false })
  })

  test('a review outranks the file’s place', () => {
    expect(shown({ shared: false, reviews: [review({ mine: 'waiting' })] }).state).toBe('in-review')
  })

  test('13 edits on your branch: Merge into main, for its own person', () => {
    const header = panelHeader(facts({ branch: BRANCH }))
    expect(header).toMatchObject({
      state: 'branch-edits',
      action: { id: 'merge-into-main', kind: 'primary' }
    })
    expect(header.tabs.changes).toBe(6)
    expect(shown({ branch: BRANCH, shared: false }).state).toBe('branch-edits')
    expect(shown({ branch: { ...BRANCH, canMerge: false } })).toMatchObject({
      action: 'request-review',
      kind: 'outline'
    })
    expect(shown({ branch: { ...BRANCH, edited: false, edits: 0 } }).state).toBe('up-to-date')
  })

  test('14 changes to review on main: how many, Request review', () => {
    const header = panelHeader(facts({ sinceApproval: 4, listed: 1 }))
    expect(header).toMatchObject({
      state: 'changes-to-review',
      title: { count: 4 },
      action: { id: 'request-review', kind: 'outline' }
    })
    expect(header.tabs).toEqual({ changes: 4, reviews: 1, checks: false })
  })

  test('15 up to date: muted, no action', () => {
    const header = panelHeader(facts({ listed: 1 }))
    expect(header).toMatchObject({ state: 'up-to-date', muted: true, action: null, review: null })
    expect(header.tabs).toEqual({ changes: null, reviews: 1, checks: false })
  })

  test('a person who may only view gets no action in a review', () => {
    for (const reviews of [
      [{ ...REOPENED, asked: true }],
      [review({ mine: 'waiting' })],
      [review({ newChanges: 2, asked: true })]
    ]) {
      expect(shown({ canReview: false, canEdit: false, reviews }).action).toBeNull()
    }
    expect(shown({ canReview: false, sinceApproval: 2 }).action).toBeNull()
  })
})

describe('the Checks tab', () => {
  test('a reopened review: what changed, who is to look again, and the file’s place', () => {
    expect(checkRows(facts({ reviews: [{ ...REOPENED, asked: true }] }))).toEqual([
      { id: 'changed-after-approval', passed: false, action: 'see-changes', count: 2 },
      { id: 'ask-again', passed: false, action: 'ask-again', count: 2 },
      { id: 'shared', passed: true, action: null }
    ])
  })

  test('in review: who it waits for, the other reviews, an unshared file and clashes', () => {
    const rows = checkRows(
      facts({
        shared: false,
        branch: { ...BRANCH, clashes: 1, round: WAITING },
        reviews: [review({ mine: 'waiting' }), review({ threadId: 'other', number: 13 })]
      })
    )
    expect(rows).toEqual([
      { id: 'waiting', passed: false, action: null, names: ['Nblessing'] },
      { id: 'more-reviews', passed: false, action: 'open-reviews', count: 1 },
      { id: 'not-shared', passed: false, action: 'share' },
      { id: 'clashes', passed: false, action: 'resolve', count: 1 }
    ])
  })

  test('only the person who asked is offered Ask again', () => {
    expect(checkRows(facts({ reviews: [REOPENED] }))[1]).toMatchObject({
      id: 'ask-again',
      action: null
    })
  })

  test('nothing once approved, or with no review', () => {
    expect(checkRows(facts({ reviews: [review({ phase: 'approved' })] }))).toEqual([])
    expect(checkRows(facts({}))).toEqual([])
  })
})

describe('where each action shows, now that the header shows none', () => {
  test('every action the states offer has a home', () => {
    expect(ACTION_HOMES).toEqual({
      resolve: 'branch-menu',
      merge: 'branch-menu',
      'merge-into-main': 'branch-menu',
      approve: 'footer',
      'ask-again': 'footer',
      'request-review': 'footer',
      share: 'top-row'
    })
  })

  const footer = (fields: Partial<HeaderFacts>, tab: string) => {
    const all = facts(fields)
    return footerActions(panelHeader(all), tab, checkRows(all)).map(
      (action) => `${action.id}:${action.kind}`
    )
  }

  test('a reviewer owing a verdict: Ask for changes, then Approve, where the review is read', () => {
    const waiting = { reviews: [review({ mine: 'waiting' as const })] }
    expect(footer(waiting, 'checks')).toEqual(['ask-for-changes:outline', 'approve:primary'])
    expect(footer(waiting, 'changes')).toEqual(['ask-for-changes:outline', 'approve:primary'])
    expect(footer({ reviews: [{ ...REOPENED, mine: 'approved' }] }, 'checks')).toEqual([
      'ask-for-changes:outline',
      'approve:primary'
    ])
  })

  test('the Reviews tab’s reply box has the decisions already, so no footer there', () => {
    expect(footer({ reviews: [review({ mine: 'waiting' })] }, 'reviews')).toEqual([])
  })

  test('the person who asked: Ask again, unless a Checks row offers it already', () => {
    const reopened = { reviews: [{ ...REOPENED, asked: true }] }
    expect(footer(reopened, 'changes')).toEqual(['ask-again:primary'])
    expect(footer(reopened, 'reviews')).toEqual(['ask-again:primary'])
    expect(footer(reopened, 'checks')).toEqual([])
    const nobodyWaiting = { reviews: [{ ...REOPENED, asked: true, waiting: [] }] }
    expect(footer(nobodyWaiting, 'checks')).toEqual(['ask-again:primary'])
  })

  test('changes to review, or a branch this person may not merge: Request review, outlined', () => {
    expect(footer({ sinceApproval: 4, listed: 1 }, 'changes')).toEqual(['request-review:outline'])
    expect(footer({ sinceApproval: 4, listed: 1 }, 'reviews')).toEqual(['request-review:outline'])
    expect(footer({ branch: { ...BRANCH, canMerge: false } }, 'changes')).toEqual([
      'request-review:outline'
    ])
  })

  test('no footer on Design or the other tabs, nor for branch actions, Share or no action', () => {
    expect(footer({ reviews: [review({ mine: 'waiting' })] }, 'design')).toEqual([])
    expect(footer({ sinceApproval: 4, listed: 1 }, 'prototype')).toEqual([])
    expect(footer({ branch: BRANCH }, 'changes')).toEqual([])
    expect(
      footer({ branch: { ...BRANCH, clashes: 2, round: WAITING }, reviews: [review()] }, 'checks')
    ).toEqual([])
    expect(footer({ shared: false }, 'changes')).toEqual([])
    expect(footer({ reviews: [review({ asked: true })] }, 'checks')).toEqual([])
    expect(footer({ listed: 1 }, 'reviews')).toEqual([])
  })

  test('a person who may only view gets no footer', () => {
    for (const reviews of [[{ ...REOPENED, asked: true }], [review({ mine: 'waiting' })]]) {
      expect(footer({ canReview: false, canEdit: false, reviews }, 'changes')).toEqual([])
    }
  })

  const open = { open: true, canEdit: true, clashes: 0, blocks: [] }

  test('the branch menu: Merge into main on an open branch, disabled with the first reason', () => {
    expect(branchActions(open)).toEqual([{ id: 'merge-into-main', blocked: null }])
    expect(branchActions({ ...open, blocks: ['no-approval', 'changes-requested'] })).toEqual([
      { id: 'merge-into-main', blocked: 'no-approval' }
    ])
  })

  test('the branch menu: Resolve conflicts first while it clashes, and Merge waits on them', () => {
    expect(branchActions({ ...open, clashes: 2, blocks: ['conflicts'] })).toEqual([
      { id: 'resolve', blocked: null },
      { id: 'merge-into-main', blocked: 'conflicts' }
    ])
  })

  test('the branch menu: nothing on main, on an ended branch, or for someone who may not edit', () => {
    expect(branchActions({ ...open, open: false })).toEqual([])
    expect(branchActions({ ...open, canEdit: false, clashes: 1 })).toEqual([])
  })
})

describe('a branch sent for review on the Review screen', () => {
  const names = (review: { by: string }) => (review.by === 'bo' ? 'Bo' : review.by)
  const asked = (branch: HeaderBranch) => shown({ shared: false, branch })

  test('changes asked for on its round read as such, never "Only on this device"', async () => {
    const work = await branchWork()
    await work.edit()
    await work.round()
    await work.verdict('changes', 'Warmer, please')
    const round = headerRound(work.branch(), 'ana', names)
    expect(round).toEqual({ standing: 'changes', changesBy: 'Bo' })
    const header = panelHeader(facts({ shared: false, branch: { ...BRANCH, round } }))
    expect(header).toMatchObject({ state: 'changes-asked', title: { by: 'Bo' }, action: null })
  })

  test('waiting, approved, and edited since it was asked for', async () => {
    const work = await branchWork()
    expect(headerRound(work.branch(), 'ana', names)).toBeNull()
    await work.edit()
    await work.round()
    const waiting = expectDefined(headerRound(work.branch(), 'ana', names))
    expect(asked({ ...BRANCH, round: waiting })).toMatchObject({ state: 'in-review', action: null })
    await work.verdict('approve')
    const approved = expectDefined(headerRound(work.branch(), 'ana', names))
    expect(asked({ ...BRANCH, round: approved })).toMatchObject({
      state: 'approved',
      action: 'merge'
    })
    expect(asked({ ...BRANCH, round: approved, canMerge: false }).action).toBeNull()
    await work.edit()
    const changed = expectDefined(headerRound(work.branch(), 'ana', names))
    const header = panelHeader(facts({ shared: false, branch: { ...BRANCH, round: changed } }))
    expect(header).toMatchObject({ state: 'new-changes', title: {}, action: null })
  })

  test('a review on the page still wins over the branch round', () => {
    const round = { standing: 'changes', changesBy: 'Bo' } as const
    expect(
      shown({ branch: { ...BRANCH, round }, reviews: [review({ mine: 'waiting' })] })
    ).toMatchObject({ state: 'in-review', action: 'approve' })
  })
})

describe('the Changes count: layers, as the tab lists them', () => {
  function screens(graph: SceneGraph) {
    const pageId = expectDefined(graph.getPages()[0]).id
    for (const [i, name] of ['Cart', 'Shipping', 'Delivery'].entries()) {
      const frame = graph.createNode('FRAME', pageId, { name, x: i * 470, width: 390, height: 844 })
      for (let field = 0; field < 3; field++) {
        graph.createNode('RECTANGLE', frame.id, {
          name: `Field ${field + 1}`,
          x: 24,
          y: 140 + field * 76,
          width: 342,
          height: 52,
          cornerRadius: 8
        })
      }
    }
  }

  test('three screens of three fields are 12 layers, not the churn’s property lines', () => {
    const graph = new SceneGraph()
    const base = versionsEngine.snapshot(graph)
    screens(graph)
    const diff = versionsEngine.diff(base, base, versionsEngine.snapshot(graph))
    const listed = changeTotals([{ id: 'since', frames: framesOfPieces(diff.pieces), from: null }])
    expect(changedLayerCount(diff.pieces)).toBe(12)
    expect(listed.added + listed.changed + listed.removed).toBe(12)
    expect(diff.totals.churn.add + diff.totals.churn.del).toBeGreaterThan(12)
  })

  test('a branch shows that count, and no count until it was compared', () => {
    expect(panelHeader(facts({ branch: { ...BRANCH, edits: 12 } })).tabs.changes).toBe(12)
    const uncounted = panelHeader(facts({ branch: { ...BRANCH, edits: null } }))
    expect(uncounted).toMatchObject({ state: 'branch-edits', tabs: { changes: 0 } })
    const untouched = { ...BRANCH, edited: false, edits: null }
    expect(panelHeader(facts({ branch: untouched })).tabs.changes).toBeNull()
  })
})

describe('the Reviews tab: its count is its list', () => {
  const MO: CommentReviewer = { id: personReviewerId({ name: 'Mo' }), kind: 'person', name: 'Mo' }
  const NB: CommentReviewer = {
    id: personReviewerId({ name: 'Nblessing' }),
    kind: 'person',
    name: 'Nblessing'
  }
  const AUTHOR = { name: 'Mo' }
  const NOW = '2026-12-04T10:00:00.000Z'

  function page() {
    const graph = new SceneGraph()
    const pageId = expectDefined(graph.getPages()[0]).id
    const frame = graph.createNode('FRAME', pageId, { name: 'Cart', width: 390, height: 844 })
    const threads: CommentThread[] = []
    const ask = (on = pageId) => {
      const thread = createReviewThread(graph, threads, {
        pageId: on,
        frameIds: [frame.id],
        note: 'Ready for a look.',
        author: AUTHOR,
        requester: MO,
        reviewers: [NB],
        now: NOW
      })
      threads.push(thread)
      return thread
    }
    return { pageId, threads, ask }
  }

  test('open, approved and closed reviews are all listed, and counted, by number', () => {
    const { pageId, threads, ask } = page()
    const open = ask()
    const decided = decideReview(ask(), {
      reviewer: NB.id,
      kind: 'approved',
      author: { name: 'Nblessing' },
      now: NOW
    })
    const approved = approveReview(decided, { round: 0, at: NOW, frames: [] }, NOW)
    const closed = { ...ask(), resolved: true, resolvedAt: NOW }
    const deleted = { ...ask(), deleted: true }
    ask('another-page')
    threads.splice(1, 3, approved, closed, deleted)

    const listed = pageReviews(threads, pageId)
    const numberOf = (thread: CommentThread) => expectDefined(thread.review).number
    expect(listed.map(numberOf)).toEqual([open, approved, closed].map(numberOf))
    expect(listed.every((thread) => thread.review.pageId === pageId)).toBe(true)
    const header = panelHeader(facts({ listed: listed.length }))
    expect(header.tabs.reviews).toBe(3)
  })

  test('an approved review on a branch is listed while the header follows it', () => {
    const { pageId, threads, ask } = page()
    const decided = decideReview(ask(), {
      reviewer: NB.id,
      kind: 'approved',
      author: { name: 'Nblessing' },
      now: NOW
    })
    threads.splice(0, 1, approveReview(decided, { round: 0, at: NOW, frames: [] }, NOW))
    const listed = pageReviews(threads, pageId)
    expect(listed).toHaveLength(1)
    const approved = review({ phase: 'approved', waiting: [], approvals: 1 })
    const header = panelHeader(
      facts({ branch: { ...BRANCH, round: WAITING }, reviews: [approved], listed: listed.length })
    )
    expect(header).toMatchObject({
      state: 'approved',
      review: { number: 12 },
      tabs: { reviews: 1 }
    })
  })

  test('no reviews on the page: no tab', () => {
    const { pageId, threads } = page()
    expect(pageReviews(threads, pageId)).toEqual([])
    expect(panelHeader(facts({ listed: 0 })).tabs.reviews).toBeNull()
  })
})
