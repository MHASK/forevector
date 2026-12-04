/**
 * Forevector: branch documents of device files, kept on this device: the branch's `.fig` in
 * IndexedDB (`fv-versions-branches`), named by its branch, as a device file's own bytes stay on
 * the device. A branch tab saves here through a document keeper, so autosave, undo and the
 * unsaved state work as for any file. A Cloud document's branch is a Cloud document instead
 * (`documents.ts`).
 */
import type { DBSchema } from 'idb'

import type { DocumentKind } from '@open-pencil/scene-graph'

import type { DocumentKeeper } from '@/app/document/io/types'
import {
  binaryStorage,
  connectAppDatabase,
  defineAppDatabase,
  readStoredBinary,
  type StoredBinary
} from '@/app/storage/idb'

import type { BranchId } from '../types'

/** The file key of a device branch's document. */
export function deviceCopyKey(branch: BranchId): string {
  return `branch:${branch}`
}

/** The branch a device copy's key names, or null for another key. */
export function branchOfDeviceCopyKey(key: string): BranchId | null {
  return key.startsWith('branch:') ? key.slice('branch:'.length) : null
}

export interface DeviceCopy {
  readonly bytes: Uint8Array
  readonly name: string
  readonly kind: DocumentKind
}

export interface DeviceCopies {
  put(branch: BranchId, copy: DeviceCopy): Promise<void>
  get(branch: BranchId): Promise<DeviceCopy | null>
}

interface StoredCopy {
  bytes: StoredBinary
  name: string
  kind: DocumentKind
  savedAt: number
}

interface CopiesDatabase extends DBSchema {
  copies: { key: string; value: StoredCopy }
}

const COPIES_DATABASE = defineAppDatabase<CopiesDatabase>({
  name: 'fv-versions-branches',
  version: 1,
  callbacks: {
    upgrade(database) {
      if (!database.objectStoreNames.contains('copies')) database.createObjectStore('copies')
    }
  }
})

function createIdbDeviceCopies(): DeviceCopies {
  const database = connectAppDatabase(COPIES_DATABASE)
  return {
    async put(branch, { bytes, name, kind }) {
      const store = await binaryStorage()
      const value: StoredCopy = { bytes: store(bytes), name, kind, savedAt: Date.now() }
      await (await database.open()).put('copies', value, branch)
    },
    async get(branch) {
      const stored = await (await database.open()).get('copies', branch)
      const bytes = await readStoredBinary(stored?.bytes)
      return stored && bytes ? { bytes, name: stored.name, kind: stored.kind } : null
    }
  }
}

/** Copies in memory, for tests and where IndexedDB is missing. */
export function createMemoryDeviceCopies(): DeviceCopies {
  const held = new Map<BranchId, DeviceCopy>()
  return {
    async put(branch, copy) {
      held.set(branch, { ...copy, bytes: copy.bytes.slice() })
    },
    async get(branch) {
      return held.get(branch) ?? null
    }
  }
}

let installed: DeviceCopies | null = null

export function deviceCopies(): DeviceCopies {
  installed ??=
    typeof indexedDB === 'undefined' ? createMemoryDeviceCopies() : createIdbDeviceCopies()
  return installed
}

/**
 * The keeper a branch tab saves through: each save writes the tab's `.fig` as the branch's copy.
 * `branch` may settle later, as when an edit to main makes the branch: saves wait for it. It
 * settles null when the branch is a stored document instead, which the tab then saves to itself.
 */
export function deviceCopyKeeper(
  branch: BranchId | Promise<BranchId | null>,
  describe: () => { name: string; kind: DocumentKind }
): DocumentKeeper {
  return {
    async keep(file) {
      const id = await branch
      if (id === null) return
      const bytes = new Uint8Array(await file.arrayBuffer())
      await deviceCopies().put(id, { bytes, ...describe() })
    }
  }
}
