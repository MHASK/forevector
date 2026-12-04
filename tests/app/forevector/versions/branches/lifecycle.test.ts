import { describe, expect, test } from 'bun:test'

import { branchesOf } from '@/app/forevector/versions/model'
import { baseSnapshotKey, roundSnapshotKey } from '@/app/forevector/versions/snapshots'

import { fakeEngine } from './fake-engine'
import { rename, resize, setup as setupWith, statusOf, fresh } from './harness'
import { ONBOARDING, task } from './seed'

const setup = () => setupWith(fakeEngine())

describe('starting a task', () => {
  test('branches main as it is now, keeps the base and opens the branch', async () => {
    const s = setup()
    s.docs.main.push(rename('Badge', 'New badge'))
    const made = await task(s.w)
    const branch = await s.lifecycle.startTaskBranch(made.id)

    expect(branch).toMatchObject({
      fileKey: ONBOARDING.fileKey,
      docKey: `branch:${branch.id}`,
      name: 'make-onboarding-dark',
      base: { key: baseSnapshotKey(branch.id), device: 'ana-laptop' }
    })
    expect(await s.snapshots.get(baseSnapshotKey(branch.id))).not.toBeNull()
    expect(s.docs.branch(branch.id)).toHaveLength(1)
    expect(statusOf(s.w, branch)).toBe('in_progress')
    expect(s.docs.opened).toEqual([branch.id])
  })

  test('opens the open branch it has instead of making another', async () => {
    const s = setup()
    const made = await task(s.w)
    const first = await s.lifecycle.startTaskBranch(made.id)
    const again = await s.lifecycle.startTaskBranch(made.id)
    expect(again.id).toBe(first.id)
    expect(branchesOf(s.w.store.snapshot.value).size).toBe(1)
    expect(s.docs.opened).toEqual([first.id, first.id])
  })

  test('needs a file to branch', async () => {
    const s = setup()
    const made = await task(s.w, 'Plan the quarter', null)
    await expect(s.lifecycle.startTaskBranch(made.id)).rejects.toThrow()
  })

  test('takes main’s bytes and document from an edit that started it', async () => {
    const s = setup()
    const made = await task(s.w)
    const main = await s.docs.host.mainBytes(ONBOARDING.fileKey)
    const branch = await s.lifecycle.startTaskBranch(made.id, {
      main,
      document: async (made) => ({ docKey: `branch:${made.id}`, docPlace: null }),
      open: false
    })
    expect(branch.docKey).toBe(`branch:${branch.id}`)
    expect(await s.snapshots.get(baseSnapshotKey(branch.id))).toEqual(main.bytes)
    expect(s.docs.opened).toEqual([])
  })
})

describe('asking for review', () => {
  test('snapshots the head as the next round, with its churn', async () => {
    const s = setup()
    const made = await task(s.w)
    const branch = await s.lifecycle.startTaskBranch(made.id)
    s.docs.branch(branch.id).push(rename('Button', 'Get started'), resize('Badge', 64))
    const round = await s.lifecycle.requestBranchReview(branch.id, { note: 'Ready' })

    expect(round).toMatchObject({
      n: 1,
      note: 'Ready',
      head: { key: roundSnapshotKey(branch.id, 1) }
    })
    expect(round.churn.added).toBeGreaterThan(0)
    // The pieces it changed, for peers without its snapshot.
    expect(round.pieceIds?.length).toBe(2)
    expect(await s.snapshots.get(roundSnapshotKey(branch.id, 1))).not.toBeNull()
    expect(statusOf(s.w, branch)).toBe('in_review')
  })
})

describe('closing', () => {
  test('cancels the task and keeps the branch’s document', async () => {
    const s = setup()
    const made = await task(s.w)
    const branch = await s.lifecycle.startTaskBranch(made.id)
    await s.lifecycle.closeTaskBranch(branch.id)
    expect(fresh(s.w, branch.id)).toMatchObject({ state: 'closed', docKey: `branch:${branch.id}` })
    expect(statusOf(s.w, branch)).toBe('canceled')
  })
})
