import 'fake-indexeddb/auto'
import { describe, expect, test } from 'bun:test'

import { branchOfTask, branchesOf } from '@/app/forevector/versions/model'
import { DEVICE_SPACE } from '@/app/forevector/work/model'
import { createSyncedWorkStore } from '@/app/forevector/work/store'

describe('a branch kept on this device', () => {
  test('opens again after a reload, linked to its task, with its rounds and threads', async () => {
    const before = createSyncedWorkStore({ device: 'laptop', persist: true })
    await before.ready
    const task = await before.createTask({ space: DEVICE_SPACE, title: 'Darker hero' })
    const branch = await before.createBranch({
      taskId: task.id,
      fileKey: 'file:/designs/onboarding.fig',
      docKey: 'branch:copy',
      name: 'darker-hero'
    })
    await before.requestReview(branch.id, {
      head: { key: `${branch.id}:round:1`, device: 'laptop', at: 1 },
      churn: { added: 3, removed: 1 }
    })
    await before.addThread(branch.id, {
      anchor: { pieceId: 'button', frameId: 'hero' },
      body: 'Darker still?'
    })
    await before.close()

    const after = createSyncedWorkStore({ device: 'laptop', persist: true })
    await after.ready
    const snapshot = after.snapshot.value
    const kept = branchesOf(snapshot).get(branch.id)
    expect(kept).toMatchObject({ name: 'darker-hero', state: 'open', docKey: 'branch:copy' })
    expect(kept?.rounds.map((round) => round.n)).toEqual([1])
    expect(kept?.threads.map((thread) => thread.comments[0]?.body)).toEqual(['Darker still?'])
    const owner = snapshot.tasks.get(task.id)
    expect(owner && branchOfTask(snapshot, owner)?.id).toBe(branch.id)
    await after.close()
  })
})
