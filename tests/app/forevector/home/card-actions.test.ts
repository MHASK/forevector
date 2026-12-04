import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import * as v from 'valibot'

import {
  cloudFileArchive,
  copyName,
  duplicateStoredDocument,
  renameStoredDocument
} from '@/app/forevector/home/card-actions'
import { DEVICE_SPACE, projectSpaceId } from '@/app/forevector/work/model'
import { fileRecordSchema } from '@/app/forevector/work/schema'
import type { FileEntry, Space, WorkSnapshot } from '@/app/forevector/work/types'
import {
  resetStorageProviderRegistryForTests,
  StorageProviderRegistry,
  type StorageAdapter,
  type StorageLocation
} from '@/app/integrations/storage'
import { createMemoryLocalCanvasStore, type LocalCanvasStore } from '@/app/storage/local-store'
import { resetLocalCanvasStoreForTests } from '@/app/storage/local-store/store'
import { onStorageWorkspaceEvent } from '@/app/storage/workspace/events'

const location: StorageLocation = { providerId: 'test-bucket', profileId: 'default' }
const STAMP = { by: 'me', at: 1 }

function bucket() {
  const documents = new Map<string, { bytes: Uint8Array; revision: string; name: string }>()
  const writes: { id: string; base: string | null; name: string }[] = []
  let counter = 0
  const adapter: StorageAdapter = {
    async testConnection() {
      return { ok: true, message: '' }
    },
    async listDocuments() {
      return [...documents].map(([id, document]) => ({ id, name: document.name, updatedAt: '' }))
    },
    async getDocument(id) {
      const document = documents.get(id)
      if (!document) throw new Error('missing')
      return { bytes: document.bytes, revision: document.revision }
    },
    async putDocument(id, bytes, metadata, _progress, options) {
      const base = options?.baseRevision ?? null
      const current = documents.get(id)
      if (current && current.revision !== base) throw new Error('conflict')
      writes.push({ id, base, name: metadata.name })
      counter += 1
      documents.set(id, { bytes, revision: `r${counter}`, name: metadata.name })
      return { revision: `r${counter}` }
    },
    async deleteDocument(id) {
      documents.delete(id)
    },
    async getUsage() {
      return { bytesUsed: 0, objectCount: 0, documentCount: documents.size }
    }
  }
  return { adapter, documents, writes }
}

let provider: ReturnType<typeof bucket>
let local: LocalCanvasStore

beforeEach(() => {
  provider = bucket()
  local = createMemoryLocalCanvasStore()
  resetLocalCanvasStoreForTests(local)
  resetStorageProviderRegistryForTests(
    new StorageProviderRegistry([
      {
        id: location.providerId,
        label: 'Test bucket',
        description: '',
        preferenceFields: [],
        credentialFields: [],
        createAdapter: () => provider.adapter
      }
    ])
  )
  provider.documents.set('doc-1', {
    bytes: new Uint8Array([1, 2, 3]),
    revision: 'r0',
    name: 'Site'
  })
})

afterEach(() => {
  resetLocalCanvasStoreForTests()
  resetStorageProviderRegistryForTests()
})

describe('a copy’s name', () => {
  const template = ({ name }: { name: string }) => `${name} copy`
  test('is "<name> copy", numbered when a file here has it', () => {
    expect(copyName('Site', template, ['Site'])).toBe('Site copy')
    expect(copyName('Site', template, ['Site', 'Site copy'])).toBe('Site copy (1)')
  })
})

describe('renaming a stored file that is not open', () => {
  test('writes it again under the new name, at the revision it was read at', async () => {
    const events: string[] = []
    const stop = onStorageWorkspaceEvent((event) =>
      events.push(`${event.kind}:${event.documentId}`)
    )
    await renameStoredDocument({ id: 'doc-1', name: 'Site' }, location, '  Marketing site ')
    stop()
    expect(provider.writes).toEqual([{ id: 'doc-1', base: 'r0', name: 'Marketing site' }])
    expect(provider.documents.get('doc-1')?.bytes).toEqual(new Uint8Array([1, 2, 3]))
    expect(events).toEqual(['changed:doc-1'])
  })

  test('leaves it alone for an empty or unchanged name', async () => {
    await renameStoredDocument({ id: 'doc-1', name: 'Site' }, location, '   ')
    await renameStoredDocument({ id: 'doc-1', name: 'Site' }, location, 'Site')
    expect(provider.writes).toEqual([])
  })

  test("names this device's copy too, with the revision the write made", async () => {
    await local.upsertIndexMeta({
      id: 'doc-1',
      providerId: location.providerId,
      profileId: 'default',
      name: 'Site',
      updatedAt: '',
      syncStatus: 'synced',
      lastSyncedAt: '',
      lastSyncError: null,
      remoteRevision: 'r0'
    })
    await renameStoredDocument({ id: 'doc-1', name: 'Site' }, location, 'Shop')
    const meta = await local.getMeta('doc-1')
    expect(meta?.name).toBe('Shop')
    expect(meta?.remoteRevision).toBe('r1')
  })
})

describe('duplicating a stored file', () => {
  test('writes its bytes under a new id and the copy’s name, leaving the original', async () => {
    await duplicateStoredDocument({ id: 'doc-1' }, location, 'Site copy')
    expect(provider.documents.size).toBe(2)
    const [id, copy] = [...provider.documents].find(([key]) => key !== 'doc-1') ?? []
    expect(id).toBeString()
    expect(copy?.name).toBe('Site copy')
    expect(copy?.bytes).toEqual(new Uint8Array([1, 2, 3]))
    expect(provider.documents.get('doc-1')?.name).toBe('Site')
  })
})

describe('a Cloud file’s archive mark', () => {
  const space = (role?: Space['role']): Space => ({
    id: DEVICE_SPACE,
    kind: 'device',
    serverId: null,
    projectId: null,
    key: 'DEV',
    role
  })
  const snapshot = (files: [string, FileEntry][], spaces: Space[]): WorkSnapshot => ({
    files: new Map(files),
    spaces: new Map(spaces.map((entry) => [entry.id, entry])),
    tasks: new Map()
  })

  test('is kept under its project’s space, or this device’s for a draft', () => {
    const empty = snapshot([], [])
    expect(cloudFileArchive(empty, 'server', 'doc', 'project').ref).toEqual({
      key: 'doc',
      space: projectSpaceId('server', 'project')
    })
    expect(cloudFileArchive(empty, 'server', 'doc', null).ref).toEqual({
      key: 'doc',
      space: DEVICE_SPACE
    })
  })

  test('reads where the store already holds it, and whether the person may change it', () => {
    const entry = v.parse(fileRecordSchema, { archived: STAMP })
    const files: [string, FileEntry][] = [['doc', { ...entry, key: 'doc', space: DEVICE_SPACE }]]
    const mark = cloudFileArchive(snapshot(files, [space()]), 'server', 'doc', 'project')
    expect(mark).toEqual({
      ref: { key: 'doc', space: DEVICE_SPACE },
      archived: true,
      archivable: true
    })
    expect(
      cloudFileArchive(snapshot(files, [space('viewer')]), 'server', 'doc', 'project').archivable
    ).toBe(false)
  })
})
