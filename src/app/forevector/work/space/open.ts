/**
 * Forevector: a space as this device holds it: its document and its previews document, each kept
 * in IndexedDB (`fv-space-<id>`, as a file room's copy is) so the space opens without a network
 * and edits made offline wait there until they sync.
 */
import { IndexeddbPersistence } from 'y-indexeddb'
import * as Y from 'yjs'

import type { SpaceId } from '../types'
import { spaceRoots, type SpaceRoots } from './doc'

export interface HeldSpaceDocs {
  readonly roots: SpaceRoots
  readonly previews: Y.Doc
  /** Settles once the device's copy is read in. */
  readonly loaded: Promise<void>
  /** Lets go of the documents; the device's copy stays. */
  close(): Promise<void>
}

/** The IndexedDB database a space's copy lives in. */
export function spaceDatabaseName(id: SpaceId, part: 'space' | 'previews' = 'space'): string {
  return part === 'space' ? `fv-space-${id}` : `fv-space-${id}-previews`
}

export function openSpaceDocs(id: SpaceId, persist: boolean): HeldSpaceDocs {
  const doc = new Y.Doc()
  const previews = new Y.Doc()
  const copies = persist
    ? [
        new IndexeddbPersistence(spaceDatabaseName(id), doc),
        new IndexeddbPersistence(spaceDatabaseName(id, 'previews'), previews)
      ]
    : []
  return {
    roots: spaceRoots(doc),
    previews,
    loaded: (async () => {
      await Promise.all(copies.map((copy) => copy.whenSynced))
    })(),
    async close() {
      await Promise.all(copies.map((copy) => copy.destroy()))
      doc.destroy()
      previews.destroy()
    }
  }
}
