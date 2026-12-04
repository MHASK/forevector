import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import {
  branchName,
  branchStage,
  branchesOf,
  isBranchDocument,
  mergeBlocks,
  openBranchesOf,
  taskStage
} from '@/app/forevector/versions/model'
import type { Branch } from '@/app/forevector/versions/types'

import { AGENT, ONBOARDING, task, work, type Work } from './seed'

const PERSON = { kind: 'person' } as const
const HEAD = { key: 'round', device: 'ana-laptop', at: 0 }

async function started(w: Work): Promise<Branch> {
  const made = await task(w)
  w.advance()
  return w.store.createBranch({
    taskId: made.id,
    fileKey: ONBOARDING.fileKey,
    docKey: 'doc-copy',
    name: 'dark'
  })
}

const fresh = (w: Work, id: string) => expectDefined(branchesOf(w.store.snapshot.value).get(id))
const owner = (w: Work, branch: Branch) =>
  expectDefined(w.store.snapshot.value.tasks.get(branch.taskId))

describe('the derived stage', () => {
  test('is the task’s own until the branch has an edit', async () => {
    const w = work()
    const branch = await started(w)
    expect(branchStage(fresh(w, branch.id))).toBeNull()
    expect(taskStage(owner(w, branch), fresh(w, branch.id))).toBe('backlog')
  })

  test('follows edits, rounds, changes asked for, merge and close', async () => {
    const w = work()
    const branch = await started(w)
    w.advance()
    await w.store.updateBranch(branch.id, { edited: true })
    expect(branchStage(fresh(w, branch.id))?.stage).toBe('in-progress')
    w.advance()
    await w.store.requestReview(branch.id, { head: HEAD, churn: { added: 1, removed: 0 } })
    expect(branchStage(fresh(w, branch.id))?.stage).toBe('in-review')
    w.advance()
    await w.store.addReview(branch.id, { verdict: 'changes' })
    expect(branchStage(fresh(w, branch.id))?.stage).toBe('in-progress')
    w.advance()
    await w.store.requestReview(branch.id, { head: HEAD, churn: { added: 2, removed: 0 } })
    expect(branchStage(fresh(w, branch.id))?.stage).toBe('in-review')
    w.advance()
    await w.store.markMerged(branch.id, { versionLabel: 'Merged' })
    expect(branchStage(fresh(w, branch.id))?.stage).toBe('done')
    expect(taskStage(owner(w, branch), fresh(w, branch.id))).toBe('done')
  })

  test('gives way to a person’s manual move until the branch changes again', async () => {
    const w = work()
    const branch = await started(w)
    w.advance()
    await w.store.updateBranch(branch.id, { edited: true })
    w.advance()
    await w.store.updateTask(branch.taskId, { status: 'in_review' })
    expect(taskStage(owner(w, branch), fresh(w, branch.id))).toBe('in-review')
    w.advance()
    await w.store.updateBranch(branch.id, { edited: true })
    expect(taskStage(owner(w, branch), fresh(w, branch.id))).toBe('in-progress')
  })

  test('is Canceled once closed', async () => {
    const w = work()
    const branch = await started(w)
    await w.store.closeBranch(branch.id)
    expect(taskStage(owner(w, branch), fresh(w, branch.id))).toBe('canceled')
  })
})

describe('merge gates', () => {
  async function inReview(w: Work) {
    const branch = await started(w)
    w.advance()
    await w.store.requestReview(branch.id, { head: HEAD, churn: { added: 1, removed: 0 } })
    return branch
  }

  test('need a person’s approval of the latest round', async () => {
    const w = work()
    const branch = await inReview(w)
    expect(mergeBlocks(fresh(w, branch.id), PERSON)).toEqual(['no-approval'])
    w.advance()
    await w.store.addReview(branch.id, { verdict: 'approve', author: AGENT })
    expect(mergeBlocks(fresh(w, branch.id), PERSON)).toEqual(['no-approval'])
    w.advance()
    await w.store.addReview(branch.id, { verdict: 'comment' })
    expect(mergeBlocks(fresh(w, branch.id), PERSON)).toEqual(['no-approval'])
    w.advance()
    await w.store.addReview(branch.id, { verdict: 'approve' })
    expect(mergeBlocks(fresh(w, branch.id), PERSON)).toEqual([])
  })

  test('drop an approval when a new round is asked for', async () => {
    const w = work()
    const branch = await inReview(w)
    w.advance()
    await w.store.addReview(branch.id, { verdict: 'approve' })
    w.advance()
    await w.store.requestReview(branch.id, { head: HEAD, churn: { added: 2, removed: 0 } })
    expect(mergeBlocks(fresh(w, branch.id), PERSON)).toEqual(['no-approval'])
  })

  test('hold while the newest verdict asks for changes', async () => {
    const w = work()
    const branch = await inReview(w)
    w.advance()
    await w.store.addReview(branch.id, { verdict: 'changes' })
    expect(mergeBlocks(fresh(w, branch.id), PERSON)).toEqual(['changes-requested', 'no-approval'])
    w.advance()
    await w.store.addReview(branch.id, { verdict: 'approve' })
    expect(mergeBlocks(fresh(w, branch.id), PERSON)).toEqual([])
  })

  test('never let an agent merge, nor anything with conflicts left', async () => {
    const w = work()
    const branch = await inReview(w)
    w.advance()
    await w.store.addReview(branch.id, { verdict: 'approve' })
    expect(mergeBlocks(fresh(w, branch.id), AGENT)).toEqual(['agent'])
    expect(mergeBlocks(fresh(w, branch.id), PERSON, 2)).toEqual(['conflicts'])
  })

  test('let a person merge their own branch, their merging being the approval', async () => {
    const w = work()
    const branch = await started(w)
    const mine = fresh(w, branch.id)
    const me = w.store.actor.user
    expect(mine.createdBy).toBe(me)
    expect(mergeBlocks(mine, PERSON, 0, me)).toEqual([])
    expect(mergeBlocks(mine, PERSON, 0, 'someone-else')).toEqual(['no-approval'])
    expect(mergeBlocks(mine, PERSON)).toEqual(['no-approval'])
  })

  test('still never let an agent merge its person’s branch', async () => {
    const w = work()
    const branch = await started(w)
    expect(mergeBlocks(fresh(w, branch.id), AGENT, 0, w.store.actor.user)).toEqual([
      'agent',
      'no-approval'
    ])
  })

  test('hold a person’s own branch while someone asks for changes', async () => {
    const w = work()
    const branch = await inReview(w)
    w.advance()
    await w.store.addReview(branch.id, { verdict: 'changes' })
    const me = w.store.actor.user
    expect(mergeBlocks(fresh(w, branch.id), PERSON, 0, me)).toEqual(['changes-requested'])
    expect(mergeBlocks(fresh(w, branch.id), PERSON, 1, me)).toEqual([
      'changes-requested',
      'conflicts'
    ])
  })

  test('refuse a branch that is no longer open', async () => {
    const w = work()
    const branch = await inReview(w)
    await w.store.closeBranch(branch.id)
    expect(mergeBlocks(fresh(w, branch.id), PERSON)).toContain('not-open')
  })
})

describe('branch names', () => {
  test('are the title in lowercase words joined by dashes', () => {
    expect(branchName('Make Onboarding dark!')).toBe('make-onboarding-dark')
    expect(branchName('Café — menu')).toBe('cafe-menu')
    expect(branchName('???')).toBe('branch')
  })

  test('stay unique and never take main', () => {
    expect(branchName('Dark', ['dark', 'dark-2'])).toBe('dark-3')
    expect(branchName('Main')).toBe('main-2')
  })

  test('are cut at 40 characters', () => {
    expect(branchName('a'.repeat(60))).toHaveLength(40)
  })
})

describe('listing branches', () => {
  test('shows a file’s open branches, newest first, and knows their documents', async () => {
    const w = work()
    const first = await started(w)
    const second = await (async () => {
      const made = await task(w, 'Tighten pricing')
      w.advance()
      return w.store.createBranch({
        taskId: made.id,
        fileKey: ONBOARDING.fileKey,
        name: 'pricing'
      })
    })()
    await w.store.closeBranch(first.id)
    const snapshot = w.store.snapshot.value
    expect(openBranchesOf(snapshot, ONBOARDING.fileKey).map((branch) => branch.id)).toEqual([
      second.id
    ])
    expect(isBranchDocument(snapshot, 'doc-copy')).toBe(true)
    expect(isBranchDocument(snapshot, ONBOARDING.fileKey)).toBe(false)
  })
})
