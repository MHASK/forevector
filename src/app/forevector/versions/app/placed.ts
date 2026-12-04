/**
 * Forevector: a save gave a tab's document a place of its own from now on: a draft saved to a file
 * with Save As, a new document saved to a Cloud workspace or a storage bucket, a file saved to
 * storage with Save to. Branches arm the auto-branch then, as for a document opened from there
 * (`document-in.ts`), so the first edit after the save branches. The saves a person or an agent
 * starts run through `savePlacing`; the branch lifecycle's own saves, which store a new branch's
 * document, do not, so they never arm a branch's document as a main.
 */
import { createEventHook } from '@vueuse/core'

import type { EditorStore } from '@/app/editor/session'

const placed = createEventHook<EditorStore>()

/** Hears each tab whose document a save gave a place of its own. */
export const onDocumentPlaced = placed.on

/** Where the tab's document saves: its file, the file the browser gave it, or its stored copy. */
function placeOf(store: EditorStore): unknown {
  return (
    store.getDocumentFilePath() ??
    store.getDocumentFileHandle() ??
    store.getStorageBinding()?.documentId ??
    null
  )
}

/** Runs `save`; when it gave the tab's document a place it did not have, says so. */
export async function savePlacing<T>(store: EditorStore, save: () => Promise<T>): Promise<T> {
  const before = placeOf(store)
  const result = await save()
  const after = placeOf(store)
  if (after !== null && after !== before) void placed.trigger(store)
  return result
}
