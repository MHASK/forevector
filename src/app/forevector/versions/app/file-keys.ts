/**
 * Forevector: a file keeps one key (`@/app/document/identity`). A file the browser opened from a
 * handle used to be known by other keys too: its tab's `recovery:<id>` before its handle's key
 * came, or the chat's `browser-file:<uuid>`. What was kept under one of those moves to the file's
 * key as soon as this device learns it, so the Board, Start, a branch's compare and a task's link
 * all find the file again, and Home keeps its archive mark and stage: the work store's re-key, as
 * Home's Rename of a file on this device or in a git folder makes (`WorkStore.rekeyFile`).
 */
import { onFileKeyAlias } from '@/app/document/identity'
import type { FileKey, WorkStore } from '@/app/forevector/work/types'

/**
 * Moves what `from` names to `to`: the file's entry (archive mark, stage, preview), its tasks and
 * its branches. A space only viewed here keeps its key.
 */
export function moveFileKey(work: WorkStore, from: FileKey, to: FileKey): Promise<void> {
  return work.rekeyFile(from, to)
}

/** Moves what older keys name to the file's key whenever one is learned; returns the stop. */
export function startFileKeyMoves(work: () => WorkStore): () => void {
  return onFileKeyAlias((from, to) => {
    const store = work()
    // What this device kept loads first.
    store.ready
      .then(() => moveFileKey(store, from, to))
      .catch((error: unknown) => {
        console.warn('[Versions] Could not move a file’s tasks to its key', error)
      })
  })
}
