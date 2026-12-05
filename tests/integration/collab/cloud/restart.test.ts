import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import { fetchStub } from '@onnich/test-support/fetch'

import { restartCloudRoom } from '@/app/cloud/rooms/live'
import { addCloudServer, cloudServers, removeCloudServer } from '@/app/cloud/servers/store'
import { refreshCloudConnection } from '@/app/cloud/sessions/connection'
import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/sessions/token'
import { getLocalCanvasStore } from '@/app/storage/local-store'

import { cloudDiscoveryFixture } from '#tests/helpers/cloud/discovery'
import { openedCopies, openRoom, runCleanups, startRelay, until } from '#tests/helpers/collab/cloud'

const ORIGIN = 'https://restart.example.com'
const WORKSPACE = '0b5a4e0a-2d1c-4d6e-9f1a-6b2c3d4e5f60'
const DOCUMENT = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f'
/** The revision this device downloaded, and the one a restore makes. */
const SHOWN = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const RESTORED = '9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a'
const FILE = `https://objects.restart.example.com/${DOCUMENT}`

/** What the server answers, and what the tab asked of it. */
let current = SHOWN
let requests: string[] = []

beforeEach(() => {
  current = SHOWN
  requests = []
  spyOn(globalThis, 'fetch').mockImplementation(
    fetchStub(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      requests.push(url.origin === ORIGIN ? url.pathname : url.href)
      // Onnich's names.
      if (url.pathname === '/.well-known/tomadora') {
        return Response.json(cloudDiscoveryFixture(ORIGIN))
      }
      if (url.pathname === '/api/account/status') {
        return Response.json({
          user: { userId: 'user-1', email: 'ada@example.com', name: 'Ada' },
          state: 'active'
        })
      }
      if (url.pathname === '/api/workspaces') return Response.json({ workspaces: [] })
      if (url.pathname === `/api/documents/${DOCUMENT}`) return Response.json(download())
      // The new room refuses the tab, which ends the restart once it asks.
      if (url.pathname === `/api/documents/${DOCUMENT}/collaboration-ticket`) {
        return Response.json({ error: { code: 'forbidden' } }, { status: 403 })
      }
      return Response.json({ error: { code: 'not_found' } }, { status: 404 })
    })
  )
})

afterEach(async () => {
  await runCleanups()
  for (const server of cloudServers.value) removeCloudServer(server.id)
})

/** The stored file as the server's download names it: its latest revision is `current`. */
function download() {
  return {
    document: {
      document: {
        id: DOCUMENT,
        workspaceId: WORKSPACE,
        name: 'Doc',
        currentRevisionId: current,
        version: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z'
      },
      revisionId: current,
      byteSize: 10,
      checksum: 'n4bQgYhMfWWaL+qgxVrQFaO/TxsrC4Is0V1sFbDwCgg=',
      contentType: 'application/octet-stream',
      download: { url: FILE, method: 'GET', headers: {}, expiresAt: '2030-01-01T00:00:00.000Z' },
      images: []
    }
  }
}

/** A tab showing the Cloud document as this device downloaded it, in its protocol 1 room. */
async function cloudTabInRoom() {
  const server = await addCloudServer({ kind: 'self-hosted', url: ORIGIN })
  await refreshCloudConnection(server)
  const [store] = await openedCopies(1)
  if (!store) throw new Error('Expected a tab')
  const binding = {
    providerId: CLOUD_STORAGE_PROVIDER_ID,
    profileId: server.id,
    containerId: WORKSPACE,
    documentId: DOCUMENT
  }
  store.setStorageDocumentSource(binding, 'Doc')
  await getLocalCanvasStore().writeCanvas({
    ...binding,
    id: DOCUMENT,
    name: 'Doc',
    figBytes: new Uint8Array([1]),
    syncStatus: 'synced',
    remoteRevision: SHOWN
  })
  const room = openRoom(await startRelay(), store, { documentId: DOCUMENT, name: 'Ada' })
  await until(() => room.session.status.value === 'alone')
  return store
}

describe('Cloud document rooms, restarting', () => {
  test('a tab that shows the stored revision joins again without opening the file anew', async () => {
    const store = await cloudTabInRoom()
    const shown = store.graph
    await restartCloudRoom(store).catch(() => undefined)
    expect(store.graph).toBe(shown)
    expect(requests).toContain(`/api/documents/${DOCUMENT}/collaboration-ticket`)
    expect(requests).not.toContain(FILE)
  })

  test('a tab whose document was restored meanwhile opens the restored file', async () => {
    const store = await cloudTabInRoom()
    current = RESTORED
    await restartCloudRoom(store).catch(() => undefined)
    expect(requests).toContain(FILE)
  })
})
