import { afterEach, describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import {
  DEVICE_SPACE,
  projectSpaceId,
  RUN_SUMMARY_MAX,
  RUNNER_GONE_MS,
  STAGE_MOVES_KEPT,
  TASK_EVENTS_KEPT
} from '@/app/forevector/work/model'
import { PREVIEW_MAX_BYTES } from '@/app/forevector/work/space/previews'
import { createSyncedWorkStore, type SyncedWorkStore } from '@/app/forevector/work/store'
import type { WorkChange } from '@/app/forevector/work/types'

import { fakeWorkServer, project, SERVER_ID, until } from '#tests/helpers/work/server'

const stores: SyncedWorkStore[] = []
afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()))
})

function clock(start = 1_000) {
  let time = start
  return {
    now: () => time,
    advance(ms: number) {
      time += ms
    }
  }
}

function deviceStore(now = clock().now) {
  const store = createSyncedWorkStore({ device: 'laptop', persist: false, now })
  stores.push(store)
  return store
}

/** A WebP header and `size` bytes in all. */
function webp(size = 64, fill = 1): Uint8Array {
  const bytes = new Uint8Array(size).fill(fill)
  bytes.set(new TextEncoder().encode('RIFF'), 0)
  bytes.set(new TextEncoder().encode('WEBP'), 8)
  return bytes
}

const file = (key: string, space = DEVICE_SPACE) => ({ key, space })

describe('the synced work store on this device alone', () => {
  test('holds the device space, signed out', async () => {
    const store = deviceStore()
    await store.ready
    expect([...store.snapshot.value.spaces.values()]).toEqual([
      { id: DEVICE_SPACE, kind: 'device', serverId: null, projectId: null, key: 'ME' }
    ])
    expect(store.actor.user).toBe('local')
    expect(store.sync.value.spaces).toEqual([{ space: DEVICE_SPACE, server: 'off', peers: 0 }])
  })

  test('sets a stage with its history, keeping the newest moves', async () => {
    const time = clock()
    const store = deviceStore(time.now)
    const changes: WorkChange[] = []
    store.subscribe((change) => changes.push(change))
    await store.setStage([file('doc-1'), file('doc-2')], 'in-review')
    const entry = expectDefined(store.snapshot.value.files.get('doc-1'))
    expect(entry.stage).toEqual({ id: 'in-review', by: 'local', at: 1_000 })
    expect(entry.moves).toEqual([{ from: 'backlog', to: 'in-review', by: 'local', at: 1_000 }])
    expect(changes.at(-1)).toMatchObject({ files: ['doc-1', 'doc-2'], remote: false })

    // Setting the stage it is in records nothing.
    await store.setStage([file('doc-1')], 'in-review')
    expect(store.snapshot.value.files.get('doc-1')?.moves).toHaveLength(1)

    for (let move = 0; move < STAGE_MOVES_KEPT + 5; move++) {
      time.advance(1)
      await store.setStage([file('doc-1')], move % 2 ? 'done' : 'in-progress')
    }
    const moves = expectDefined(store.snapshot.value.files.get('doc-1')).moves
    expect(moves).toHaveLength(STAGE_MOVES_KEPT)
    expect(moves.at(-1)?.at).toBe(time.now())
  })

  test('archives and restores files and tasks', async () => {
    const store = deviceStore()
    await store.setArchived([file('doc-1')], true)
    expect(store.snapshot.value.files.get('doc-1')?.archived).toEqual({ by: 'local', at: 1_000 })
    await store.setArchived([file('doc-1')], false)
    expect(store.snapshot.value.files.get('doc-1')?.archived).toBeNull()

    const task = await store.createTask({ space: DEVICE_SPACE, title: 'Icons' })
    await store.setTasksArchived([task.id], true)
    const archived = expectDefined(store.snapshot.value.tasks.get(task.id))
    expect(archived.archived).toEqual({ by: 'local', at: 1_000 })
    expect(archived.activity.at(-1)).toMatchObject({ kind: 'archived', archived: true })
  })

  test('makes and changes tasks, with their history', async () => {
    const store = deviceStore()
    const first = await store.createTask({ space: DEVICE_SPACE, title: 'Icons' })
    const second = await store.createTask({
      space: DEVICE_SPACE,
      title: 'Poster',
      description: 'A2',
      assignees: ['ada', 'ada']
    })
    expect([first.handle, second.handle]).toEqual(['ME-1', 'ME-2'])
    expect(second.assignees).toEqual(['ada'])
    await store.updateTask(second.id, {
      description: 'A2, landscape',
      status: 'in_review',
      priority: 2,
      assignees: ['bo'],
      target: { fileKey: 'doc-1', label: 'Poster' }
    })
    const task = expectDefined(store.snapshot.value.tasks.get(second.id))
    expect(task).toMatchObject({
      description: 'A2, landscape',
      status: 'in_review',
      priority: 2,
      assignees: ['bo']
    })
    expect(task.activity.map((event) => event.kind)).toEqual([
      'created',
      'status',
      'priority',
      'assignees',
      'target'
    ])
    await expect(store.updateTask('missing', { title: 'x' })).rejects.toThrow('No task')
    await expect(store.createTask({ space: 'nowhere', title: 'x' })).rejects.toThrow('no space')
  })

  test('keeps a task’s newest history and a short summary', async () => {
    const store = deviceStore()
    const task = await store.createTask({ space: DEVICE_SPACE, title: 'Icons' })
    for (let change = 0; change < TASK_EVENTS_KEPT + 10; change++) {
      await store.updateTask(task.id, { priority: change % 2 ? 1 : 2 })
    }
    expect(store.snapshot.value.tasks.get(task.id)?.activity).toHaveLength(TASK_EVENTS_KEPT)
    await store.startRun(task.id, { profileId: 'design', label: 'Design agent' })
    await store.updateRun(task.id, { summary: 'x'.repeat(RUN_SUMMARY_MAX + 50) })
    expect(store.snapshot.value.tasks.get(task.id)?.run?.summary).toHaveLength(RUN_SUMMARY_MAX)
  })

  test('keeps each file’s newest preview, a small WebP only', async () => {
    const store = deviceStore()
    await expect(store.setPreview(file('doc-1'), new Uint8Array(64))).rejects.toThrow('WebP')
    await expect(store.setPreview(file('doc-1'), webp(PREVIEW_MAX_BYTES + 1))).rejects.toThrow(
      'WebP'
    )
    await store.setPreview(file('doc-1'), webp(64, 1))
    const first = expectDefined(store.snapshot.value.files.get('doc-1')?.previewHash)
    expect(store.preview(first)).toEqual(webp(64, 1))
    await store.setPreview(file('doc-1'), webp(64, 2))
    const second = expectDefined(store.snapshot.value.files.get('doc-1')?.previewHash)
    expect(second).not.toBe(first)
    expect(store.preview(first)).toBeUndefined()
    expect(store.preview(second)).toEqual(webp(64, 2))
  })

  test('runs an agent and takes the run once its runner is gone', async () => {
    const time = clock()
    const store = deviceStore(time.now)
    const task = await store.createTask({ space: DEVICE_SPACE, title: 'Icons' })
    const run = await store.startRun(task.id, { profileId: 'design', label: 'Design agent' })
    expect(store.snapshot.value.tasks.get(task.id)).toMatchObject({
      status: 'in_progress',
      agent: { runnerUser: 'local', runnerDevice: 'laptop' },
      run: { id: run.id, state: 'queued' }
    })
    // Its own runner takes it at once.
    expect(await store.takeRun(task.id)).toBe('taken')
    await store.heartbeat(task.id)
    await store.passRun(task.id)
    expect(store.snapshot.value.tasks.get(task.id)?.run?.passed).toEqual({ by: 'local', at: 1_000 })
  })
})

describe('project spaces', () => {
  test('come with the projects of the person signed in, and move files between spaces', async () => {
    const server = fakeWorkServer()
    const link = server.link('ada', [project('Logos'), project('Brand kit', 'viewer')])
    server.setRole('ada', 'editor')
    const store = createSyncedWorkStore({
      device: 'laptop',
      persist: false,
      link,
      user: () => 'ada',
      pushDebounceMs: 0
    })
    stores.push(store)
    await store.ready
    const logos = projectSpaceId(SERVER_ID, 'project-logos')
    expect(store.snapshot.value.spaces.get(logos)).toMatchObject({ key: 'LOG', role: 'editor' })

    await store.setPreview(file('doc-1'), webp())
    await store.setStage([file('doc-1')], 'done')
    await store.moveFiles([file('doc-1')], logos)
    const moved = expectDefined(store.snapshot.value.files.get('doc-1'))
    expect(moved).toMatchObject({ space: logos, stage: { id: 'done' }, movedTo: null })
    expect(store.preview(expectDefined(moved.previewHash))).toEqual(webp())

    // The move reaches the server's copy, without the preview's bytes.
    await until(() => server.space('project-logos').getMap('fileStages').has('doc-1'))
    expect(server.space('project-logos').share.has('previews')).toBe(false)

    // Signed out, only the device space is left.
    link.session.value = null
    await until(() => store.snapshot.value.spaces.size === 1)
    expect(store.snapshot.value.files.get('doc-1')).toBeUndefined()
  })

  test('a viewer reads a project space and may not change it', async () => {
    const server = fakeWorkServer()
    server.setRole('vic', 'viewer')
    const store = createSyncedWorkStore({
      device: 'phone',
      persist: false,
      link: server.link('vic', [project('Logos', 'viewer')]),
      user: () => 'vic'
    })
    stores.push(store)
    await store.ready
    const logos = projectSpaceId(SERVER_ID, 'project-logos')
    await until(() => store.sync.value.spaces.some((space) => space.server === 'synced'))
    await expect(store.setStage([file('doc-1', logos)], 'done')).rejects.toThrow('viewer')
    await expect(store.createTask({ space: logos, title: 'x' })).rejects.toThrow('viewer')
  })

  test('a run left for two minutes can be taken', async () => {
    const time = clock()
    const server = fakeWorkServer({ now: time.now })
    const logos = projectSpaceId(SERVER_ID, 'project-logos')
    const make = (user: string, device: string) => {
      const store = createSyncedWorkStore({
        device,
        persist: false,
        link: server.link(user, [project('Logos')]),
        user: () => user,
        now: time.now,
        pushDebounceMs: 0
      })
      stores.push(store)
      return store
    }
    const ada = make('ada', 'ada-mac')
    const bo = make('bo', 'bo-pc')
    await Promise.all([ada.ready, bo.ready])
    const task = await ada.createTask({ space: logos, title: 'Icons' })
    await ada.startRun(task.id, { profileId: 'design', label: 'Design agent' })
    await until(() => server.space('project-logos').getMap('tasks').has(task.id))
    await bo.refresh()
    expect(await bo.takeRun(task.id)).toBe('lost')
    time.advance(RUNNER_GONE_MS)
    expect(await bo.takeRun(task.id)).toBe('taken')
    expect(bo.snapshot.value.tasks.get(task.id)?.agent).toMatchObject({ runnerUser: 'bo' })
  })
})
