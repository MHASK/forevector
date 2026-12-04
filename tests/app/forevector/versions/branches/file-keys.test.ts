import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { moveFileKey } from '@/app/forevector/versions/app/file-keys'
import { branchesOf } from '@/app/forevector/versions/model'

import { fresh } from './harness'
import { task, work } from './seed'

const HANDLE_KEY = 'file:0b7e3a52-1c2d-4e5f-8a9b-0c1d2e3f4a5b'

describe('a file’s older key', () => {
  test('moves its tasks, branches and archive mark to the file’s key, leaving others alone', async () => {
    const w = work()
    const old = 'recovery:tab-1'
    const made = await task(w, 'Darker hero', { fileKey: old, label: 'Onboarding' })
    const other = await task(w, 'Other file', { fileKey: 'file:/elsewhere.fig', label: 'Else' })
    const branch = await w.store.createBranch({
      taskId: made.id,
      fileKey: old,
      name: 'darker-hero'
    })

    await w.store.setArchived([{ key: old, space: made.space }], true)

    await moveFileKey(w.store, old, HANDLE_KEY)

    const tasks = w.store.snapshot.value.tasks
    expect(expectDefined(tasks.get(made.id)).target).toEqual({
      fileKey: HANDLE_KEY,
      label: 'Onboarding'
    })
    expect(expectDefined(tasks.get(other.id)).target?.fileKey).toBe('file:/elsewhere.fig')
    expect(fresh(w, branch.id).fileKey).toBe(HANDLE_KEY)
    expect(branchesOf(w.store.snapshot.value).size).toBe(1)
    const files = w.store.snapshot.value.files
    expect(files.get(HANDLE_KEY)?.archived).not.toBeNull()
    expect(files.has(old)).toBe(false)
  })
})
