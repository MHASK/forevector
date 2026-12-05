import { isEqual } from 'es-toolkit'
import * as v from 'valibot'
import { onScopeDispose, watch } from 'vue'

import { cloudPresenceSchema } from '@onnich/cloud/contract'
import { minOf } from '@onnich/std/arrays'

import type { RoomSession } from '@/app/collab/session'
import type { EditorStore } from '@/app/editor/session'
import { createStorageAdapter } from '@/app/integrations/storage'
import { getLocalCanvasStore } from '@/app/storage/local-store'
import { dropCanvasUploads, kickSyncEngine, replaceStoredVersion } from '@/app/storage/sync'
import { onStorageWorkspaceEvent } from '@/app/storage/workspace/events'

/**
 * The editor that saves the room's document: the one with the lowest presence client among
 * signed-in editors, as the relay stamps them. Guests from a link may edit but cannot save.
 * Everyone else sees edits through the room, so nobody's revision conflicts with anyone else's.
 */
export function electCloudSaver(
  presence: ReadonlyMap<number, Record<string, unknown>>,
  self: { clientId: number; canSave: boolean }
): number | null {
  const editors = [...presence]
    .filter(([clientId, state]) => {
      if (clientId === self.clientId) return self.canSave
      const cloud = v.safeParse(cloudPresenceSchema, state.cloud)
      return cloud.success && cloud.output.permission === 'edit' && cloud.output.kind === 'user'
    })
    .map(([clientId]) => clientId)
  return editors.length ? minOf(editors) : null
}

/** Building on the server's latest revision: the room already holds every edit in it. */
async function catchUpWithServer(store: EditorStore): Promise<void> {
  const binding = store.getStorageBinding()
  if (!binding) return
  const documents = await createStorageAdapter(binding).listDocuments()
  const current = documents.find((document) => document.id === binding.documentId)
  if (current?.revision) {
    await getLocalCanvasStore().updateMeta(binding.documentId, { remoteRevision: current.revision })
  }
}

/**
 * Keeps this tab saving only while it is the room's saver, for as long as the current effect
 * scope runs. A tab that stops drops its queued uploads, since the room holds those edits; the
 * saver overwrites a revision it conflicts with, since the room's document already has every edit
 * in it, unless that revision is a restore, which moves the room on instead. The saver saves
 * whatever edits the room holds unsaved, its own or anyone's, and once the server has them tells
 * the room so. Returns whether this tab saves now.
 */
export function followSaver(
  store: EditorStore,
  session: RoomSession,
  canSave: boolean,
  roomIsCurrent: () => Promise<boolean>
): () => boolean {
  let saving: boolean | null = null
  const documentId = () => store.getStorageBinding()?.documentId ?? null

  async function decide() {
    const saver = electCloudSaver(session.presence(), { clientId: session.clientId, canSave })
    const next = saver === session.clientId
    if (next === saving) return
    saving = next
    store.state.autosaveEnabled = next
    // Edits an earlier saver left without uploading, or made where nobody saved, are this tab's now.
    if (next && session.saves.unsaved()) store.markDocumentChanged()
    const id = documentId()
    if (!id) return
    if (!next) {
      await dropCanvasUploads(id)
      return
    }
    if (!(await roomIsCurrent())) return
    await catchUpWithServer(store).catch(() => undefined)
    // Only a stored document saves without asking where; the room never adds a file prompt.
    if (store.getStorageBinding() && store.hasUnsavedChanges()) await store.saveFigFile()
  }

  /** Tells the room its edits are saved once this tab's upload of all of them is on the server. */
  async function markUploaded(id: string) {
    const clean = () => saving === true && !store.hasUnsavedChanges()
    if (!clean() || !session.saves.unsaved()) return
    const counts = session.saves.counts()
    const meta = await getLocalCanvasStore().getMeta(id)
    // An edit that arrived meanwhile is in a later save, and so is not saved yet.
    if (meta?.syncStatus !== 'synced' || !clean() || !isEqual(counts, session.saves.counts()))
      return
    session.saves.markSaved(counts)
  }

  async function settleConflict(id: string) {
    if (!saving) return
    const meta = await getLocalCanvasStore().getMeta(id)
    if (meta?.syncStatus !== 'conflict' || !(await roomIsCurrent())) return
    await replaceStoredVersion(id)
    await kickSyncEngine()
  }

  watch(session.peers, () => void decide(), { immediate: true })
  // Edits in a tab that does not save are kept by the room and uploaded by the saver, so the
  // tab neither calls them unsaved nor asks about them on closing.
  watch(
    () => store.hasUnsavedChanges(),
    (dirty) => {
      if (dirty && saving === false) store.markDocumentSaved()
      const id = documentId()
      if (!dirty && id) void markUploaded(id)
    }
  )
  // What the tab takes from the room is no edit of its own; the room says what is unsaved. It
  // says so after the task, once a tab that seeded the room has called its document saved.
  onScopeDispose(
    session.saves.onChange(() =>
      queueMicrotask(() => {
        if (saving === true && session.saves.unsaved()) store.markDocumentChanged()
      })
    )
  )
  onScopeDispose(
    onStorageWorkspaceEvent((event) => {
      const id = documentId()
      if (!id || event.documentId !== id) return
      void settleConflict(id)
      void markUploaded(id)
    })
  )
  return () => saving === true
}
