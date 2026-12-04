import { describe, expect, test } from 'bun:test'

import {
  checkRows,
  panelHeader,
  type HeaderFacts,
  type HeaderReview
} from '@/app/forevector/reviews/header'

const FILE: HeaderFacts = {
  known: true,
  working: null,
  branch: null,
  shared: true,
  canReview: true,
  canEdit: true,
  reviews: [],
  everReviewed: false,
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
const BRANCH = { edits: 6, rounds: 0, clashes: 0, canMerge: true }

const facts = (fields: Partial<HeaderFacts>): HeaderFacts => ({ ...FILE, ...fields })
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
    const header = panelHeader(facts({ known: false, reviews: [review()], everReviewed: true }))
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
        branch: { ...BRANCH, clashes: 2, rounds: 1 },
        reviews: [review()],
        everReviewed: true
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
      shown({ branch: { ...BRANCH, rounds: 1 }, reviews: [approved], everReviewed: true })
    ).toEqual({ state: 'approved', action: 'merge', kind: 'primary', pill: 12 })
    expect(shown({ reviews: [approved] })).toMatchObject({ state: 'approved', action: null })
    expect(
      shown({ branch: { ...BRANCH, rounds: 1 }, reviews: [approved], canEdit: false }).action
    ).toBeNull()
    expect(
      panelHeader(facts({ branch: { ...BRANCH, rounds: 1 }, reviews: [approved] })).tabs.checks
    ).toBe(false)
  })

  test('11 several reviews: the title picks one, and the pill and action follow it', () => {
    const mine = review({ threadId: 'review-13', number: 13, mine: 'waiting' })
    const theirs = review({ asked: true, updatedAt: '2026-12-04T11:00:00.000Z' })
    const header = panelHeader(facts({ reviews: [theirs, mine], everReviewed: true }))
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
    expect(shown({ branch: { ...BRANCH, edits: 0 } }).state).toBe('up-to-date')
  })

  test('14 changes to review on main: how many, Request review', () => {
    const header = panelHeader(facts({ sinceApproval: 4, everReviewed: true }))
    expect(header).toMatchObject({
      state: 'changes-to-review',
      title: { count: 4 },
      action: { id: 'request-review', kind: 'outline' }
    })
    expect(header.tabs).toEqual({ changes: 4, reviews: 0, checks: false })
  })

  test('15 up to date: muted, no action', () => {
    const header = panelHeader(facts({ everReviewed: true }))
    expect(header).toMatchObject({ state: 'up-to-date', muted: true, action: null, review: null })
    expect(header.tabs).toEqual({ changes: null, reviews: 0, checks: false })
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
        branch: { ...BRANCH, clashes: 1, rounds: 1 },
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
