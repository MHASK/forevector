import { describe, expect, test } from 'bun:test'

import { taskCards } from '@/app/forevector/versions/board/card'
import { fileLanes } from '@/app/forevector/versions/board/files'

import { edited, ONBOARDING, PRICING, reviewAsked, started, task, work } from './seed'

describe('the Board grouped by file', () => {
  test('gives each file a lane of its task cards in their stage columns, loose tasks last', async () => {
    const w = work()
    const loose = await task(w, 'Name the next release', null)
    const pricing = await task(w, 'Pricing table', PRICING)
    const dark = await task(w, 'Make onboarding dark', ONBOARDING)
    const copy = await task(w, 'Shorter welcome copy', ONBOARDING)
    const branch = await started(w, dark)
    await edited(w, branch)
    await reviewAsked(w, branch)
    await edited(w, await started(w, copy))

    const lanes = fileLanes(taskCards(w.store.snapshot.value, w.time.now()))

    expect(lanes.map((lane) => lane.key)).toEqual([ONBOARDING.fileKey, PRICING.fileKey, null])
    const [onboarding, pricingLane, rest] = lanes
    expect(onboarding?.columns['in-progress'].map((card) => card.id)).toEqual([copy.id])
    expect(onboarding?.columns['in-review'].map((card) => card.id)).toEqual([dark.id])
    expect(pricingLane?.columns.backlog.map((card) => card.id)).toEqual([pricing.id])
    expect(rest?.cards.map((card) => card.id)).toEqual([loose.id])
  })

  test('files a task by its branch’s main once it has one', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark', ONBOARDING)
    await w.store.createBranch({
      taskId: made.id,
      fileKey: PRICING.fileKey,
      docKey: 'branch:x',
      name: 'pricing-dark'
    })
    const lanes = fileLanes(taskCards(w.store.snapshot.value, w.time.now()))
    expect(lanes.map((lane) => lane.key)).toEqual([PRICING.fileKey])
  })
})
