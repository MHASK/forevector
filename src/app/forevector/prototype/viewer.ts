/**
 * Forevector: opening and copying prototype links (`link.ts`). Opening joins the link's room in a
 * tab of its own, read-only when that tab is new, as a person only viewing the prototype needs; a
 * tab already in the room stays as it was. Once the file has come from the room's people, the
 * prototype plays from the link's frame. Copying puts the file in a room first when it is in none,
 * as Share does, so the link has people to get the file from.
 */
import { until } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

import { joinRoom, roomById, roomForStore, shareDocument } from '@/app/collab/rooms'
import type { RoomSession } from '@/app/collab/session'
import { peerTransportSource } from '@/app/collab/transport'
import type { EditorStore } from '@/app/editor/active-store'
import { roomShareURL } from '@/app/forevector/roles/rooms'
import { getTabForStore } from '@/app/tabs'
import { IS_BROWSER, IS_TAURI, WEB_APP_ORIGIN } from '@/constants'

import { prototypeLinkURL, type PrototypeLink } from './link'
import { playerRequest, playerStart, type PlayerRequest } from './player/open'

/** The player a prototype link opened on its own address, with nothing of the editor around it. */
export const linkPlayerRequest = shallowRef<PlayerRequest | null>(null)

export interface OpenPrototypeLinkOptions {
  /** What the new tab is called until the file brings its own name. */
  tabName: string
  /**
   * The link's own address in the browser: the player covers the window and stays open. Otherwise,
   * as when a link is pasted in the desktop app, it opens over the editor and closes as usual.
   */
  standalone: boolean
}

/** Where the link plays: its page and frame when the file has them, else where the player would. */
export function linkStart(
  store: Pick<EditorStore, 'graph' | 'state'>,
  link: Pick<PrototypeLink, 'pageId' | 'startId'>
): PlayerRequest | null {
  const page = link.pageId ? store.graph.getNode(link.pageId) : undefined
  const pageId = page?.type === 'CANVAS' ? page.id : store.state.currentPageId
  const startId = playerStart(store.graph, pageId, [], link.startId)
  return startId ? { pageId, startId } : null
}

/** Plays the prototype once the room's file has arrived; gives up when the tab closes. */
function playWhenReady(session: RoomSession, link: PrototypeLink, standalone: boolean): void {
  const start = computed((): PlayerRequest | 'closed' | null => {
    void session.store.state.sceneVersion
    if (!getTabForStore(session.store)) return 'closed'
    return session.hasDocument.value ? linkStart(session.store, link) : null
  })
  void until(start)
    .toBeTruthy()
    .then((found) => {
      if (found === 'closed') return undefined
      if (standalone) linkPlayerRequest.value = found
      else playerRequest.value = found
      return undefined
    })
}

/** Opens a prototype link; null when its room is no room ID. */
export function openPrototypeLink(
  link: PrototypeLink,
  options: OpenPrototypeLinkOptions
): RoomSession | null {
  const already = roomById(link.roomId) !== undefined
  // Forevector: the viewer joins with the view role, so where peers check passes, the others take
  // nothing it might send.
  const session = joinRoom(link.roomId, { tabName: options.tabName, role: 'view' })
  if (!session) return null
  // Only a tab the link opened is read-only: a tab already editing in the room keeps editing.
  if (!already) session.store.setReadOnly(true)
  playWhenReady(session, link, options.standalone)
  return session
}

/** Why a prototype link cannot be made for a file. */
export type PrototypeLinkProblem = 'not-set-up' | 'server-room' | 'no-frame'

export type PrototypeLinkResult =
  | { ok: true; url: string }
  | { ok: false; problem: PrototypeLinkProblem }

function linkOrigin(): string {
  return IS_TAURI || !IS_BROWSER ? WEB_APP_ORIGIN : window.location.origin
}

/**
 * The prototype link of the file in `store`, from `request`'s frame or where Present would start,
 * from the selected frame or the first flow. A file in no room is shared into one, as Share does,
 * once live sharing is set up. A file kept on a server meets in the server's own room, whose ID
 * never leaves the app, so it has no prototype link.
 */
export async function prototypeLinkFor(
  store: EditorStore,
  request: PlayerRequest | null = null
): Promise<PrototypeLinkResult> {
  const pageId = store.state.currentPageId
  const startId = request ? null : playerStart(store.graph, pageId, store.state.selectedIds)
  const start = request ?? (startId ? { pageId, startId } : null)
  if (!start) return { ok: false, problem: 'no-frame' }
  let session = roomForStore(store)
  if (session && !session.leavable) return { ok: false, problem: 'server-room' }
  if (!session) {
    if ((await peerTransportSource()) === null) return { ok: false, problem: 'not-set-up' }
    session = roomForStore(store) ?? shareDocument(store)
  }
  const link = { roomId: session.roomId, pageId: start.pageId, startId: start.startId }
  // Forevector: the link carries a view pass where the room takes passes from its links.
  const url = await roomShareURL(prototypeLinkURL(linkOrigin(), link), session.roomId, 'view')
  return { ok: true, url }
}
