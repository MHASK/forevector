import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { branchOfTask, branchesOf } from '@/app/forevector/versions/model'
import type { Branch } from '@/app/forevector/versions/types'

import { AGENT, ONBOARDING, task, work, type Work } from './seed'

const HEAD = { key: 'b:round:1', device: 'ana-laptop', at: 0 }

async function branchOf(w: Work, title?: string): Promise<Branch> {
  const made = await task(w, title)
  w.advance()
  return w.store.createBranch({
    taskId: made.id,
    fileKey: ONBOARDING.fileKey,
    name: 'make-onboarding-dark'
  })
}

function current(w: Work, id: string): Branch {
  return expectDefined(branchesOf(w.store.snapshot.value).get(id))
}

function statusOf(w: Work, branch: Branch) {
  return expectDefined(w.store.snapshot.value.tasks.get(branch.taskId)).status
}

describe('a branch record', () => {
  test('is made open for its task, with the task linked to it', async () => {
    const w = work()
    const branch = await branchOf(w)
    expect(branch).toMatchObject({
      state: 'open',
      fileKey: ONBOARDING.fileKey,
      docKey: null,
      docPlace: null,
      base: null,
      createdBy: 'ana',
      author: { kind: 'person' },
      rounds: [],
      reviews: [],
      threads: []
    })
    const owner = expectDefined(w.store.snapshot.value.tasks.get(branch.taskId))
    expect(owner.branch).toBe(branch.id)
    expect(branchOfTask(w.store.snapshot.value, owner)?.id).toBe(branch.id)
  })

  test('is one open branch per task', async () => {
    const w = work()
    const branch = await branchOf(w)
    await expect(
      w.store.createBranch({ taskId: branch.taskId, fileKey: ONBOARDING.fileKey, name: 'again' })
    ).rejects.toThrow()
  })

  test('takes its document, base and edit stamp once they are made', async () => {
    const w = work()
    const branch = await branchOf(w)
    const at = w.advance()
    await w.store.updateBranch(branch.id, {
      docKey: `branch:${branch.id}`,
      base: { key: `${branch.id}:base`, device: 'ana-laptop', at },
      churn: { added: 3, removed: 1 },
      edited: true
    })
    expect(current(w, branch.id)).toMatchObject({
      docKey: `branch:${branch.id}`,
      base: { key: `${branch.id}:base` },
      churn: { added: 3, removed: 1 },
      edited: { by: 'ana', at }
    })
  })
})

describe('review rounds', () => {
  test('number from 1 and move the task to In review', async () => {
    const w = work()
    const branch = await branchOf(w)
    const first = await w.store.requestReview(branch.id, {
      head: HEAD,
      churn: { added: 2, removed: 0 }
    })
    w.advance()
    const second = await w.store.requestReview(branch.id, {
      head: { ...HEAD, key: 'b:round:2' },
      churn: { added: 5, removed: 1 },
      note: 'Fixed the contrast'
    })
    expect([first.n, second.n]).toEqual([1, 2])
    expect(current(w, branch.id).rounds.map((round) => round.note)).toEqual([
      null,
      'Fixed the contrast'
    ])
    expect(current(w, branch.id).churn).toEqual({ added: 5, removed: 1 })
    expect(statusOf(w, branch)).toBe('in_review')
  })

  test('take verdicts on the latest round; asking for changes sends the task back', async () => {
    const w = work()
    const branch = await branchOf(w)
    await w.store.requestReview(branch.id, { head: HEAD, churn: { added: 1, removed: 0 } })
    w.advance()
    const review = await w.store.addReview(branch.id, { verdict: 'changes', note: 'Too dark' })
    expect(review).toMatchObject({ round: 1, verdict: 'changes', by: 'ana', note: 'Too dark' })
    expect(statusOf(w, branch)).toBe('in_progress')
  })
})

describe('threads', () => {
  test('hold comments, a suggestion applied, resolution and the outdated mark', async () => {
    const w = work()
    const branch = await branchOf(w)
    const anchor = { pieceId: 'button', propertyKey: 'fill', frameId: 'hero' }
    const thread = await w.store.addThread(branch.id, {
      anchor,
      body: 'Use the brand blue',
      suggestion: { pieceId: 'button', key: 'fill', value: '#2255ff' }
    })
    w.advance()
    const reply = await w.store.addComment(branch.id, thread.id, { body: 'Done', author: AGENT })
    await w.store.applySuggestion(branch.id, thread.id, expectDefined(thread.comments[0]).id)
    await w.store.setThreadsOutdated(branch.id, [thread.id], true)
    await w.store.resolveThread(branch.id, thread.id, true)

    const kept = expectDefined(current(w, branch.id).threads[0])
    expect(kept.anchor).toEqual(anchor)
    expect(kept.round).toBe(0)
    expect(kept.comments.map((comment) => comment.body)).toEqual(['Use the brand blue', 'Done'])
    expect(kept.comments[1]?.author).toEqual(AGENT)
    expect(kept.comments[1]?.id).toBe(reply.id)
    expect(kept.comments[0]?.applied?.by).toBe('ana')
    expect(kept.outdated).toBe(true)
    expect(kept.resolved?.by).toBe('ana')
    expect(current(w, branch.id).edited?.by).toBe('ana')
  })

  test('refuse to apply a comment without a suggestion', async () => {
    const w = work()
    const branch = await branchOf(w)
    const thread = await w.store.addThread(branch.id, {
      anchor: { pieceId: 'a', frameId: 'f' },
      body: 'Nice'
    })
    await expect(
      w.store.applySuggestion(branch.id, thread.id, expectDefined(thread.comments[0]).id)
    ).rejects.toThrow()
  })
})

describe('ending a branch', () => {
  test('closing cancels the task and keeps the record', async () => {
    const w = work()
    const branch = await branchOf(w)
    await w.store.closeBranch(branch.id)
    expect(current(w, branch.id).state).toBe('closed')
    expect(current(w, branch.id).closed?.by).toBe('ana')
    expect(statusOf(w, branch)).toBe('canceled')
    await expect(
      w.store.requestReview(branch.id, { head: HEAD, churn: { added: 0, removed: 0 } })
    ).rejects.toThrow()
  })

  test('merging marks the task Done with the version’s name', async () => {
    const w = work()
    const branch = await branchOf(w)
    await w.store.markMerged(branch.id, { versionLabel: 'Merged: Make onboarding dark (T-1)' })
    expect(current(w, branch.id)).toMatchObject({
      state: 'merged',
      merged: { by: 'ana', versionLabel: 'Merged: Make onboarding dark (T-1)', versionId: null }
    })
    expect(statusOf(w, branch)).toBe('done')
  })

  test('an agent never records a merge', async () => {
    const w = work()
    const branch = await branchOf(w)
    await expect(
      w.store.markMerged(branch.id, { versionLabel: 'x', author: AGENT })
    ).rejects.toThrow()
    expect(current(w, branch.id).state).toBe('open')
  })

  test('a task whose branch ended can start a new one', async () => {
    const w = work()
    const branch = await branchOf(w)
    await w.store.closeBranch(branch.id)
    const next = await w.store.createBranch({
      taskId: branch.taskId,
      fileKey: ONBOARDING.fileKey,
      name: 'make-onboarding-dark-2'
    })
    expect(expectDefined(w.store.snapshot.value.tasks.get(branch.taskId)).branch).toBe(next.id)
  })
})
