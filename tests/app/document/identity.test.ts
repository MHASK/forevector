import { describe, expect, test } from 'bun:test'

import { asDouble } from '@open-pencil/test-support/doubles'

import {
  documentIdentity,
  isSavedIdentity,
  keyFileHandlesWith,
  onFileKeyAlias,
  rememberFileIdentity,
  resolveDocumentIdentity,
  type DocumentIdentitySource
} from '@/app/document/identity'
import { isFileHandleKey } from '@/app/forevector/file-handle-ids'
import type { StorageDocumentBinding } from '@/app/integrations/storage'

function source(
  from: {
    binding?: StorageDocumentBinding
    path?: string
    handle?: FileSystemFileHandle
  } = {}
): DocumentIdentitySource {
  return {
    getStorageBinding: () => from.binding ?? null,
    getDocumentFilePath: () => from.path ?? null,
    getSourceIdentity: () => ({ path: from.path ?? null, handle: from.handle ?? null }),
    getRecoveryId: () => 'unsaved-1'
  }
}

describe('a document identity', () => {
  test('names a stored document by its provider and id', () => {
    const binding = { providerId: 'openpencil-cloud', documentId: 'doc-1' }
    expect(documentIdentity(source({ binding }))).toBe(
      `storage:${JSON.stringify(['openpencil-cloud', 'doc-1'])}`
    )
  })

  test('names a file on disk by its path', () => {
    expect(documentIdentity(source({ path: '/work/a.fig' }))).toBe('file:/work/a.fig')
  })

  test('names a file opened from a handle by its one key, from then on', async () => {
    keyFileHandlesWith({ resolveFile: async () => 'file:1' })
    const handle = asDouble<FileSystemFileHandle>({ kind: 'file', name: 'a.fig' })
    const opened = source({ handle })
    expect(documentIdentity(opened)).toBe('recovery:unsaved-1')
    expect(await resolveDocumentIdentity(opened)).toBe('file:1')
    expect(documentIdentity(opened)).toBe('file:1')
  })

  test('takes the key Home lists a handle under, without looking it up', () => {
    const handle = asDouble<FileSystemFileHandle>({ kind: 'file', name: 'b.fig' })
    rememberFileIdentity(handle, 'file:2')
    expect(documentIdentity(source({ handle }))).toBe('file:2')
  })

  test('moves an older id’s records and the copy’s key to the file’s key', async () => {
    keyFileHandlesWith({ resolveFile: async () => 'file:3' })
    const handle = asDouble<FileSystemFileHandle>({ kind: 'file', name: 'c.fig' })
    const moved: string[][] = []
    const seen: string[][] = []
    const stop = onFileKeyAlias((from, to) => seen.push([from, to]))
    const id = await resolveDocumentIdentity(source({ handle }), {
      resolveFile: async () => 'browser-file:3',
      async reassignDocument(from, to, name) {
        moved.push([from, to, name])
      }
    })
    stop()
    expect(id).toBe('file:3')
    expect(moved).toEqual([['browser-file:3', 'file:3', 'c']])
    expect(seen).toContainEqual(['recovery:unsaved-1', 'file:3'])
    expect(seen).toContainEqual(['browser-file:3', 'file:3'])
  })

  test('tells a handle’s key from a path’s', () => {
    expect(isFileHandleKey('file:0b7e3a52-1c2d-4e5f-8a9b-0c1d2e3f4a5b')).toBe(true)
    expect(isFileHandleKey('file:/work/a.fig')).toBe(false)
    expect(isFileHandleKey('recovery:0b7e3a52-1c2d-4e5f-8a9b-0c1d2e3f4a5b')).toBe(false)
  })

  test('tells an unsaved copy from a saved file', () => {
    expect(isSavedIdentity(documentIdentity(source()))).toBe(false)
    expect(isSavedIdentity(documentIdentity(source({ path: '/work/a.fig' })))).toBe(true)
  })
})
