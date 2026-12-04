import { afterEach, describe, expect, test } from 'bun:test'

import { createMemoryRooms } from '@open-pencil/test-support/collab/memory-transport'

import { projectSpaceId } from '@/app/forevector/work/model'
import { createSyncedWorkStore, type SyncedWorkStore } from '@/app/forevector/work/store'

import { fakeWorkServer, project, SERVER_ID, until } from '#tests/helpers/work/server'

/*
 * Two members' devices syncing a project space peer to peer, over rooms in memory (the dev test
 * relay transport needs a browser and the dev server's config, so it does not run under bun).
 */

const LOGOS = projectSpaceId(SERVER_ID, 'project-logos')
const stores: SyncedWorkStore[] = []
afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()))
})

function webp(fill: number): Uint8Array {
  const bytes = new Uint8Array(48).fill(fill)
  bytes.set(new TextEncoder().encode('RIFF'), 0)
  bytes.set(new TextEncoder().encode('WEBP'), 8)
  return bytes
}

describe('a project space between two peers', () => {
  test('carries stages, tasks and previews live, with the server gone', async () => {
    const server = fakeWorkServer()
    const rooms = createMemoryRooms()
    const open = (user: string) => {
      const store = createSyncedWorkStore({
        device: `${user}-device`,
        persist: false,
        link: server.link(user, [project('Logos')]),
        user: () => user,
        joinRoom: (roomId) => rooms.join(roomId)
      })
      stores.push(store)
      return store
    }
    const ada = open('ada')
    const bo = open('bo')
    await Promise.all([ada.ready, bo.ready])
    // The server names the room; then it goes away and the peers carry on alone.
    await until(() => ada.peersIn(LOGOS).length === 1 && bo.peersIn(LOGOS).length === 1)
    server.setReachable(false)
    expect(ada.sync.value.spaces.find((space) => space.space === LOGOS)?.peers).toBe(1)

    const file = { key: 'doc-1', space: LOGOS }
    await ada.setStage([file], 'in-progress')
    await ada.setPreview(file, webp(3))
    await until(() => bo.snapshot.value.files.get('doc-1')?.stage?.id === 'in-progress')
    const hash = bo.snapshot.value.files.get('doc-1')?.previewHash ?? ''
    await until(() => bo.preview(hash) !== undefined)
    expect(bo.preview(hash)).toEqual(webp(3))

    const task = await bo.createTask({ space: LOGOS, title: 'Icons', description: 'Outline' })
    await until(() => ada.snapshot.value.tasks.has(task.id))
    // Both edit the description at once; the text merges.
    await Promise.all([
      ada.updateTask(task.id, { description: 'Bold outline' }),
      bo.updateTask(task.id, { description: 'Outline set' })
    ])
    await rooms.settle()
    await until(
      () =>
        ada.snapshot.value.tasks.get(task.id)?.description ===
        bo.snapshot.value.tasks.get(task.id)?.description
    )
    expect(ada.snapshot.value.tasks.get(task.id)?.description).toBe('Bold outline set')

    // The server's copy never held the preview's bytes.
    server.setReachable(true)
    await Promise.all([ada.refresh(), bo.refresh()])
    await until(() => server.space('project-logos').getMap('tasks').has(task.id))
    expect(server.space('project-logos').share.has('previews')).toBe(false)
  })
})
