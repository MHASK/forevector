import { describe, expect, test } from 'bun:test'

import { frameTasks } from '@/app/forevector/versions/board/frames'

import { edited, ONBOARDING, PRICING, reviewAsked, started, task, work } from './seed'

const HERO = { ...ONBOARDING, nodeId: '1:2', label: 'Hero' }
const FOOTER = { ...ONBOARDING, nodeId: '1:9', label: 'Footer' }

describe('the note on a frame', () => {
  test('names the open task on each frame of the file by its number and stage', async () => {
    const w = work()
    const hero = await task(w, 'Darker hero', HERO)
    await task(w, 'Footer links', FOOTER)
    await task(w, 'Pricing table', { ...PRICING, nodeId: '1:2' })
    await task(w, 'Whole file', ONBOARDING)
    await edited(w, await started(w, hero))

    const frames = frameTasks(w.store.snapshot.value, ONBOARDING.fileKey)
    expect([...frames.keys()].toSorted()).toEqual(['1:2', '1:9'])
    expect(frames.get('1:2')).toEqual({ number: hero.handle.split('-')[1], stage: 'in-progress' })
    expect(frames.get('1:9')?.stage).toBe('backlog')
  })

  test('shows the most urgent of a frame’s tasks, and none once they are over', async () => {
    const w = work()
    const first = await task(w, 'Darker hero', HERO)
    const second = await task(w, 'Hero copy', HERO)
    const branch = await started(w, second)
    await edited(w, branch)
    await reviewAsked(w, branch)
    expect(frameTasks(w.store.snapshot.value, ONBOARDING.fileKey).get('1:2')?.stage).toBe(
      'in-review'
    )

    await w.store.updateTask(first.id, { status: 'done' })
    await w.store.closeBranch(branch.id)
    expect(frameTasks(w.store.snapshot.value, ONBOARDING.fileKey).size).toBe(0)
  })
})
