/**
 * Forevector: bringing a shown entry back. Restore brings back the whole version: a team file's
 * version through its server, as upstream's Restore does; a merge or an agent run by applying every
 * difference between the document and the entry to the document, as one undo step. "Restore this
 * layer" brings one layer back from the entry (E's `bringBack`), also one undo step.
 */
import { restoreVersion } from '@/app/cloud/integration'
import type { EditorStore } from '@/app/editor/session'
import { bringBack } from '@/app/forevector/versions/engine/bring-back'
import type {
  BringBackResult,
  DocSnapshot,
  MergeResult
} from '@/app/forevector/versions/engine/types'
import { versionsEngine } from '@/app/forevector/versions/ports'

import { closeFileHistory, fileHistoryOf, storeEditor } from './state'

export type RestoreOutcome =
  | { readonly restored: true }
  | { readonly restored: false; readonly reason: MergeResult['refusal'] | 'nothing' }

/** Makes the document what `then` holds, as one undo step `label`. */
export function restoreDocument(
  document: EditorStore,
  then: DocSnapshot,
  label: string
): RestoreOutcome {
  const now = versionsEngine.snapshot(document.graph)
  const changes = versionsEngine.diff(now, now, then)
  if (changes.pieces.length === 0) return { restored: false, reason: 'nothing' }
  const plan = versionsEngine.plan(changes, {})
  const result = versionsEngine.apply(storeEditor(document), plan, label)
  document.requestRender()
  return result.applied ? { restored: true } : { restored: false, reason: result.refusal }
}

/** Restores the entry the history of `store` shows, and closes the history on the document. */
export async function restoreShown(store: EditorStore, label: string): Promise<RestoreOutcome> {
  const history = fileHistoryOf(store)
  const preview = history?.preview
  if (!history || !preview) return { restored: false, reason: 'nothing' }
  const document = history.store
  if (preview.entry.kind === 'version') {
    closeFileHistory(document)
    await restoreVersion(document, preview.entry.version)
    return { restored: true }
  }
  // Read before the shown entry's editor goes; the document takes edits again before it lands.
  const then = versionsEngine.snapshot(preview.store.graph)
  closeFileHistory(document)
  return restoreDocument(document, then, label)
}

/** Brings layer `layerId` back into the document from the entry the history of `store` shows. */
export function restoreLayer(store: EditorStore, layerId: string, label: string): BringBackResult {
  const history = fileHistoryOf(store)
  const preview = history?.preview
  if (!history || !preview) {
    return { restored: false, op: 'none', problems: [], refusal: 'missing' }
  }
  const document = history.store
  const from = versionsEngine.snapshot(preview.store.graph)
  // The document is read-only while its history is open; the one step goes in all the same.
  document.setReadOnly(history.wasReadOnly)
  try {
    const result = bringBack(storeEditor(document), layerId, from, { label })
    document.requestRender()
    return result
  } finally {
    document.setReadOnly(true)
  }
}
