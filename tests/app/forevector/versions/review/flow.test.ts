import { describe, expect, test } from 'bun:test'

import { branchEnd, conversation, reviewFlow } from '@/app/forevector/versions/review/flow'

import { branchWork } from './fixtures'

describe('review flow', () => {
  test('a branch never sent for review asks for its first round', async () => {
    const work = await branchWork()
    await work.edit()
    const flow = reviewFlow({ branch: work.branch(), viewer: 'ana', conflicts: 0 })
    expect(flow).toEqual({ state: 'draft', action: 'request-review' })
  })

  test('a teammate is offered Approve; the author is not', async () => {
    const work = await branchWork()
    await work.edit()
    await work.round()
    const branch = work.branch()
    expect(reviewFlow({ branch, viewer: 'bo', conflicts: 0 })).toEqual({
      state: 'review-required',
      action: 'approve'
    })
    expect(reviewFlow({ branch, viewer: 'ana', conflicts: 0 })).toEqual({
      state: 'review-required',
      action: null
    })
  })

  test('an approval on the latest round makes Merge the next step', async () => {
    const work = await branchWork()
    await work.edit()
    await work.round()
    await work.verdict('approve')
    const flow = reviewFlow({ branch: work.branch(), viewer: 'ana', conflicts: 0 })
    expect(flow).toEqual({ state: 'ready', action: 'merge' })
  })

  test('new changes after a round ask to re-request review', async () => {
    const work = await branchWork()
    await work.edit()
    await work.round()
    await work.verdict('approve')
    await work.edit()
    const flow = reviewFlow({ branch: work.branch(), viewer: 'ana', conflicts: 0 })
    expect(flow).toEqual({ state: 'changed-since-review', action: 're-request' })
  })

  test('unresolved conflicts, then requested changes, hold the merge', async () => {
    const work = await branchWork()
    await work.edit()
    await work.round()
    await work.verdict('changes', 'Warmer, please')
    const branch = work.branch()
    expect(reviewFlow({ branch, viewer: 'ana', conflicts: 2 })).toEqual({
      state: 'conflicts',
      action: null
    })
    expect(reviewFlow({ branch, viewer: 'ana', conflicts: 0 }).state).toBe('changes-requested')
  })

  test('a merged branch only reads', async () => {
    const work = await branchWork()
    await work.edit()
    await work.round()
    await work.verdict('approve')
    await work.store.markMerged(work.id, { versionLabel: 'Merged: Make onboarding warm' })
    expect(reviewFlow({ branch: work.branch(), viewer: 'ana', conflicts: 0 })).toEqual({
      state: 'merged',
      action: null
    })
  })
})

describe('conversation', () => {
  test('puts rounds, reviews and pinned comments in the order they came', async () => {
    const work = await branchWork()
    await work.round()
    work.time.advance()
    await work.bo.addThread(work.id, {
      anchor: {
        pieceId: 'card',
        frameId: 'frame-1',
        region: { x: 0, y: 0, width: 10, height: 10 }
      },
      body: 'Hm'
    })
    await work.verdict('changes', 'Fix the fill')
    await work.round()
    expect(conversation(work.branch()).map((item) => item.kind)).toEqual([
      'round',
      'thread',
      'review',
      'round'
    ])
  })

  test('ends with the merge, once merged', async () => {
    const work = await branchWork()
    await work.round()
    await work.verdict('approve')
    expect(branchEnd(work.branch())).toBeNull()
    await work.store.markMerged(work.id, { versionLabel: 'Merged: Make onboarding warm' })
    const items = conversation(work.branch())
    expect(items.map((item) => item.kind)).toEqual(['round', 'review', 'end'])
    expect(items.at(-1)).toMatchObject({ kind: 'end', end: { state: 'merged', by: 'ana' } })
  })
})
