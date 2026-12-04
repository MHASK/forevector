import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import {
  homeRowActions,
  homeRowEditableName,
  renameHomeRow
} from '@/app/forevector/home/row-actions'
import type { HomeFileSource, HomeListRow } from '@/app/home/files/sources'
import {
  resetStorageProviderRegistryForTests,
  StorageProviderRegistry,
  type StorageAdapter
} from '@/app/integrations/storage'
import { recentDocuments } from '@/app/recent-files'
import { createMemoryLocalCanvasStore } from '@/app/storage/local-store'
import { resetLocalCanvasStoreForTests } from '@/app/storage/local-store/store'

function row(source: HomeFileSource, name = 'Checkout'): HomeListRow {
  return {
    id: 'row',
    name,
    ref: null,
    project: { id: 'device', name: 'Drafts' },
    ownerId: null,
    createdAt: null,
    activeAt: 0,
    summary: null,
    archived: false,
    source
  }
}

function cloud(
  document: Partial<{ kind: string }>,
  file: Partial<{ editable: boolean; shared: boolean }>
) {
  return row({
    kind: 'cloud',
    file: {
      document: {
        id: 'doc',
        name: 'Checkout',
        kind: 'design',
        updatedAt: '',
        createdAt: '',
        currentRevisionId: 'r1',
        ...document
      },
      workspaceId: 'w',
      workspaceName: 'Team',
      projectName: null,
      ownerId: null,
      shared: false,
      editable: true,
      ...file
    }
  } as HomeFileSource)
}

const local = row({
  kind: 'recent',
  document: {
    id: 'local:/w/Checkout.fig',
    kind: 'local',
    path: '/w/Checkout.fig',
    name: 'Checkout.fig',
    updatedAt: ''
  }
})
const web = { serverId: 's', desktop: false }
const app = { serverId: 's', desktop: true }

describe('what a Home row’s menu carries out', () => {
  test('a Cloud file: all its items, as far as the person may change it', () => {
    expect(homeRowActions(cloud({}, {}), web)).toEqual([
      'copy-link',
      'open-in-new-tab',
      'rename',
      'duplicate'
    ])
    expect(homeRowActions(cloud({}, { shared: true }), web)).toEqual([
      'copy-link',
      'open-in-new-tab',
      'rename'
    ])
    expect(homeRowActions(cloud({}, { editable: false }), web)).toEqual([
      'copy-link',
      'open-in-new-tab'
    ])
    expect(homeRowActions(cloud({ kind: 'canvas' }, {}), web)).toEqual([
      'copy-link',
      'rename',
      'duplicate'
    ])
  })

  test('a file on this device: renamed and copied only by the desktop app', () => {
    expect(homeRowActions(local, app)).toEqual(['open-in-new-tab', 'rename', 'duplicate'])
    expect(homeRowActions(local, web)).toEqual(['open-in-new-tab'])
  })

  test('a browser handle, an unsaved copy and a canvas project carry out none', () => {
    const handle = row({
      kind: 'handle',
      file: { id: 'h', name: 'A', viewedAt: '' }
    } as HomeFileSource)
    const unsaved = row({ kind: 'unsaved', snapshot: { id: 'u' } } as HomeFileSource)
    const canvas = row({ kind: 'canvas', canvas: { id: 'c' } } as HomeFileSource)
    for (const listed of [handle, unsaved, canvas]) expect(homeRowActions(listed, app)).toEqual([])
  })

  test('Rename starts from a device file’s name without its extension', () => {
    expect(homeRowEditableName(local)).toBe('Checkout')
    expect(homeRowEditableName(cloud({}, {}))).toBe('Checkout')
  })
})

describe('renaming a stored file listed in Recents', () => {
  const writes: string[] = []
  const adapter: StorageAdapter = {
    testConnection: async () => ({ ok: true, message: '' }),
    listDocuments: async () => [],
    getDocument: async () => ({ bytes: new Uint8Array([1]), revision: 'r0' }),
    putDocument: async (_id, _bytes, metadata) => {
      writes.push(metadata.name)
      return { revision: 'r1' }
    },
    deleteDocument: async () => undefined,
    getUsage: async () => ({ bytesUsed: 0, objectCount: 0, documentCount: 0 })
  }

  beforeEach(() => {
    writes.length = 0
    resetLocalCanvasStoreForTests(createMemoryLocalCanvasStore())
    resetStorageProviderRegistryForTests(
      new StorageProviderRegistry([
        {
          id: 'bucket',
          label: 'Bucket',
          description: '',
          preferenceFields: [],
          credentialFields: [],
          createAdapter: () => adapter
        }
      ])
    )
  })

  afterEach(() => {
    recentDocuments.value = []
    resetLocalCanvasStoreForTests()
    resetStorageProviderRegistryForTests()
  })

  test('writes it under the new name through its provider, and Recents takes the name', async () => {
    const recent = {
      id: 'storage:bucket:doc',
      kind: 'storage' as const,
      providerId: 'bucket',
      documentId: 'doc',
      name: 'Checkout',
      updatedAt: ''
    }
    recentDocuments.value = [recent]
    await renameHomeRow(row({ kind: 'recent', document: recent }), 'Payment', web)
    expect(writes).toEqual(['Payment'])
    expect(recentDocuments.value[0]?.name).toBe('Payment')
  })
})
