import { basePositions, roomBaseHash, type RoomBase } from '@onnich/collab'
import { exportFigFile } from '@onnich/core/io/formats/fig'
import { abortReason, sleep } from '@onnich/std/timing'

import type { RoomSession } from '@/app/collab/session'
import { readFigDocument } from '@/app/document/io/fig'
import type { EditorStore } from '@/app/editor/session'
import { figFile } from '@/app/tabs/open/fig'
import { showImportedGraph } from '@/app/tabs/open/show'

/**
 * A peer-to-peer room on protocol 2, with no server to keep its file. The first peer
 * writes its document as the room's base file and sends it to the peers that ask, by its sha256;
 * each peer that joins opens the base it was sent, checked against that hash, and then takes the
 * room's edits over it, so the room never carries the document's layers.
 */

/** How long a joining peer waits between asking the room's peers for its file. */
const BASE_RETRY_MS = 2_000

/** The base files joined rooms' tabs are getting, to stop when a tab leaves its room. */
const baseLoads = new WeakMap<RoomSession, AbortController>()

/** The options a peer-to-peer room opens on protocol 2 with: its base comes later, by hash. */
export const PEER_ROOM_OVERLAY = {}

/**
 * Makes a new room protocol 2 over the tab's document: written as a file, whose layers sit where
 * every peer that opens it puts them, and sent to the peers that ask. The tab is read-only
 * meanwhile, so no edit falls between the file and the room.
 */
export async function shareRoomBase(store: EditorStore, session: RoomSession): Promise<void> {
  const overlay = session.overlay
  if (!overlay) return
  const readOnly = store.state.hostRestrictions.readOnly
  store.setReadOnly(true)
  try {
    const graph = overlay.graph()
    const bytes = await exportFigFile(graph, {
      positions: basePositions(graph),
      documentName: store.state.documentName
    })
    const base: RoomBase = { hash: await roomBaseHash(bytes), epoch: 0 }
    overlay.serveBase(base.hash, bytes)
    const joined = overlay.enter(base)
    if (joined.kind === 'other-base') {
      console.warn('[Rooms] The room already holds another document; this tab shows its own')
    }
  } finally {
    store.setReadOnly(readOnly)
  }
}

/** The room's base once a peer has made it protocol 2; at once when it already is. */
function roomBase(session: RoomSession, signal: AbortSignal): Promise<RoomBase> {
  const meta = session.ydoc.getMap('meta2')
  return new Promise((resolve, reject) => {
    const check = () => {
      const base = session.overlay?.base()
      if (!base) return
      meta.unobserve(check)
      resolve(base)
    }
    signal.addEventListener('abort', () => {
      meta.unobserve(check)
      reject(abortReason(signal))
    })
    meta.observe(check)
    check()
  })
}

/**
 * Opens a joined room's document in its tab: the room's base file, from the peers there, checked
 * against the hash the room names, and then the room's edits over it. Stops with `signal`.
 */
async function openRoomBase(
  store: EditorStore,
  session: RoomSession,
  signal: AbortSignal
): Promise<void> {
  const overlay = session.overlay
  if (!overlay) return
  const base = await roomBase(session, signal)
  let bytes: Uint8Array | null = null
  while (!bytes) {
    signal.throwIfAborted()
    bytes = await overlay.fetchBase(base.hash).catch(() => null)
    if (!bytes) await sleep(BASE_RETRY_MS)
  }
  signal.throwIfAborted()
  const name = store.state.documentName
  const graph = await readFigDocument(figFile(bytes, name), signal)
  // The room's screen covers the canvas until the tab joins, so the page is placed in view once
  // the canvas first shows, not waited on to be drawn.
  await showImportedGraph(store, graph, undefined, undefined, { activate: false })
  signal.throwIfAborted()
  overlay.serveBase(base.hash, bytes)
  overlay.enter(base)
}

/** Opens a joined room's document in its tab once a peer sends it, until the tab leaves. */
export function followRoomBase(store: EditorStore, session: RoomSession) {
  if (!session.overlay) return
  const loading = new AbortController()
  baseLoads.set(session, loading)
  void openRoomBase(store, session, loading.signal).catch((error: unknown) => {
    if (!loading.signal.aborted) console.warn('[Rooms] Opening the room’s file failed:', error)
  })
}

/** Stops getting a room's file for a tab that left it. */
export function stopRoomBase(session: RoomSession) {
  baseLoads.get(session)?.abort()
  baseLoads.delete(session)
}
