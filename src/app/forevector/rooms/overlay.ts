import { useEventListener } from '@vueuse/core'
import { onScopeDispose, watch } from 'vue'

import { downloadCloudDocument, type CloudAPIClient } from '@onnich/cloud/client'
import { type OverlayJoin, RELAY_SERVER_PEER, type RoomBase } from '@onnich/collab'
import { exportFigFile, pendingFigPagesOfNodes, populateFigPage } from '@onnich/core/io/formats/fig'

import type { RoomSession } from '@/app/collab/session'
import type { EditorStore } from '@/app/editor/session'
import { createBakeSchedule } from '@/app/forevector/rooms/bake-schedule'
import { createStorageAdapter, StorageRevisionConflictError } from '@/app/integrations/storage'
import { storageLocationOf } from '@/app/integrations/storage/location'
import { storageFetch } from '@/app/integrations/storage/s3/fetch'
import { getLocalCanvasStore } from '@/app/storage/local-store'
import { adoptStoredVersion } from '@/app/storage/sync'
import { seedStorageCanvasFromRemote } from '@/app/storage/sync/persist'
import { reloadStorageDocumentInTab } from '@/app/tabs'
import { IS_BROWSER } from '@/constants'

/**
 * A Cloud document's room on protocol 2 (`@onnich/collab`'s `overlay/`). Every
 * tab opens the stored revision the room names as its base, by the checksum the server keeps it
 * under, and the room carries only the edits made over it, so joining costs what opening the file
 * costs. The room's saver saves by baking: it writes the base with the room's edits as a new
 * revision, which becomes the room's base, and the room lets go of the edits it holds.
 */

type CloudRoomClient = Pick<CloudAPIClient, 'getDocument' | 'getRevisionByChecksum'>

/** The base a tab opened at a room's word rather than as the stored file's latest revision. */
const shownBases = new WeakMap<EditorStore, { graph: object; base: RoomBase }>()

/**
 * The base a tab's protocol 2 room opens over: the stored revision the tab shows. A tab with
 * edits of its own uploads them first, and one that shows an older revision than the server's
 * latest shows the latest, so the room's edits apply over exactly the file every peer opens.
 */
export async function prepareCloudRoomBase(
  store: EditorStore,
  client: CloudRoomClient,
  documentId: string
): Promise<RoomBase> {
  const shown = shownBases.get(store)
  if (shown?.graph === store.graph && !store.hasUnsavedChanges()) return shown.base
  shownBases.delete(store)
  const local = getLocalCanvasStore()
  if (store.hasUnsavedChanges() || (await local.getMeta(documentId))?.syncStatus !== 'synced') {
    // The edits go to the server as the room's first base, which the tab then opens as a peer would.
    await store.saveFigFile()
    await uploadPendingCopy(store, documentId)
    await reloadStorageDocumentInTab(store)
  }
  for (let attempt = 0; ; attempt++) {
    const stored = await client.getDocument(documentId)
    if ((await local.getMeta(documentId))?.remoteRevision === stored.revisionId) {
      return { hash: stored.checksum, epoch: 0 }
    }
    if (attempt > 1) throw new Error('The stored file keeps changing')
    await reloadStorageDocumentInTab(store, await adoptStoredVersion(documentId))
  }
}

/** Uploads this device's copy of a document as the storage would, waiting until it is stored. */
async function uploadPendingCopy(store: EditorStore, documentId: string): Promise<void> {
  const binding = store.getStorageBinding()
  const local = getLocalCanvasStore()
  const meta = await local.getMeta(documentId)
  if (!binding || meta?.syncStatus === 'synced') return
  const bytes = await local.readFig(documentId)
  if (!bytes) return
  const adapter = createStorageAdapter(binding)
  const metadata = { name: store.state.documentName, updatedAt: new Date().toISOString() }
  const { revision } = await adapter.putDocument(documentId, bytes, metadata, undefined, {
    baseRevision: meta?.remoteRevision ?? null
  })
  await local.updateMeta(documentId, { remoteRevision: revision, syncStatus: 'synced' })
}

/**
 * Shows the stored revision a room's edits apply over, `base`, in the tab, which then joins its
 * room again (`restart`): the room is over a file other than the one the tab opened, as when a
 * bake the tab missed moved it on.
 */
export async function reopenCloudRoomAtBase(
  store: EditorStore,
  client: CloudRoomClient,
  documentId: string,
  base: RoomBase,
  restart: () => Promise<void>
): Promise<void> {
  const download = await client.getRevisionByChecksum(documentId, base.hash)
  const bytes = await downloadCloudDocument(download, storageFetch)
  await reloadStorageDocumentInTab(store, bytes)
  shownBases.set(store, { graph: store.graph, base })
  await restart()
}

/**
 * Starts following a protocol 2 room once the relay has sent its state: a tab that may edit
 * makes an empty room protocol 2 over its base; a viewer waits for an editor to. A room over
 * another file goes to `otherBase`. Returns the stop.
 */
export function joinOverlayRoom(
  session: RoomSession,
  canEdit: boolean,
  otherBase: (base: RoomBase) => void
): () => void {
  const overlay = session.overlay
  if (!overlay) return () => undefined
  const join = () => {
    const joined: OverlayJoin = overlay.enter()
    if (joined.kind === 'other-base') otherBase(joined.base)
    // The tab's document is the stored revision, as the room's base.
    if (joined.kind === 'claimed') session.saves.markSaved(session.saves.counts())
  }
  if (canEdit || session.roomHasDocument()) {
    join()
    return () => undefined
  }
  const meta = session.ydoc.getMap('meta2')
  const waitForBase = () => {
    if (!session.roomHasDocument()) return
    meta.unobserve(waitForBase)
    join()
  }
  meta.observe(waitForBase)
  return () => meta.unobserve(waitForBase)
}

/**
 * Saves a protocol 2 room's document by baking, while this tab is its saver (`isSaver`), for as
 * long as the current effect scope runs: when the room's schedule says (`bake-schedule.ts`: once
 * the room is still, with a growing wait after failed bakes, and after an offline device's
 * connection is back), and whenever another tab asks (`upload`). No tab in the room autosaves its
 * own copy: the room, which the relay keeps, holds every tab's edits.
 */
export function followOverlaySaver(
  store: EditorStore,
  session: RoomSession,
  options: {
    client: Pick<CloudAPIClient, 'getDocument'>
    documentId: string
    isSaver: () => boolean
    roomIsCurrent: () => Promise<boolean>
  }
): { saving: () => boolean; upload: () => Promise<boolean> } {
  store.state.autosaveEnabled = false
  const bakes = createBakeSchedule({
    bake: () => bakeCloudRoom(store, session, options),
    isSaver: options.isSaver,
    unsaved: () => session.saves.unsaved(),
    offline: () => IS_BROWSER && !navigator.onLine,
    report: (error) => console.warn('[Rooms] Could not save the room’s document', error)
  })
  const { schedule } = bakes

  // What the tab edits is the room's, which keeps it; it is no unsaved edit of the tab's own.
  watch(
    () => store.hasUnsavedChanges(),
    (dirty) => {
      if (dirty) store.markDocumentSaved()
    },
    { immediate: true }
  )
  watch(session.peers, schedule, { immediate: true })
  onScopeDispose(session.saves.onChange(schedule))
  // A bake that failed offline goes ahead once the device or the relay is reachable again.
  useEventListener('online', bakes.online)
  onScopeDispose(
    session.onSynced((peerId) => {
      if (peerId === RELAY_SERVER_PEER) bakes.online()
    })
  )
  onScopeDispose(bakes.stop)
  return { saving: () => options.isSaver(), upload: bakes.upload }
}

/**
 * Writes the room's document as a new stored revision and makes it the room's base: the base
 * with every edit the room held when the bake began, where the room's tree keys its layers. The
 * pages those edits touch load first; the others come from the stored file as they are.
 */
async function bakeCloudRoom(
  store: EditorStore,
  session: RoomSession,
  options: {
    client: Pick<CloudAPIClient, 'getDocument'>
    documentId: string
    roomIsCurrent: () => Promise<boolean>
  }
): Promise<boolean> {
  const overlay = session.overlay
  const base = overlay?.sync.base()
  const binding = store.getStorageBinding()
  if (!overlay || !base || !session.hasDocument.value || binding?.documentId !== options.documentId)
    return false
  if (!session.saves.unsaved()) return true
  if (!(await options.roomIsCurrent())) return false
  const at = overlay.sync.bakePoint()
  const counts = session.saves.counts()
  const positions = overlay.sync.orderKeys()
  const graph = overlay.graph()
  for (const pageId of await pendingFigPagesOfNodes(graph, overlay.sync.touchedLayerIds())) {
    populateFigPage(graph, pageId)
  }
  // The room's edits reach a page once it has loaded, in a task of their own.
  await Promise.resolve()
  const bytes = await exportFigFile(graph, {
    positions,
    // The server keeps the document's comments itself.
    withoutComments: true,
    documentName: store.state.documentName
  })
  const revision = await putRoomDocument(store, options, bytes)
  const stored = await options.client.getDocument(options.documentId)
  // Someone saved after this bake; the room keeps its edits for the next.
  if (stored.revisionId !== revision) return false
  await seedStorageCanvasFromRemote({
    ...storageLocationOf(binding),
    canvasId: options.documentId,
    name: store.state.documentName,
    updatedAt: stored.document.updatedAt,
    figBytes: bytes,
    remoteRevision: revision
  })
  const own = String(session.ydoc.clientID)
  const before = session.saves.counts().get(own) ?? 0
  overlay.sync.bake({ hash: stored.checksum, epoch: base.epoch + 1 }, at)
  // The bake is an edit of this tab's too, saved with the rest unless the tab edited since.
  const saved = new Map(counts)
  if (before === (counts.get(own) ?? 0)) saved.set(own, session.saves.counts().get(own) ?? 0)
  session.saves.markSaved(saved)
  return true
}

/**
 * Uploads the room's document over the server's latest revision: the room already holds every
 * edit in it, as protocol 1's saver does. Returns the new revision.
 */
async function putRoomDocument(
  store: EditorStore,
  options: { client: Pick<CloudAPIClient, 'getDocument'>; documentId: string },
  bytes: Uint8Array
): Promise<string> {
  const binding = store.getStorageBinding()
  if (!binding) throw new Error('The tab no longer shows a stored document')
  const adapter = createStorageAdapter(binding)
  const metadata = { name: store.state.documentName, updatedAt: new Date().toISOString() }
  const put = async (baseRevision: string | null) => {
    const { revision } = await adapter.putDocument(options.documentId, bytes, metadata, undefined, {
      baseRevision
    })
    if (!revision) throw new Error('The server named no revision for the room’s document')
    return { revision }
  }
  const local = await getLocalCanvasStore().getMeta(options.documentId)
  try {
    return (await put(local?.remoteRevision ?? null)).revision
  } catch (error) {
    if (!(error instanceof StorageRevisionConflictError)) throw error
    const current =
      error.currentRevision ?? (await options.client.getDocument(options.documentId)).revisionId
    return (await put(current)).revision
  }
}

/**
 * Moves a document's room from protocol 1 to 2 as this tab opens it: whatever the old room holds
 * unsaved is saved first, through its saver, so the move loses no edit; the tab stays read-only
 * meanwhile. The server then ends the old room, and every tab in it opens the file again on 2.
 */
export async function moveCloudRoomToTwo(
  store: EditorStore,
  session: RoomSession,
  options: {
    client: Pick<CloudAPIClient, 'getDocument' | 'upgradeRoomProtocol'>
    documentId: string
    upload: () => Promise<boolean>
    restart: () => Promise<void>
  }
): Promise<void> {
  const readOnly = store.state.hostRestrictions.readOnly
  store.setReadOnly(true)
  try {
    if (session.roomHasDocument() && session.saves.unsaved()) {
      if (!(await options.upload())) return
    } else if (store.hasUnsavedChanges()) {
      await store.saveFigFile()
      await uploadPendingCopy(store, options.documentId)
    }
    const { revisionId } = await options.client.getDocument(options.documentId)
    await options.client.upgradeRoomProtocol(options.documentId, { roomProtocol: 2, revisionId })
  } finally {
    store.setReadOnly(readOnly)
  }
  await options.restart()
}
