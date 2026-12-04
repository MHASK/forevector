import { describe, expect, test } from 'bun:test'

import { computed } from 'vue'

import { expectDefined } from '@open-pencil/test-support/assert'

import { createMemoryWorkStore, DEVICE_SPACE_INFO } from '@/app/forevector/work/memory'
import {
  DEVICE_SPACE,
  RUN_SUMMARY_MAX,
  RUNNER_GONE_MS,
  STAGE_MOVES_KEPT,
  TASK_EVENTS_KEPT,
  projectSpaceId,
  stageOf
} from '@/app/forevector/work/model'
import type { Space, WorkChange } from '@/app/forevector/work/types'

const PROJECT: Space = {
  id: projectSpaceId('server', 'brand'),
  kind: 'project',
  serverId: 'server',
  projectId: 'brand',
  key: 'BRD'
}

function clock(start = 1_000_000) {
  let at = start
  return {
    now: () => at,
    advance(ms: number) {
      at += ms
    }
  }
}

function store(user = 'ada', time = clock()) {
  return createMemoryWorkStore({
    actor: { user, device: `${user}-laptop` },
    spaces: [DEVICE_SPACE_INFO, PROJECT],
    now: time.now
  })
}

describe('a file in the memory store', () => {
  test('is in Backlog until someone moves it', () => {
    const work = store()
    expect(stageOf(work.snapshot.value.files.get('file:/a.fig'))).toBe('backlog')
  })

  test('moves between stages with who moved it, and keeps each move', async () => {
    const work = store()
    const file = { key: 'file:/a.fig', space: DEVICE_SPACE }
    await work.setStage([file], 'in-progress')
    await work.setStage([file], 'in-review')
    const entry = expectDefined(work.snapshot.value.files.get(file.key))
    expect(stageOf(entry)).toBe('in-review')
    expect(entry.stage?.by).toBe('ada')
    expect(entry.moves.map((move) => [move.from, move.to])).toEqual([
      ['backlog', 'in-progress'],
      ['in-progress', 'in-review']
    ])
  })

  test('keeps only its newest stage moves', async () => {
    const work = store()
    const file = { key: 'doc-1', space: PROJECT.id }
    for (let round = 0; round < STAGE_MOVES_KEPT; round++) {
      await work.setStage([file], 'in-progress')
      await work.setStage([file], 'done')
    }
    const entry = expectDefined(work.snapshot.value.files.get(file.key))
    expect(entry.moves).toHaveLength(STAGE_MOVES_KEPT)
    expect(entry.moves.at(-1)?.to).toBe('done')
  })

  test('is archived and restored', async () => {
    const work = store()
    const file = { key: 'doc-1', space: PROJECT.id }
    await work.setArchived([file], true)
    expect(work.snapshot.value.files.get(file.key)?.archived?.by).toBe('ada')
    await work.setArchived([file], false)
    expect(work.snapshot.value.files.get(file.key)?.archived).toBeNull()
  })

  test('moves to another space with its stage, listed once where it went', async () => {
    const work = store()
    const file = { key: 'doc-1', space: DEVICE_SPACE }
    await work.setStage([file], 'done')
    await work.moveFiles([file], PROJECT.id)
    const entry = expectDefined(work.snapshot.value.files.get(file.key))
    expect(entry.space).toBe(PROJECT.id)
    expect(stageOf(entry)).toBe('done')
    expect([...work.snapshot.value.files.values()].filter((e) => e.key === file.key)).toHaveLength(
      1
    )
  })

  test('shows its newest preview', async () => {
    const work = store()
    const file = { key: 'doc-1', space: PROJECT.id }
    await work.setPreview(file, new Uint8Array([1, 2, 3]))
    await work.setPreview(file, new Uint8Array([4, 5]))
    const hash = expectDefined(work.snapshot.value.files.get(file.key)?.previewHash ?? undefined)
    expect([...expectDefined(work.preview(hash))]).toEqual([4, 5])
  })

  test('cannot be written to a space this device does not hold', async () => {
    const work = store()
    await expect(work.setStage([{ key: 'doc-1', space: 'project:x:y' }], 'done')).rejects.toThrow()
  })
})

describe('the snapshot', () => {
  test('is followed by a computed over it', async () => {
    const work = store()
    const done = computed(
      () => [...work.snapshot.value.files.values()].filter((e) => stageOf(e) === 'done').length
    )
    expect(done.value).toBe(0)
    await work.setStage([{ key: 'doc-1', space: PROJECT.id }], 'done')
    expect(done.value).toBe(1)
  })

  test('tells subscribers what changed, until they leave', async () => {
    const work = store()
    const changes: WorkChange[] = []
    const leave = work.subscribe((change) => changes.push(change))
    const task = await work.createTask({ space: PROJECT.id, title: 'Logo' })
    leave()
    await work.updateTask(task.id, { title: 'Logo, again' })
    expect(changes).toHaveLength(1)
    expect(changes[0]?.tasks).toEqual([task.id])
    expect(changes[0]?.remote).toBe(false)
  })
})

describe('a task', () => {
  test('is numbered in its space and named by its space key', async () => {
    const work = store()
    const first = await work.createTask({ space: PROJECT.id, title: 'One' })
    const second = await work.createTask({ space: PROJECT.id, title: 'Two' })
    const local = await work.createTask({ space: DEVICE_SPACE, title: 'Mine' })
    expect([first.seq, second.seq, local.seq]).toEqual([1, 2, 1])
    expect(second.handle).toBe(`${PROJECT.key}-2`)
    expect(first.status).toBe('backlog')
    expect(first.createdBy).toBe('ada')
  })

  test('records status, priority and assignee changes in its history', async () => {
    const work = store()
    const task = await work.createTask({ space: PROJECT.id, title: 'Hero' })
    await work.updateTask(task.id, { status: 'in_review', priority: 3, assignees: ['bo'] })
    const kinds = expectDefined(work.snapshot.value.tasks.get(task.id)).activity.map((e) => e.kind)
    expect(kinds).toEqual(['created', 'status', 'priority', 'assignees'])
  })

  test('keeps only its newest history', async () => {
    const work = store()
    const task = await work.createTask({ space: PROJECT.id, title: 'Busy' })
    for (let round = 0; round < TASK_EVENTS_KEPT; round++) {
      await work.updateTask(task.id, { priority: round % 2 === 0 ? 1 : 2 })
    }
    const activity = expectDefined(work.snapshot.value.tasks.get(task.id)).activity
    expect(activity).toHaveLength(TASK_EVENTS_KEPT)
    expect(activity[0]?.kind).toBe('priority')
  })

  test('is archived, never deleted', async () => {
    const work = store()
    const task = await work.createTask({ space: PROJECT.id, title: 'Old' })
    await work.setTasksArchived([task.id], true)
    expect(work.snapshot.value.tasks.get(task.id)?.archived?.by).toBe('ada')
  })
})

describe('an agent run', () => {
  test('starts queued on this device, moving the task to In progress', async () => {
    const work = store()
    const task = await work.createTask({ space: PROJECT.id, title: 'Icons' })
    const run = await work.startRun(task.id, { profileId: 'design', label: 'Design agent' })
    const started = expectDefined(work.snapshot.value.tasks.get(task.id))
    expect(run.state).toBe('queued')
    expect(started.status).toBe('in_progress')
    expect(started.agent).toMatchObject({ runnerUser: 'ada', runnerDevice: 'ada-laptop' })
  })

  test('keeps its summary within bounds', async () => {
    const work = store()
    const task = await work.createTask({ space: PROJECT.id, title: 'Icons' })
    await work.startRun(task.id, { profileId: 'design', label: 'Design agent' })
    await work.updateRun(task.id, { state: 'finished', summary: 'x'.repeat(RUN_SUMMARY_MAX + 50) })
    const run = expectDefined(work.snapshot.value.tasks.get(task.id)?.run ?? undefined)
    expect(run.state).toBe('finished')
    expect(run.summary).toHaveLength(RUN_SUMMARY_MAX)
  })

  test('cannot be taken while its runner is still there', async () => {
    const time = clock()
    const ada = store('ada', time)
    const bo = ada.as({ user: 'bo', device: 'bo-desk' })
    const task = await ada.createTask({ space: PROJECT.id, title: 'Icons' })
    await ada.startRun(task.id, { profileId: 'design', label: 'Design agent' })
    time.advance(RUNNER_GONE_MS / 2)
    await ada.heartbeat(task.id)
    time.advance(RUNNER_GONE_MS / 2)
    expect(await bo.takeRun(task.id)).toBe('lost')
    expect(ada.snapshot.value.tasks.get(task.id)?.agent?.runnerUser).toBe('ada')
  })

  test('is taken by the first teammate once its runner goes quiet', async () => {
    const time = clock()
    const ada = store('ada', time)
    const bo = ada.as({ user: 'bo', device: 'bo-desk' })
    const cy = ada.as({ user: 'cy', device: 'cy-phone' })
    const task = await ada.createTask({ space: PROJECT.id, title: 'Icons' })
    await ada.startRun(task.id, { profileId: 'design', label: 'Design agent' })
    time.advance(RUNNER_GONE_MS)
    expect(await bo.takeRun(task.id)).toBe('taken')
    expect(await cy.takeRun(task.id)).toBe('lost')
    const taken = expectDefined(ada.snapshot.value.tasks.get(task.id))
    expect(taken.agent).toMatchObject({ runnerUser: 'bo', runnerDevice: 'bo-desk' })
    expect(taken.activity.at(-1)).toMatchObject({ kind: 'taken', from: 'ada', by: 'bo' })
  })

  test('is free to take at once when its runner passes it on', async () => {
    const ada = store('ada')
    const bo = ada.as({ user: 'bo', device: 'bo-desk' })
    const task = await ada.createTask({ space: PROJECT.id, title: 'Icons' })
    await ada.startRun(task.id, { profileId: 'design', label: 'Design agent' })
    await ada.passRun(task.id)
    expect(await bo.takeRun(task.id)).toBe('taken')
  })

  test('reaches a teammate as a remote change', async () => {
    const ada = store('ada')
    const bo = ada.as({ user: 'bo', device: 'bo-desk' })
    const seen: WorkChange[] = []
    bo.subscribe((change) => seen.push(change))
    await ada.createTask({ space: PROJECT.id, title: 'Icons' })
    expect(seen.map((change) => change.remote)).toEqual([true])
  })
})
