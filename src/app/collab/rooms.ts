import { computed, shallowRef, watch } from 'vue'

import type { JoinCollabRoom, OverlayRoomOptions, PeerRole, RoomImageStore } from '@onnich/collab'

import { generateRoomId } from '@/app/collab/awareness'
import { isRoomId } from '@/app/collab/room/id'
import { openRoomSession, type RoomIdentity, type RoomSession } from '@/app/collab/session'
import type { EditorStore } from '@/app/editor/active-store'
import type { RoomRoleAccess } from '@/app/forevector/roles/access'
import { roomAccessFor, takeRoomKey } from '@/app/forevector/roles/rooms'
import {
  followRoomBase,
  PEER_ROOM_OVERLAY,
  shareRoomBase,
  stopRoomBase
} from '@/app/forevector/rooms/peer'
import { activeTab, allTabs, closeTab, createTab, getTabForStore, switchTab } from '@/app/tabs'

/**
 * Rooms by tab. A room is a document: joining opens it in a tab of its own, and only Share
 * puts an existing tab's document into a room. Every room tab keeps its own session, so several
 * rooms can be live at once and keep syncing in the background.
 */
const sessions = shallowRef<readonly RoomSession[]>([])

/** Tabs that left a room they joined and kept its document as a local copy. */
const leftRooms = shallowRef<readonly EditorStore[]>([])

export const activeRoom = computed(() => {
  const store = activeTab.value?.store
  return store ? roomForStore(store) : undefined
})

export const activeTabLeftRoom = computed(() => {
  const store = activeTab.value?.store
  return store ? leftRooms.value.includes(store) : false
})

export function roomForStore(store: EditorStore): RoomSession | undefined {
  return sessions.value.find((session) => session.store === store)
}

export function roomById(roomId: string): RoomSession | undefined {
  return sessions.value.find((session) => session.roomId === roomId)
}

function addSession(session: RoomSession) {
  sessions.value = [...sessions.value, session]
  leftRooms.value = leftRooms.value.filter((store) => store !== session.store)
}

function removeSession(session: RoomSession) {
  stopRoomBase(session) // A joined tab stops getting the room's file.
  session.dispose()
  sessions.value = sessions.value.filter((candidate) => candidate !== session)
}

/**
 * Puts a tab's document into a new room, or returns the room it is already in. A new
 * room is named by a key this device holds, so its links carry their own access.
 */
export function shareDocument(
  store: EditorStore,
  roomId?: string,
  { access }: { access?: RoomRoleAccess } = {}
): RoomSession {
  const existing = roomForStore(store)
  if (existing) return existing
  const id = roomId ?? takeRoomKey() ?? generateRoomId()
  // A project's, a link's, or a test server's passes hold the peers to their roles.
  const session = openRoomSession({
    roomId: id,
    store,
    origin: 'shared',
    access: access ?? roomAccessFor(id),
    // Protocol 2: the room holds edits over a file the peers send each other.
    overlay: PEER_ROOM_OVERLAY
  })
  addSession(session)
  void shareRoomBase(store, session)
  return session
}

/**
 * Puts a tab's stored document into its server's room. The tab stays that document; what the room
 * already holds arrives through the connection, and an empty room is seeded by whoever asks. The
 * tab is the device's own identity there unless the server names it.
 */
export function openDocumentRoom(
  store: EditorStore,
  roomId: string,
  transport: JoinCollabRoom,
  identity?: RoomIdentity,
  images?: RoomImageStore,
  // A room on protocol 2, over the stored file the tab opened.
  overlay?: OverlayRoomOptions
): RoomSession {
  const existing = roomForStore(store)
  if (existing?.roomId === roomId) return existing
  // A room the document was shared into by hand gives way to its own; leaving keeps the document.
  if (existing) leaveRoom(existing)
  const session = openRoomSession({
    roomId,
    store,
    origin: 'shared',
    joinRoom: transport,
    holdsDocument: true,
    leavable: false,
    identity,
    images,
    // The document's server keeps its comments, and every tab fetches them from there.
    commentsOnServer: true,
    overlay
  })
  addSession(session)
  return session
}

export interface JoinRoomOptions {
  /** What the new tab is called until the room's document brings its own name. */
  tabName: string
  transport?: JoinCollabRoom
  /**
   * Joins in a tab behind the one in front, which stays in front, as a merge into a
   * room's document does for a person not in it.
   */
  background?: boolean
  /**
   * The most the new tab does in the room, as a prototype link's viewer only views;
   * where peers check passes, the others hold it to that too.
   */
  role?: PeerRole
  /** The room's access, in place of the one it has on this device. */
  access?: RoomRoleAccess
}

/**
 * Opens a room in a tab of its own, or switches to the tab already showing it. Null when the
 * ID is not a room ID. The new tab shows the joining screen until the room's document arrives.
 */
export function joinRoom(
  roomId: string,
  { tabName, transport, background = false, role, access }: JoinRoomOptions
): RoomSession | null {
  if (!isRoomId(roomId)) return null
  const existing = roomById(roomId)
  if (existing) {
    const tab = getTabForStore(existing.store)
    if (tab && !background) switchTab(tab.id)
    return existing
  }
  const tab = createTab(undefined, undefined, { activate: !background })
  tab.store.state.documentName = tabName
  const session = openRoomSession({
    roomId,
    store: tab.store,
    origin: 'joined',
    joinRoom: transport,
    access: access ?? (transport ? undefined : roomAccessFor(roomId, role)),
    role,
    // Protocol 2, over the file a peer sends this tab (`forevector/rooms/peer.ts`).
    overlay: PEER_ROOM_OVERLAY
  })
  addSession(session)
  followRoomBase(tab.store, session)
  return session
}

/**
 * Leaves a room. A tab that shared its document goes back to being that document. A tab that
 * joined keeps the room's document as a local unsaved copy, or closes when nothing arrived.
 */
export function leaveRoom(session: RoomSession): void {
  removeSession(session)
  if (session.origin === 'shared') return
  const tab = getTabForStore(session.store)
  if (!tab) return
  if (session.hasDocument.value) {
    leftRooms.value = [...leftRooms.value, session.store]
    return
  }
  void closeTab(tab.id, 'discard')
}

export function dismissLeftRoomNote(store: EditorStore): void {
  leftRooms.value = leftRooms.value.filter((candidate) => candidate !== store)
}

// A closed tab takes its room with it.
watch(allTabs, () => {
  for (const session of sessions.value) {
    if (!getTabForStore(session.store)) removeSession(session)
  }
  leftRooms.value = leftRooms.value.filter((store) => getTabForStore(store) !== undefined)
})
