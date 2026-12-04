import { describe, expect, test } from 'bun:test'

import { openWorkByFile, withoutBranchDocuments } from '@/app/forevector/versions/board/files'
import { DEVICE_SPACE } from '@/app/forevector/work/model'
import { joinWork, type HomeFile } from '@/app/home/files/model'

import { edited, ONBOARDING, PRICING, reviewAsked, started, task, work } from './seed'

const DRAFTS = { id: 'device', name: 'Drafts' }

function file(name: string, key: string): HomeFile<null> {
  return {
    id: `cloud:${key}`,
    name,
    ref: { key, space: DEVICE_SPACE },
    project: DRAFTS,
    ownerId: null,
    createdAt: null,
    activeAt: 0,
    summary: null,
    source: null
  }
}

describe('branch documents', () => {
  test('never show among Home’s files, whichever list they come from', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    await w.store.createBranch({
      taskId: made.id,
      fileKey: ONBOARDING.fileKey,
      docKey: 'doc-branch-copy',
      name: 'make-onboarding-dark'
    })
    const files = [
      file('Onboarding', ONBOARDING.fileKey),
      // The copy is stored as main is: a server listing names it as a document of its own.
      file('Onboarding (make-onboarding-dark)', 'doc-branch-copy'),
      { ...file('Moodboard', 'canvas'), ref: null }
    ]
    const snapshot = w.store.snapshot.value
    const shown = withoutBranchDocuments(joinWork(files, snapshot), snapshot)
    expect(shown.map((row) => row.name)).toEqual(['Onboarding', 'Moodboard'])
  })

  test('leave every file alone before any branch exists', () => {
    const w = work()
    const files = [file('Onboarding', ONBOARDING.fileKey), file('Pricing', PRICING.fileKey)]
    expect(withoutBranchDocuments(files, w.store.snapshot.value)).toHaveLength(2)
  })
})

describe('a file’s open work', () => {
  test('counts its open tasks and names the most urgent stage among them', async () => {
    const w = work()
    await task(w, 'Shorter welcome copy', ONBOARDING)
    const dark = await task(w, 'Make onboarding dark', ONBOARDING)
    const branch = await started(w, dark)
    await edited(w, branch)
    await reviewAsked(w, branch)
    const done = await task(w, 'Old onboarding fix', ONBOARDING)
    await w.store.updateTask(done.id, { status: 'done' })
    await task(w, 'Pricing table', PRICING)
    const archived = await task(w, 'Pricing idea', PRICING)
    await w.store.setTasksArchived([archived.id], true)

    const open = openWorkByFile(w.store.snapshot.value)
    expect(open.get(ONBOARDING.fileKey)).toEqual({ count: 2, stage: 'in-review' })
    expect(open.get(PRICING.fileKey)).toEqual({ count: 1, stage: 'backlog' })
  })
})
