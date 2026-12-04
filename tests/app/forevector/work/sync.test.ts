import { afterEach, describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'
import { createMemoryRooms } from '@open-pencil/test-support/collab/memory-transport'

import { projectSpaceId, RUNNER_GONE_MS } from '@/app/forevector/work/model'
import {
  createSyncedWorkStore,
  type SyncedWorkStore,
  type SyncedWorkStoreOptions
} from '@/app/forevector/work/store'

import {
  fakeWorkServer,
  project,
  SERVER_ID,
  until,
  type FakeWorkServer
} from '#tests/helpers/work/server'

const LOGOS = projectSpaceId(SERVER_ID, 'project-logos')
const stores: SyncedWorkStore[] = []
afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()))
})

function member(
  server: FakeWorkServer,
  user: string,
  options: Partial<SyncedWorkStoreOptions> = {}
): SyncedWorkStore {
  const store = createSyncedWorkStore({
    device: `${user}-device`,
    persist: false,
    link: server.link(user, [project('Logos')]),
    user: () => user,
    pushDebounceMs: 0,
    ...options
  })
  stores.push(store)
  return store
}

const doc = (key: string) => ({ key, space: LOGOS })

describe('two copies of a project space', () => {
  test('made offline, merge through the server once it answers', async () => {
    const server = fakeWorkServer({ now: () => 1_000 })
    server.setReachable(false)
    const ada = member(server, 'ada', { now: () => 1_000 })
    const bo = member(server, 'bo', { now: () => 1_000 })
    await Promise.all([ada.ready, bo.ready])
    await until(() => ada.sync.value.spaces.some((space) => space.server === 'unreachable'))

    // Both work offline: the same file staged two ways, and a task each.
    await ada.setStage([doc('doc-1')], 'done')
    await bo.setStage([doc('doc-1')], 'in-review')
    await bo.setStage([doc('doc-2')], 'in-progress')
    const icons = await ada.createTask({ space: LOGOS, title: 'Icons' })
    const poster = await bo.createTask({ space: LOGOS, title: 'Poster' })
    expect([icons.handle, poster.handle]).toEqual(['LOG-1', 'LOG-1'])

    server.setReachable(true)
    await ada.refresh()
    await bo.refresh()
    await ada.refresh()

    for (const store of [ada, bo]) {
      const { files, tasks } = store.snapshot.value
      expect(files.get('doc-2')?.stage?.id).toBe('in-progress')
      // One stage stands, the same on both; the history keeps both moves.
      expect(files.get('doc-1')?.stage?.id).toBe(
        expectDefined(ada.snapshot.value.files.get('doc-1')?.stage).id
      )
      expect(files.get('doc-1')?.moves).toHaveLength(2)
      // The task numbers clash; at read, each copy settles them the same way.
      const handles = [tasks.get(icons.id)?.handle, tasks.get(poster.id)?.handle]
      expect(handles.toSorted((a = '', b = '') => a.localeCompare(b))).toEqual(['LOG-1', 'LOG-2'])
      expect(handles).toEqual([
        ada.snapshot.value.tasks.get(icons.id)?.handle,
        ada.snapshot.value.tasks.get(poster.id)?.handle
      ])
    }
    // A new task numbers after both.
    const next = await bo.createTask({ space: LOGOS, title: 'Cards' })
    expect(next.handle).toBe('LOG-3')
    await until(() => server.space('project-logos').getMap('tasks').size === 3)
  })

  test('changes from the server arrive as remote changes', async () => {
    const server = fakeWorkServer()
    const ada = member(server, 'ada')
    const bo = member(server, 'bo')
    await Promise.all([ada.ready, bo.ready])
    const remote: boolean[] = []
    bo.subscribe((change) => {
      if (change.files.includes('doc-1')) remote.push(change.remote)
    })
    await ada.setStage([doc('doc-1')], 'done')
    await until(() => server.space('project-logos').getMap('fileStages').has('doc-1'))
    await bo.refresh()
    expect(bo.snapshot.value.files.get('doc-1')?.stage?.id).toBe('done')
    expect(remote).toEqual([true])
  })
})

describe('peers in a project space', () => {
  test('drop the sync data of a peer the admission seam turns away', async () => {
    const server = fakeWorkServer()
    const rooms = createMemoryRooms()
    const joinRoom = (roomId: string) => rooms.join(roomId)
    // Ada knows Vic is a viewer now; Vic still holds the room key from before.
    const ada = member(server, 'ada', {
      joinRoom,
      admits: (_projectId, presence) => presence?.user !== 'vic'
    })
    const vic = member(server, 'vic', { joinRoom, link: server.link('vic', [project('Logos')]) })
    await Promise.all([ada.ready, vic.ready])
    await until(() => ada.peersIn(LOGOS).length === 1 && vic.peersIn(LOGOS).length === 1)

    server.setReachable(false)
    await vic.setStage([doc('doc-1')], 'canceled')
    await ada.setStage([doc('doc-2')], 'done')
    await until(() => vic.snapshot.value.files.has('doc-2'))
    await rooms.settle()
    expect(ada.snapshot.value.files.has('doc-1')).toBe(false)
    expect(ada.peersIn(LOGOS)).toEqual([{ user: 'vic', device: 'vic-device' }])
  })
})

describe('taking a run its runner left', () => {
  async function leftRun(server: FakeWorkServer, options: Partial<SyncedWorkStoreOptions>) {
    let time = 1_000
    const now = () => time
    const ada = member(server, 'ada', { now, ...options })
    const bo = member(server, 'bo', { now, ...options })
    const cy = member(server, 'cy', { now, ...options })
    await Promise.all([ada.ready, bo.ready, cy.ready])
    const task = await ada.createTask({ space: LOGOS, title: 'Icons' })
    await ada.startRun(task.id, { profileId: 'design', label: 'Design agent' })
    await until(() => server.space('project-logos').getMap('tasks').has(task.id))
    await Promise.all([bo.refresh(), cy.refresh()])
    time += RUNNER_GONE_MS
    return { ada, bo, cy, task }
  }

  test('one teammate wins through the server', async () => {
    const server = fakeWorkServer({ now: () => 5_000 })
    const { bo, cy, task } = await leftRun(server, {})
    const outcomes = await Promise.all([bo.takeRun(task.id), cy.takeRun(task.id)])
    expect(outcomes.toSorted((a, b) => a.localeCompare(b))).toEqual(['lost', 'taken'])
    const winner = outcomes[0] === 'taken' ? bo : cy
    expect(winner.snapshot.value.tasks.get(task.id)?.agent?.runnerUser).toBe(winner.actor.user)
  })

  test('one teammate wins between peers while the server is out of reach', async () => {
    const server = fakeWorkServer()
    const rooms = createMemoryRooms()
    const { bo, cy, task } = await leftRun(server, {
      joinRoom: (roomId) => rooms.join(roomId),
      claimSettleMs: 50
    })
    await until(() => bo.peersIn(LOGOS).length === 2 && cy.peersIn(LOGOS).length === 2)
    server.setReachable(false)
    const outcomes = await Promise.all([bo.takeRun(task.id), cy.takeRun(task.id)])
    // Both claimed at once: the lower user id wins on every copy.
    expect(outcomes).toEqual(['taken', 'lost'])
    await until(() => cy.snapshot.value.tasks.get(task.id)?.agent?.runnerUser === 'bo')
    expect(bo.snapshot.value.tasks.get(task.id)?.activity.at(-1)).toMatchObject({
      kind: 'taken',
      from: 'ada',
      by: 'bo'
    })
  })
})
