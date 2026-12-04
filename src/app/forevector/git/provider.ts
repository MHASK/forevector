/**
 * Forevector: git folders as a storage provider beside the bucket and Cloud workspaces, so a file
 * in one is bound, listed in recent files and reopened like any stored document. The folder on
 * disk is the document: opening and saving go through the folder itself (`open.ts`, `save.ts`)
 * and never through this device's copy of stored files, so this adapter's byte calls are only
 * reached by code that assumes a `.fig`, which it refuses plainly. Listing a repository's files
 * on Home is phase 3.
 */
import { defineStorageProvider } from '@/app/integrations/storage/registry'
import type { StorageAdapter } from '@/app/integrations/storage/types'

import { GIT_STORAGE_PROVIDER_ID } from './binding'

function notBytes(): never {
  throw new Error('A file in a git folder is read and written as its folder, not as a .fig')
}

const gitFolderAdapter: StorageAdapter = {
  testConnection: () => Promise.resolve({ ok: true, message: '' }),
  listDocuments: () => Promise.resolve([]),
  getDocument: () => Promise.reject(new Error('Open the file from its git folder')),
  putDocument: () => Promise.resolve().then(notBytes),
  deleteDocument: () => Promise.resolve().then(notBytes),
  getUsage: () => Promise.resolve({ bytesUsed: 0, objectCount: 0, documentCount: 0 })
}

export const GIT_FOLDER_STORAGE_PROVIDER = defineStorageProvider({
  id: GIT_STORAGE_PROVIDER_ID,
  label: 'Git folder',
  description: 'A folder in a git repository on this computer',
  preferenceFields: [],
  credentialFields: [],
  createAdapter: () => gitFolderAdapter
})
