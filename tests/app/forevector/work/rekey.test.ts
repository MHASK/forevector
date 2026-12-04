import { afterEach, describe, expect, test } from 'bun:test'

import { createMemoryWorkStore } from '@/app/forevector/work/memory'
import { DEVICE_SPACE } from '@/app/forevector/work/model'
import { createSyncedWorkStore, type SyncedWorkStore } from '@/app/forevector/work/store'
import type { WorkStore } from '@/app/forevector/work/types'

const opened: SyncedWorkStore[] = []
afterEach(async () => {
  await Promise.all(opened.splice(0).map((store) => store.close()))
})

const OLD = 'file:/work/Checkout.fig'
const NEW = 'file:/work/Payment.fig'

const stores: [string, () => WorkStore][] = [
  ['the memory store', () => createMemoryWorkStore()],
  [
    'the synced store',
    () => {
      const store = createSyncedWorkStore({ device: 'laptop', persist: false })
      opened.push(store)
      return store
    }
  ]
]

describe.each(stores)('re-keying a renamed file in %s', (_name, make) => {
  test('moves its archive mark, stage and moves, tasks and branches to the new key', async () => {
    const store = make()
    await store.ready
    const file = { key: OLD, space: DEVICE_SPACE }
    await store.setStage([file], 'in-progress')
    await store.setArchived([file], true)
    const task = await store.createTask({
      space: DEVICE_SPACE,
      title: 'Hero',
      target: { fileKey: OLD, pageId: '0:1', label: 'Cover' }
    })
    const other = await store.createTask({
      space: DEVICE_SPACE,
      title: 'Elsewhere',
      target: { fileKey: 'file:/work/Other.fig', pageId: '0:1', label: 'Cover' }
    })
    const branch = await store.createBranch({ taskId: task.id, fileKey: OLD, name: 'hero' })

    await store.rekeyFile(OLD, NEW)

    const { files, tasks, branches } = store.snapshot.value
    expect(files.has(OLD)).toBe(false)
    const moved = files.get(NEW)
    expect(moved?.archived).not.toBeNull()
    expect(moved?.stage?.id).toBe('in-progress')
    expect(moved?.moves).toHaveLength(1)
    expect(moved?.space).toBe(DEVICE_SPACE)
    expect(tasks.get(task.id)?.target).toEqual({ fileKey: NEW, pageId: '0:1', label: 'Cover' })
    expect(tasks.get(other.id)?.target?.fileKey).toBe('file:/work/Other.fig')
    expect(branches?.get(branch.id)?.fileKey).toBe(NEW)
  })

  test('leaves everything as it was for a key it does not hold', async () => {
    const store = make()
    await store.ready
    await store.setArchived([{ key: OLD, space: DEVICE_SPACE }], true)
    const before = store.snapshot.value
    await store.rekeyFile('file:/nowhere.fig', NEW)
    await store.rekeyFile(OLD, OLD)
    expect(store.snapshot.value.files.get(OLD)?.archived).toEqual(before.files.get(OLD)?.archived)
    expect(store.snapshot.value.files.has(NEW)).toBe(false)
  })
})
