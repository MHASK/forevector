import { describe, expect, test } from 'bun:test'

import { nextAction } from '@/app/forevector/versions/board/card'
import type { Task } from '@/app/forevector/work/types'

import { current, edited, reviewAsked, reviewed, started, task, work, type Work } from './seed'

function next(of: Work, made: Task) {
  const { task: now, branch } = current(of, made)
  return nextAction(now, branch)
}

describe('a card’s next action', () => {
  test('is Start until the task has a branch, given a file to branch', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    expect(next(w, made)).toBe('start')
    const loose = await task(w, 'Name the next release', null)
    expect(next(w, loose)).toBeNull()
  })

  test('is Open on a task put In review by hand with no branch, as there is nothing to review', async () => {
    const w = work()
    const made = await task(w, 'Polish the hero frame')
    await w.store.updateTask(made.id, { status: 'in_review' })
    expect(next(w, made)).toBe('open')
    await w.store.updateTask(made.id, { status: 'in_progress' })
    expect(next(w, made)).toBe('start')
  })

  test('is nothing on a branch with no changes yet, then Request review once it has some', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    const branch = await started(w, made)
    expect(next(w, made)).toBeNull()
    await edited(w, branch)
    expect(next(w, made)).toBe('request-review')
  })

  test('waits on the reviewer, then Merge once a person approved the latest round', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    const branch = await started(w, made)
    await edited(w, branch)
    await reviewAsked(w, branch)
    expect(next(w, made)).toBeNull()
    await reviewed(w, branch, 'approve')
    expect(next(w, made)).toBe('merge')
  })

  test('is Address feedback when changes are asked for, and Request review once the branch moves on', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    const branch = await started(w, made)
    await edited(w, branch)
    await reviewAsked(w, branch)
    await reviewed(w, branch, 'changes', { note: 'The CTA reads too small' })
    expect(next(w, made)).toBe('address-feedback')
    await edited(w, branch, 6, 2)
    // Changes not yet in a round come before the feedback that asked for them (Aura's order).
    expect(next(w, made)).toBe('request-review')
  })

  test('asks for a new review when the branch changes after an approval', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    const branch = await started(w, made)
    await edited(w, branch)
    await reviewAsked(w, branch)
    await reviewed(w, branch, 'approve')
    await edited(w, branch)
    expect(next(w, made)).toBe('request-review')
  })

  test('is Archive once merged or closed, and for a task moved to Done by hand', async () => {
    const w = work()
    const merged = await task(w, 'Make onboarding dark')
    const branch = await started(w, merged)
    await edited(w, branch)
    await reviewAsked(w, branch)
    await reviewed(w, branch, 'approve')
    await w.store.markMerged(branch.id, { versionLabel: 'Merged: Make onboarding dark' })
    expect(next(w, merged)).toBe('archive')

    const closed = await task(w, 'Try a serif')
    await w.store.closeBranch((await started(w, closed)).id)
    expect(next(w, closed)).toBe('archive')

    const moved = await task(w, 'Tidy the icons')
    await w.store.updateTask(moved.id, { status: 'done' })
    expect(next(w, moved)).toBe('archive')
  })

  test('offers nothing while an agent works on it, or once it is archived', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    await w.store.startRun(made.id, { profileId: 'design', label: 'Claude' })
    await w.store.updateRun(made.id, { state: 'running' })
    expect(next(w, made)).toBeNull()
    // An agent waiting on a person is not at work: the card's own step shows again.
    await w.store.updateRun(made.id, { state: 'needs-approval' })
    expect(next(w, made)).toBe('start')

    const archived = await task(w, 'Old idea')
    await w.store.setTasksArchived([archived.id], true)
    expect(next(w, archived)).toBeNull()
  })
})
