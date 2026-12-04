/**
 * Forevector: where snapshots of design content are kept: a branch's base (main at the fork) and
 * each review round's head. They are bytes on the device that took them, in IndexedDB
 * (`fv-versions-snapshots`), named in records by a `SnapshotRef`; they never enter a work space,
 * so neither peers' space sync nor the server's text copy carries them. What the bytes hold is the
 * engine's encoding of a document (`engine.ts`); this store does not read them.
 */
import type { DBSchema } from 'idb'

import {
  binaryStorage,
  connectAppDatabase,
  defineAppDatabase,
  readStoredBinary,
  type StoredBinary
} from '@/app/storage/idb'

import type { BranchId, SnapshotRef } from './types'

/** The device-local snapshot store. */
export interface SnapshotStore {
  put(key: string, bytes: Uint8Array): Promise<void>
  /** The bytes, or null when this device does not hold them. */
  get(key: string): Promise<Uint8Array | null>
  delete(key: string): Promise<void>
}

/** The key of a branch's base. */
export function baseSnapshotKey(branch: BranchId): string {
  return `${branch}:base`
}

/** The key of a branch's round `n` head. */
export function roundSnapshotKey(branch: BranchId, n: number): string {
  return `${branch}:round:${n}`
}

/**
 * Main as a branch's merge left it (`Branch.merged.snapshot`), the version history's "Merged:
 * <task>" entry (`history/merged.ts`).
 */
export function mergedSnapshotKey(branch: BranchId): string {
  return `${branch}:merged`
}

/**
 * Main just before a branch's merge, kept on the device that merged: the version history's
 * "Before merging: <task>" entry, the way back past the merge (`history/merged.ts`).
 */
export function mergeBeforeSnapshotKey(branch: BranchId): string {
  return `${branch}:before`
}

/** A ref to a snapshot this device took now. */
export function snapshotRef(key: string, device: string, at: number): SnapshotRef {
  return { key, device, at }
}

/** A store in memory, for tests and where IndexedDB is missing. */
export function createMemorySnapshotStore(): SnapshotStore {
  const held = new Map<string, Uint8Array>()
  return {
    async put(key, bytes) {
      held.set(key, bytes.slice())
    },
    async get(key) {
      return held.get(key)?.slice() ?? null
    },
    async delete(key) {
      held.delete(key)
    }
  }
}

interface SnapshotDatabase extends DBSchema {
  snapshots: { key: string; value: StoredBinary }
}

const SNAPSHOT_DATABASE = defineAppDatabase<SnapshotDatabase>({
  name: 'fv-versions-snapshots',
  version: 1,
  callbacks: {
    upgrade(database) {
      if (!database.objectStoreNames.contains('snapshots')) {
        database.createObjectStore('snapshots')
      }
    }
  }
})

/** The store in IndexedDB. */
export function createIdbSnapshotStore(): SnapshotStore {
  const database = connectAppDatabase(SNAPSHOT_DATABASE)
  return {
    async put(key, bytes) {
      const store = await binaryStorage()
      const value = store(bytes)
      await (await database.open()).put('snapshots', value, key)
    },
    async get(key) {
      return readStoredBinary(await (await database.open()).get('snapshots', key))
    },
    async delete(key) {
      await (await database.open()).delete('snapshots', key)
    }
  }
}

let installed: SnapshotStore | null = null

/** The app's snapshot store: IndexedDB where there is one, else memory. */
export function snapshotStore(): SnapshotStore {
  installed ??=
    typeof indexedDB === 'undefined' ? createMemorySnapshotStore() : createIdbSnapshotStore()
  return installed
}

/** Replaces the app's snapshot store, for tests. */
export function setSnapshotStore(store: SnapshotStore | null): void {
  installed = store
}
