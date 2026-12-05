import { effectScope, onScopeDispose, shallowRef, watch } from 'vue'

import { cloudRoomImages, cloudTicketRelayJoin } from '@onnich/cloud/client'
import type { DocumentPermission } from '@onnich/cloud/contract'
import {
  type JoinCollabRoom,
  RELAY_SERVER_PEER,
  type RoomBase,
  type RoomImageStore
} from '@onnich/collab'
import { isAbortError } from '@onnich/std/errors'

import { leaveRoom, openDocumentRoom, roomForStore } from '@/app/collab/rooms'
import type { RoomIdentity, RoomSession } from '@/app/collab/session'
import type { EditorStore } from '@/app/editor/session'
import { applyRoomRole } from '@/app/forevector/roles/apply'
import {
  followOverlaySaver,
  joinOverlayRoom,
  moveCloudRoomToTwo,
  prepareCloudRoomBase,
  reopenCloudRoomAtBase
} from '@/app/forevector/rooms/overlay'
import { storageFetch } from '@/app/integrations/storage/s3/fetch'
import type { StorageDocumentBinding } from '@/app/integrations/storage/types'
import { getLocalCanvasStore } from '@/app/storage/local-store'
import { adoptStoredVersion } from '@/app/storage/sync'
import { allTabs, getTabForStore, getTabsSnapshot, reloadStorageDocumentInTab } from '@/app/tabs'

import { cloudCommentsChanged } from '../comments/followers'
import { isCloudBinding } from '../documents/status'
import { cloudConnection, cloudConnections, type CloudSessionState } from '../sessions/connection'
import { cloudShareTarget } from '../sharing/document'
import { versionsChanged } from '../versions/history'
import { serveRoomAgentTools } from './agent-tools'
import { accountRoomIdentity } from './identity'
import { electCloudSaver, followSaver } from './saver'
import { onceOnServer, shareRoomUploads, uploadStoredDocument } from './upload'

/** Each Cloud tab's permission in its room, for the status beside the name. */
// `comment` too, for people a document is shared with to comment on.
export const cloudRoomPermissions = shallowRef<ReadonlyMap<EditorStore, DocumentPermission>>(
  new Map()
)
/**
 * Tabs that view their room only because the document's owner holds their whole storage
 * allowance, for the status beside the name to say so and how to get editing back.
 */
export const cloudRoomsAtStorageLimit = shallowRef<ReadonlySet<EditorStore>>(new Set())
/** Tabs the relay turned away for good, for the status beside the name; they do not rejoin on their own. */
export const cloudRoomsRefused = shallowRef<ReadonlySet<EditorStore>>(new Set())
const starting = new WeakSet<EditorStore>()

function setPermission(store: EditorStore, permission: DocumentPermission | null) {
  const next = new Map(cloudRoomPermissions.value)
  if (permission) next.set(store, permission)
  else next.delete(store)
  cloudRoomPermissions.value = next
}

function setAtStorageLimit(store: EditorStore, atLimit: boolean) {
  const next = new Set(cloudRoomsAtStorageLimit.value)
  if (atLimit) next.add(store)
  else next.delete(store)
  cloudRoomsAtStorageLimit.value = next
}

/**
 * Says the room keeps the tab's edits while the relay is in it: the relay logs each edit it
 * forwards, so the tab saves only checkpoints and closes without asking. It is in once it answers
 * the tab's state, which it does on every connection, and out once it leaves.
 */
function followRelay(store: EditorStore, session: RoomSession) {
  const relayOnly = (handler: () => void) => (peerId: string) => {
    if (peerId === RELAY_SERVER_PEER) handler()
  }
  onScopeDispose(
    session.onSynced(
      relayOnly(() => {
        store.state.roomKeepsEdits = true
      })
    )
  )
  onScopeDispose(
    session.onPeerLeave(
      relayOnly(() => {
        store.state.roomKeepsEdits = false
      })
    )
  )
  onScopeDispose(() => {
    store.state.roomKeepsEdits = false
  })
}

/**
 * Puts a stored document's tab into its room: an empty room takes this tab's document once the
 * relay has answered, one editor saves for everyone, and a viewer never saves.
 */
export function openCloudDocumentRoom(
  store: EditorStore,
  options: {
    roomId: string
    transport: JoinCollabRoom
    permission: DocumentPermission
    /** Why a tab that could edit only views: its owner holds their whole storage allowance. */
    readOnly?: 'storage-limit'
    /** A guest from a link edits but has no account to save with. */
    guest?: boolean
    /**
     * Whether the document is still in this room; false once it was restored to a version, when
     * the room is left for `onRestored` to move the tab on.
     */
    roomIsCurrent?: () => Promise<boolean>
    onRestored?: () => void
    /** How the saver gets the document onto the server; the tab's own upload unless a test stands in. */
    uploadNow?: () => Promise<boolean>
    /** Who the tab is in the room; the device's own identity unless an account names it. */
    identity?: RoomIdentity
    /** Where the room keeps its images: the document's workspace, so the room names them. */
    images?: RoomImageStore
    /**
     * The room is on protocol 2, over `base`, the stored revision the tab shows
     * (`forevector/rooms/overlay.ts`); `otherBase` takes a room over another one.
     */
    overlay?: {
      base: RoomBase
      otherBase: (base: RoomBase) => void
      client: Parameters<typeof followOverlaySaver>[2]['client']
      documentId: string
    }
    /** The room is on protocol 1, and this tab moves it to 2 once the relay answers. */
    moveToTwo?: (session: RoomSession, upload: () => Promise<boolean>) => Promise<void>
  }
) {
  const canEdit = options.permission === 'edit'
  const canSave = canEdit && !options.guest
  const session = openDocumentRoom(
    store,
    options.roomId,
    options.transport,
    options.identity,
    options.images,
    // A room on protocol 2 holds only the edits over the tab's base.
    options.overlay && { base: options.overlay.base, reopen: options.overlay.otherBase }
  )
  // Everything the room follows lives in one scope, so stopping it leaves nothing behind.
  const scope = effectScope(true)
  const uploads = scope.run(() => {
    setPermission(store, options.permission)
    setAtStorageLimit(store, options.readOnly === 'storage-limit')
    // A viewer sees the room's edits and makes none, as Figma's view-only files do.
    // Someone who may comment keeps the Comment tool.
    if (canEdit) store.setReadOnly(false)
    else applyRoomRole(store, options.permission)
    if (!canSave) store.state.autosaveEnabled = false
    onScopeDispose(() => {
      setPermission(store, null)
      setAtStorageLimit(store, false)
      applyRoomRole(store, null)
      store.setReadOnly(false)
    })
    followRelay(store, session)
    // Someone named, renamed, or saved a checkpoint anywhere: an open history loads it again.
    onScopeDispose(session.onVersionsChanged(() => versionsChanged(store)))
    // Someone changed a comment thread: the tab fetches it from the server, which keeps them.
    onScopeDispose(session.onCommentsChanged((threadId) => cloudCommentsChanged(store, threadId)))
    // What a protocol 2 room waits on before it follows the room's edits.
    let stopJoining: () => void = () => undefined
    onScopeDispose(() => stopJoining())
    const stopSynced = session.onSynced((peerId) => {
      if (peerId !== RELAY_SERVER_PEER) return
      stopSynced()
      // A room on protocol 2 follows its edits over the tab's base; one on 1 that
      // this tab may move to 2 moves, after its saver saved what it holds.
      if (options.overlay) {
        stopJoining = joinOverlayRoom(session, canEdit, options.overlay.otherBase)
        return
      }
      if (options.moveToTwo && canSave) {
        void options
          .moveToTwo(session, () => uploads?.upload() ?? Promise.resolve(false))
          .catch((error: unknown) => console.warn('[Rooms] Moving the room on failed:', error))
        return
      }
      if (!canEdit || session.roomHasDocument()) return
      session.shareDocument()
      // The tab's document is the stored revision unless it was edited first.
      if (!store.hasUnsavedChanges()) session.saves.markSaved(session.saves.counts())
    })
    onScopeDispose(stopSynced)
    // Unsure whether the document moved on, the saver waits rather than overwrite a restore.
    const roomIsCurrent = async () => {
      const current = options.roomIsCurrent ? await options.roomIsCurrent().catch(() => null) : true
      if (current === false) options.onRestored?.()
      return current === true
    }
    // A protocol 2 room's saver saves by baking the room's edits into its base.
    const baker = options.overlay
      ? followOverlaySaver(store, session, {
          client: options.overlay.client,
          documentId: options.overlay.documentId,
          isSaver: () =>
            electCloudSaver(session.presence(), { clientId: session.clientId, canSave }) ===
            session.clientId,
          roomIsCurrent
        })
      : null
    const saving = baker?.saving ?? followSaver(store, session, canSave, roomIsCurrent)
    const shared = shareRoomUploads(session.upload, {
      saving,
      saverPeer: () => {
        const elected = electCloudSaver(session.presence(), { clientId: session.clientId, canSave })
        return elected === null || elected === session.clientId
          ? null
          : (session.peerForClient(elected) ?? null)
      },
      upload: options.uploadNow ?? baker?.upload ?? (() => uploadStoredDocument(store))
    })
    onScopeDispose(() => shared.stop())
    // Apps the person connected run design tools through a tab where they edit, signed in.
    if (canSave) {
      const tools = serveRoomAgentTools(session.agentTools, {
        store: () => store,
        onPeerJoin: (handler) => session.onPeerJoin(handler)
      })
      onScopeDispose(() => tools.stop())
    }
    return shared
  })
  if (!uploads) throw new Error('The room could not start')
  return {
    session,
    /** Whether the server now holds the room's document with every edit this tab has seen. */
    upload: uploads.upload,
    stop: () => scope.stop()
  }
}

type LiveRoom = Pick<ReturnType<typeof openCloudDocumentRoom>, 'stop' | 'upload'>

/**
 * Each tab's live Cloud room, stopped when the tab closes or the room starts over, with the
 * watcher that notices the tab closing, which leaving the room stops as well.
 */
const liveRooms = new Map<EditorStore, { room: LiveRoom; stopWatching: () => void }>()
/** The server and account each tab joined its room as, so a change of account joins again. */
const joinedAs = new WeakMap<EditorStore, { serverId: string; accountId: string | null }>()

/** Each refused tab's watch for its closing, which forgets the refusal with the tab. */
const refusalWatches = new Map<EditorStore, () => void>()

function setRefused(store: EditorStore, refused: boolean) {
  refusalWatches.get(store)?.()
  refusalWatches.delete(store)
  const next = new Set(cloudRoomsRefused.value)
  if (refused) {
    next.add(store)
    refusalWatches.set(
      store,
      watch(allTabs, () => {
        if (!getTabForStore(store)) setRefused(store, false)
      })
    )
  } else next.delete(store)
  cloudRoomsRefused.value = next
}

/**
 * The relay turned the tab away for good, so it leaves the room and nothing waits on it. A viewer
 * stays read-only. An editor that can save takes its saving back: a tab that was not the room's
 * saver had its edits counted as saved by the room, so it uploads the document as it stands, and
 * a newer save from someone else comes back as a conflict to resolve rather than being lost.
 */
export function leaveRefusedRoom(
  store: EditorStore,
  room: { permission: DocumentPermission; canSave: boolean }
): void {
  setRefused(store, true)
  leaveCloudRoom(store)
  // Someone who may only comment stays read-only too.
  if (room.permission !== 'edit') {
    store.setReadOnly(true)
    return
  }
  if (!room.canSave || !store.getStorageBinding()) return
  store.state.autosaveEnabled = true
  void store.saveFigFile().catch(() => undefined)
}

/**
 * Joins a refused tab's room again, showing the document as the server holds it. A rejoin that
 * fails, or ends without a room, leaves the tab refused, so it can try again.
 */
export async function rejoinRefusedRoom(store: EditorStore): Promise<void> {
  setRefused(store, false)
  try {
    await restartCloudRoom(store)
  } finally {
    if (!roomForStore(store) && getTabForStore(store)) setRefused(store, true)
  }
}

/** Leaves the room's saving and status behind once its tab closes. */
export function stopWithTab(store: EditorStore, room: LiveRoom): void {
  liveRooms.get(store)?.stopWatching()
  const stopWatching = watch(allTabs, () => {
    if (roomForStore(store)) return
    if (liveRooms.get(store)?.room === room) {
      liveRooms.delete(store)
      room.stop()
    }
    stopWatching()
  })
  liveRooms.set(store, { room, stopWatching })
}

/** Whether the tab's document is a Cloud one whose room is not open, starting, or refused. */
function awaitsRoom(
  store: EditorStore,
  binding: StorageDocumentBinding | null
): binding is StorageDocumentBinding {
  return (
    binding !== null &&
    isCloudBinding(binding) &&
    !roomForStore(store) &&
    !starting.has(store) &&
    !cloudRoomsRefused.value.has(store)
  )
}

/**
 * Joins a Cloud document's room on its server's relay, when the server runs one. Edits reach
 * everyone in the room as they happen; an empty room takes this tab's document once the relay
 * has answered; a viewer's tab is read-only.
 */
export async function startCloudRoom(store: EditorStore): Promise<void> {
  const binding = store.getStorageBinding()
  if (!awaitsRoom(store, binding)) return
  const target = cloudShareTarget(binding)
  if (!target?.discovery.capabilities.collaboration) return
  starting.add(store)
  // A tab that closes while its document is on the way stops waiting for it.
  const closed = new AbortController()
  const stopWatching = watch(allTabs, () => {
    if (!getTabForStore(store)) closed.abort()
  })
  try {
    // A new document's room opens once its first upload has created it on the server.
    const first = await onceOnServer(
      binding.documentId,
      () => target.client.getCollaborationTicket(binding.documentId),
      closed.signal
    )
    // The document may have moved, or its tab closed, while the ticket was on its way.
    const current = store.getStorageBinding() === binding && getTabForStore(store)
    if (first.provider !== 'relay' || !first.serverURL || !current) return
    // A room on protocol 2 opens over the stored revision the tab shows.
    const base =
      first.roomProtocol === 2
        ? await prepareCloudRoomBase(store, target.client, binding.documentId)
        : undefined
    if (base && (store.getStorageBinding() !== binding || !getTabForStore(store))) return
    const nextTicket = () => target.client.getCollaborationTicket(binding.documentId)
    const restart = () =>
      void restartCloudRoom(store).catch((error: unknown) =>
        console.warn('[Rooms] Joining the room again failed:', error)
      )
    // A room over another file than the tab's: the tab opens that one and joins again.
    // Outside the room's own handlers, which leaving it would end under them.
    const otherBase = (roomBase: RoomBase) =>
      setTimeout(() => {
        leaveCloudRoom(store)
        void reopenCloudRoomAtBase(store, target.client, binding.documentId, roomBase, () =>
          startCloudRoom(store)
        ).catch((error: unknown) => console.warn('[Rooms] Could not open the room’s file', error))
      })
    const account = cloudConnection(target.server.id).account
    joinedAs.set(store, { serverId: target.server.id, accountId: account?.id ?? null })
    const room = openCloudDocumentRoom(store, {
      // The account as the connection knows it now, so a new name reaches the room.
      identity: account
        ? accountRoomIdentity(() => cloudConnection(target.server.id).account ?? account)
        : undefined,
      roomId: first.roomId,
      transport: cloudTicketRelayJoin(first.serverURL, first, nextTicket, {
        onRestored: restart,
        onRefused: () => leaveRefusedRoom(store, { permission: first.permission, canSave: true })
      }),
      permission: first.permission,
      readOnly: first.readOnly,
      images: cloudRoomImages({
        client: target.client,
        documentId: binding.documentId,
        canStore: first.permission === 'edit',
        objectFetch: storageFetch
      }),
      roomIsCurrent: async () => (await nextTicket()).roomId === first.roomId,
      onRestored: restart,
      overlay: base && {
        base,
        otherBase,
        client: target.client,
        documentId: binding.documentId
      },
      moveToTwo: first.roomProtocolUpgrade
        ? (session, upload) =>
            moveCloudRoomToTwo(store, session, {
              client: target.client,
              documentId: binding.documentId,
              upload,
              // The server ends the old room, which restarts the tab; this is in case it can't.
              restart: async () => {
                if (roomForStore(store) === session) await restartCloudRoom(store)
              }
            })
        : undefined
    })
    stopWithTab(store, room)
  } finally {
    stopWatching()
    starting.delete(store)
  }
}

/**
 * Gets the document of `store` onto its server as the tab shows it: through the room's saver
 * while the tab is in a room, or by uploading it itself. Whether it got there.
 */
export function uploadCloudDocument(store: EditorStore): Promise<boolean> {
  return liveRooms.get(store)?.room.upload() ?? uploadStoredDocument(store)
}

const restarting = new WeakSet<EditorStore>()

/** How many times a page switch may take over a restart's opening of the file. */
const MAX_REOPENS = 3

/**
 * Whether the tab holds nothing unsaved and its copy is the stored file's latest
 * revision, as `prepareCloudRoomBase` asks before a room's edits apply over it.
 */
async function showsStoredRevision(
  store: EditorStore,
  binding: StorageDocumentBinding
): Promise<boolean> {
  const target = cloudShareTarget(binding)
  if (!target || store.hasUnsavedChanges()) return false
  const local = await getLocalCanvasStore().getMeta(binding.documentId)
  if (local?.syncStatus !== 'synced' || !local.remoteRevision) return false
  const stored = await target.client.getDocument(binding.documentId).catch(() => null)
  return stored?.revisionId === local.remoteRevision
}

/**
 * Shows `bytes`, the stored file, in the tab again. A page switch can take over while
 * it opens: once the file is in, that only shows another of its pages; before, it opens again.
 */
async function reopenStoredFile(store: EditorStore, bytes: Uint8Array): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const shown = store.graph
    try {
      await reloadStorageDocumentInTab(store, bytes)
      return
    } catch (error) {
      if (!isAbortError(error)) throw error
      if (store.graph !== shown) return
      if (attempt >= MAX_REOPENS) throw error
    }
  }
}

/** Takes the tab out of its room, leaving the document it shows as it is. */
export function leaveCloudRoom(store: EditorStore): void {
  const live = liveRooms.get(store)
  live?.stopWatching()
  live?.room.stop()
  liveRooms.delete(store)
  joinedAs.delete(store)
  const session = roomForStore(store)
  if (session) leaveRoom(session)
}

/**
 * Joins the room again as whoever is signed in now, after signing in as another account or out.
 * The relay knows a peer by the account on its ticket, so the old connection cannot carry on.
 */
async function rejoinCloudRoom(store: EditorStore): Promise<void> {
  if (restarting.has(store)) return
  restarting.add(store)
  try {
    leaveCloudRoom(store)
    await startCloudRoom(store)
  } finally {
    restarting.delete(store)
  }
}

/**
 * Sessions that ended for good, unlike a check in progress or a server out of reach for now; one
 * whose terms changed ends until they are accepted, and its rooms with it.
 */
const ENDED: ReadonlySet<CloudSessionState> = new Set([
  'signed-out',
  'expired',
  'closed',
  'two-step',
  'terms'
])

/**
 * Whether the tab's room was joined as someone the server no longer has signed in here: a session
 * that ended, which can keep its account, or another account or none, as signing out leaves. A
 * check in progress or an outage keeps the account, so it changes nothing.
 */
function accountChanged(store: EditorStore): boolean {
  const joined = joinedAs.get(store)
  if (!joined) return false
  const connection = cloudConnection(joined.serverId)
  if (ENDED.has(connection.state)) return true
  return (connection.account?.id ?? null) !== joined.accountId
}

/**
 * Moves a tab to its document's new room after the document was restored to a version: the old
 * room's edits are left behind, the tab shows the restored document, and it joins again.
 */
export async function restartCloudRoom(store: EditorStore): Promise<void> {
  const binding = store.getStorageBinding()
  if (!binding || restarting.has(store)) return
  restarting.add(store)
  try {
    // A protocol 1 room that saved every edit leaves its tab showing the stored file.
    const session = roomForStore(store)
    const saved = session?.overlay === null && !session.saves.unsaved()
    leaveCloudRoom(store)
    // A tab that shows the stored revision as it is, as the one that just moved its
    // room to protocol 2, joins again as it is: opening a large file anew holds it twice a while.
    if (!saved || !(await showsStoredRevision(store, binding))) {
      // The tab shows what it downloaded: another tab of the document may still write the local copy.
      await reopenStoredFile(store, await adoptStoredVersion(binding.documentId))
    }
    // The restore is in the history now; the old room closed before it could say so.
    versionsChanged(store)
    await startCloudRoom(store)
  } finally {
    restarting.delete(store)
  }
}

/** Starts the room of every open Cloud document, as tabs open and documents move to Cloud. */
export function watchCloudRooms(): () => void {
  return watch(
    () => {
      // Tabs, their bindings, and sign-ins are reactive; the snapshot carries the stores.
      void allTabs.value
      void cloudConnections.value
      return getTabsSnapshot().map((tab) => [tab.store, tab.store.getStorageBinding()] as const)
    },
    (entries) => {
      for (const [store] of entries) {
        const joining = accountChanged(store) ? rejoinCloudRoom(store) : startCloudRoom(store)
        void joining.catch(() => undefined)
      }
    },
    { immediate: true }
  )
}
