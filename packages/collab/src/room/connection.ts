import * as decoding from 'lib0/decoding'
import * as awarenessProtocol from 'y-protocols/awareness'
import * as Y from 'yjs'

import { roleAdmitsUpdate, type PeerRole, type RoomAccess } from './access'
import { IMMEDIATE_PACE, type RemoteApplyPace } from './pace'
import {
  COLLAB_ACTIONS,
  encodeSyncReply,
  decodeRoomUpdate,
  MAX_COLLAB_MESSAGE_BYTES,
  RELAY_SERVER_PEER,
  REMOTE_BACKLOG_ORIGIN,
  REMOTE_ORIGIN
} from './protocol'
import type { CollabAction, JoinCollabRoom } from './transport'

export type CollabConnectionOptions = {
  roomId: string
  ydoc: Y.Doc
  awareness: awarenessProtocol.Awareness
  updatePeersList: () => void
  joinRoom: JoinCollabRoom
  /** The most a peer's update may decode to; `MAX_COLLAB_MESSAGE_BYTES` unless a test lowers it. */
  maxMessageBytes?: number
  /**
   * How peers show their roles in a room with no server between them. With it, a
   * peer gets the document and its presence shows only once its pass checks out, and only until
   * the pass runs out; its document writes are taken only as far as its role allows
   * (`./access.ts`). Without it, as through the relay, which checks them itself, every peer's
   * writes are taken.
   */
  access?: RoomAccess
  /**
   * The room protocol this peer follows, which it says to every peer that joins; a
   * peer that says another is refused: its writes are dropped and it is sent no state.
   */
  roomProtocol?: number
  /**
   * When peers' live updates apply (`./pace.ts`); at once by default. Sync replies,
   * which bring the room's document as it stood, always apply at once.
   */
  pace?: RemoteApplyPace
}

export type CollabRoomConnection = {
  room: ReturnType<JoinCollabRoom>
  sendYjsUpdate: (data: Uint8Array, peerId?: string) => void
  sendAwareness: (data: Uint8Array, peerId?: string) => void
  sendSyncStep1: (data: Uint8Array, peerId?: string) => void
  /** What agents preview while they stream, apart from presence. */
  agentPreview: CollabAction
  /** Asking whoever saves the room's document to upload it now. */
  upload: CollabAction
  /** Design tools apps run through this tab, between it and the relay (`app/cloud/rooms/agent-tools.ts`). */
  agentTools: CollabAction
  /** A protocol 2 room's base file, between peers (`overlay/base-exchange.ts`). */
  roomBase: CollabAction
  /** Whether a peer said it follows another room protocol than this one. */
  isRefused: (peerId: string) => boolean
  /** Follow peers joining the room, the relay each time this tab reaches it; returns the unsubscribe. */
  onPeerJoin: (handler: (peerId: string) => void) => () => void
  /** Follow peers leaving the room; returns the unsubscribe. */
  onPeerLeave: (handler: (peerId: string) => void) => () => void
  /** The peer whose awareness carries a presence client, so media reaches the right person. */
  peerForClient: (clientId: number) => string | undefined
  /** Follow peers answering this tab's state with theirs; returns the unsubscribe. */
  onSynced: (handler: (peerId: string) => void) => () => void
  /** Follow the server saying the document's version history changed; returns the unsubscribe. */
  onVersionsChanged: (handler: () => void) => () => void
  /** Follow the server saying one of the document's comment threads changed, by its ID. */
  onCommentsChanged: (handler: (threadId: string) => void) => () => void
  /**
   * The role a peer's pass showed, in a room that checks them; undefined before its
   * pass has checked out, and in a room that does not check.
   */
  roleOf: (peerId: string) => PeerRole | undefined
  /**
   * Whose pass a peer showed, as its signer vouches (`PeerGrant.subject`), so the same person
   * is known across their visits; undefined while its pass names nobody or has not checked out.
   */
  subjectOf: (peerId: string) => string | undefined
  /**
   * The peer whose update is being applied, while its transaction runs, so a change
   * that names no writer of its own, as a deletion, can still be told apart by who sent it.
   */
  sender: () => string | undefined
  /** Stops the timers that end peers' passes, before the room is left. */
  close: () => void
}

/** The longest one timer waits; a pass that ends later is checked again after it. */
const MAX_TIMER_MS = 2 ** 31 - 1
/** How many presence messages are kept from a peer whose pass has not checked out yet. */
const MAX_HELD_PRESENCE = 20

type AwarenessEntry = { clientId: number; removed: boolean }

/**
 * What a peer sent, inflated first when `compressed`, as a sync reply is. An update past `limit`
 * is dropped with a warning; data that does not inflate came from a build that does not share
 * this room's format, or from a broken peer, and is dropped rather than thrown from the
 * transport's handler.
 */
function decodeRemote(
  data: Uint8Array,
  { limit, peerId, compressed = false }: { limit: number; peerId: string; compressed?: boolean }
): Uint8Array | null {
  try {
    const update = decodeRoomUpdate(data, { limit, compressed })
    if (!update) console.warn(`[Collab] Dropped an update from peer ${peerId} past ${limit} bytes`)
    return update
  } catch {
    return null
  }
}

/**
 * Applies a peer's decoded update; one that does not decode is dropped. Returns whether it applied.
 * A sync reply's is the room's backlog, applied as such (`REMOTE_BACKLOG_ORIGIN`).
 */
function applyRemote(ydoc: Y.Doc, update: Uint8Array, backlog = false): boolean {
  try {
    Y.applyUpdateV2(ydoc, update, backlog ? REMOTE_BACKLOG_ORIGIN : REMOTE_ORIGIN)
    return true
  } catch {
    return false
  }
}

function awarenessEntries(data: Uint8Array): AwarenessEntry[] {
  try {
    const decoder = decoding.createDecoder(data)
    const count = decoding.readVarUint(decoder)
    const entries: AwarenessEntry[] = []
    for (let index = 0; index < count; index++) {
      const clientId = decoding.readVarUint(decoder)
      decoding.readVarUint(decoder)
      entries.push({ clientId, removed: decoding.readVarString(decoder) === 'null' })
    }
    return entries
  } catch {
    return []
  }
}

export function connectCollabRoom({
  roomId,
  ydoc,
  awareness,
  updatePeersList,
  joinRoom,
  maxMessageBytes = MAX_COLLAB_MESSAGE_BYTES,
  access,
  roomProtocol,
  pace = IMMEDIATE_PACE
}: CollabConnectionOptions): CollabRoomConnection {
  const room = joinRoom(roomId)
  const [sendYjsUpdate, getUpdate] = room.makeAction(COLLAB_ACTIONS.yjsUpdate)
  const [sendAwareness, getAwareness] = room.makeAction(COLLAB_ACTIONS.awareness)
  const [sendSyncStep1, getSyncStep1] = room.makeAction(COLLAB_ACTIONS.syncStep1)
  const [sendSyncReply, getSyncReply] = room.makeAction(COLLAB_ACTIONS.syncReply)
  const agentPreview = room.makeAction(COLLAB_ACTIONS.agentPreview)
  const upload = room.makeAction(COLLAB_ACTIONS.upload)
  const agentTools = room.makeAction(COLLAB_ACTIONS.agentTools)
  const [, getVersions] = room.makeAction(COLLAB_ACTIONS.versions)
  const [, getComments] = room.makeAction(COLLAB_ACTIONS.comments)
  const [sendPass, getPass] = room.makeAction(COLLAB_ACTIONS.roomPass)
  // The room protocol each peer says it follows, and the base file between peers.
  const [sendHello, getHello] = room.makeAction(COLLAB_ACTIONS.roomHello)
  const roomBase = room.makeAction(COLLAB_ACTIONS.roomBase)
  const refused = new Set<string>()
  getHello((data, peerId) => {
    const said = data.length === 1 ? data[0] : undefined
    if (roomProtocol === undefined || said === roomProtocol) return
    if (!refused.has(peerId)) {
      console.warn(`[Collab] Refused peer ${peerId} on room protocol ${said}, not ${roomProtocol}`)
    }
    refused.add(peerId)
  })
  // A transport keeps one join and one leave handler, so the connection shares them with its users.
  const joinHandlers = new Set<(peerId: string) => void>()
  const leaveHandlers = new Set<(peerId: string) => void>()
  const syncedHandlers = new Set<(peerId: string) => void>()
  const versionsHandlers = new Set<() => void>()
  const commentsHandlers = new Set<(threadId: string) => void>()

  const awarenessClientsByPeer = new Map<string, Set<number>>()

  // Each peer's role once its pass checked out, and the peers whose document writes
  // were dropped, before their pass or past their role, to ask for their state again later. In a
  // room that checks passes, a peer whose pass has not checked out, or ran out, gets nothing of
  // the document: what it asks for waits, and so does its presence.
  const roles = new Map<string, PeerRole>()
  const subjects = new Map<string, string>()
  const askAgain = new Set<string>()
  const expiries = new Map<string, ReturnType<typeof setTimeout>>()
  const waitingSync = new Map<string, Uint8Array>()
  const heldPresence = new Map<string, Uint8Array[]>()
  const dropped = new Set<string>()
  const connected = new Set<string>()

  /** Asks a peer for whatever of the document this one lacks. */
  function requestState(peerId: string) {
    sendSyncStep1(Y.encodeStateVector(ydoc), peerId)
  }

  /**
   * Takes a peer's document write as far as the room lets it: all of it without `access`, all of
   * it from an editor, a commenter's only when it changes nothing but comments, and nothing from a
   * viewer or from a peer whose pass has not checked out yet. Returns whether it applied.
   */
  function admit(peerId: string, data: Uint8Array, compressed: boolean): boolean {
    const update = admissible(peerId, data, compressed)
    if (!update) return false
    if (!applyFrom(peerId, update, compressed)) return false
    const role = roles.get(peerId)
    if (compressed) askAgain.delete(peerId)
    if (role === 'edit' && compressed) {
      for (const waiting of askAgain) if (roles.get(waiting) === 'comment') requestState(waiting)
    }
    return true
  }

  /** A peer's document write decoded, when the room takes it (`admit`); null when it doesn't. */
  function admissible(peerId: string, data: Uint8Array, compressed: boolean): Uint8Array | null {
    if (refused.has(peerId)) return null
    const update = decodeRemote(data, { limit: maxMessageBytes, peerId, compressed })
    if (!update) return null
    if (!access) return update
    const role = roles.get(peerId)
    if (role === 'view') {
      console.warn(`[Collab] Dropped a write from view-only peer ${peerId}`)
      return null
    }
    if (role === undefined || !roleAdmitsUpdate(role, ydoc, update)) {
      // The peer's state is asked for again once its pass checks out, or once an editor's has
      // brought what a commenter's reply was built on.
      askAgain.add(peerId)
      if (role) console.warn(`[Collab] Dropped a write from ${role} peer ${peerId}`)
      return null
    }
    return update
  }

  // Peers' live updates waiting for their turn (`pace`), by peer in arrival order.
  const queued = new Map<string, Uint8Array[]>()
  let draining = false
  let left = false

  function receiveLive(peerId: string, data: Uint8Array) {
    if (pace === IMMEDIATE_PACE) {
      admit(peerId, data, false)
      return
    }
    const waiting = queued.get(peerId)
    if (waiting) waiting.push(data)
    else queued.set(peerId, [data])
    if (draining) return
    draining = true
    pace.schedule(drain)
  }

  /** Applies queued updates, each peer's together as one, until the frame's share is used. */
  function drain() {
    draining = false
    if (left) return
    for (const [peerId, batch] of queued) {
      queued.delete(peerId)
      const updates = batch.flatMap((data) => admissible(peerId, data, false) ?? [])
      if (updates.length === 1) applyFrom(peerId, updates[0], false)
      else if (updates.length > 1) applyFrom(peerId, Y.mergeUpdatesV2(updates), false)
      if (queued.size > 0 && pace.shouldYield()) {
        draining = true
        pace.schedule(drain)
        return
      }
    }
  }

  let sending: string | undefined
  function applyFrom(peerId: string, update: Uint8Array, backlog: boolean): boolean {
    sending = peerId
    try {
      return applyRemote(ydoc, update, backlog)
    } finally {
      sending = undefined
    }
  }

  /** Whether a peer gets the document: always without `access`, else once its pass checked out. */
  function admitted(peerId: string): boolean {
    return !access || roles.has(peerId)
  }

  function applyPresence(peerId: string, data: Uint8Array) {
    // A peer also relays removals of clients it timed out, which are not its own.
    const clients = awarenessClientsByPeer.get(peerId) ?? new Set<number>()
    for (const { clientId, removed } of awarenessEntries(data)) {
      if (removed) clients.delete(clientId)
      else clients.add(clientId)
    }
    awarenessClientsByPeer.set(peerId, clients)
    awarenessProtocol.applyAwarenessUpdate(awareness, data, REMOTE_ORIGIN)
  }

  function forgetPresence(peerId: string) {
    const remoteClients = [...(awarenessClientsByPeer.get(peerId) ?? [])]
    awarenessClientsByPeer.delete(peerId)
    awarenessProtocol.removeAwarenessStates(awareness, remoteClients, 'peer-left')
  }

  /** A peer whose pass ran out gets nothing more, and its writes and presence wait for a new one. */
  function dropPeer(peerId: string) {
    expiries.delete(peerId)
    subjects.delete(peerId)
    if (!roles.delete(peerId)) return
    dropped.add(peerId)
    console.warn(`[Collab] The pass of peer ${peerId} ran out`)
    forgetPresence(peerId)
    updatePeersList()
  }

  function expireAt(peerId: string, expiresAt: number | undefined) {
    clearTimeout(expiries.get(peerId))
    expiries.delete(peerId)
    if (expiresAt === undefined) return
    const wait = expiresAt - Date.now()
    if (wait <= 0) {
      dropPeer(peerId)
      return
    }
    expiries.set(
      peerId,
      setTimeout(() => expireAt(peerId, expiresAt), Math.min(wait, MAX_TIMER_MS))
    )
  }

  /** A peer whose pass just checked out gets what it asked for meanwhile, and shows. */
  function welcome(peerId: string) {
    const stateVector = waitingSync.get(peerId)
    waitingSync.delete(peerId)
    // After a gap, everything: what was sent while its pass had run out never reached it.
    if (dropped.delete(peerId)) sendSyncReply(encodeSyncReply(ydoc, new Uint8Array([0])), peerId)
    else if (stateVector) sendSyncReply(encodeSyncReply(ydoc, stateVector), peerId)
    sendAwareness(awarenessProtocol.encodeAwarenessUpdate(awareness, [awareness.clientID]), peerId)
    for (const data of heldPresence.get(peerId) ?? []) applyPresence(peerId, data)
    heldPresence.delete(peerId)
  }

  function presentTo(peerId: string) {
    if (!access) return
    void access
      .present(peerId, room.selfId)
      .then((proof) => {
        if (proof && connected.has(peerId)) sendPass(proof, peerId)
        return undefined
      })
      .catch(() => undefined)
  }

  getPass((data, peerId) => {
    if (!access) return
    void access
      .verify(data, peerId, room.selfId)
      .then((grant) => {
        if (!grant || !connected.has(peerId)) return undefined
        const fresh = !roles.has(peerId)
        roles.set(peerId, grant.role)
        if (grant.subject) subjects.set(peerId, grant.subject)
        else subjects.delete(peerId)
        expireAt(peerId, grant.expiresAt)
        if (!roles.has(peerId)) return undefined
        if (fresh) welcome(peerId)
        if (grant.role !== 'view' && askAgain.delete(peerId)) requestState(peerId)
        updatePeersList()
        return undefined
      })
      .catch(() => undefined)
  })

  getUpdate((data, peerId) => {
    receiveLive(peerId, data)
  })

  getAwareness((data, peerId) => {
    if (admitted(peerId)) {
      applyPresence(peerId, data)
      return
    }
    const held = heldPresence.get(peerId) ?? []
    held.push(data)
    if (held.length > MAX_HELD_PRESENCE) held.shift()
    heldPresence.set(peerId, held)
  })

  getVersions((_data, peerId) => {
    if (peerId !== RELAY_SERVER_PEER) return
    for (const handler of versionsHandlers) handler()
  })
  getComments((data, peerId) => {
    if (peerId !== RELAY_SERVER_PEER) return
    const threadId = new TextDecoder().decode(data)
    for (const handler of commentsHandlers) handler(threadId)
  })

  getSyncStep1((stateVector, peerId) => {
    if (refused.has(peerId)) return
    if (admitted(peerId)) sendSyncReply(encodeSyncReply(ydoc, stateVector), peerId)
    else waitingSync.set(peerId, stateVector)
  })

  getSyncReply((data, peerId) => {
    if (!admit(peerId, data, true)) return
    for (const handler of syncedHandlers) handler(peerId)
  })

  ydoc.on('updateV2', (update: Uint8Array, origin: unknown) => {
    if (origin === REMOTE_ORIGIN || origin === REMOTE_BACKLOG_ORIGIN) return
    if (!access) sendYjsUpdate(update)
    else for (const peerId of roles.keys()) sendYjsUpdate(update, peerId)
  })

  awareness.on(
    'update',
    (
      { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown
    ) => {
      if (origin === REMOTE_ORIGIN || origin === 'peer-left') return
      const changedClients = [...added, ...updated, ...removed]
      const encodedUpdate = awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients)
      if (!access) sendAwareness(encodedUpdate)
      else for (const peerId of roles.keys()) sendAwareness(encodedUpdate, peerId)
    }
  )

  room.onPeerJoin((peerId) => {
    connected.add(peerId)
    // The relay holds a room to its protocol by the tickets it gives, so only peers hear it.
    if (roomProtocol !== undefined && peerId !== RELAY_SERVER_PEER) {
      sendHello(new Uint8Array([roomProtocol]), peerId)
    }
    sendSyncStep1(Y.encodeStateVector(ydoc), peerId)
    // Where passes are checked, presence waits for the peer's to check out.
    if (!access) {
      sendAwareness(
        awarenessProtocol.encodeAwarenessUpdate(awareness, [awareness.clientID]),
        peerId
      )
    }
    // This peer's pass, made for the one who joined alone.
    presentTo(peerId)
    for (const handler of joinHandlers) handler(peerId)
  })

  room.onPeerLeave((peerId) => {
    connected.delete(peerId)
    refused.delete(peerId)
    roles.delete(peerId)
    subjects.delete(peerId)
    askAgain.delete(peerId)
    clearTimeout(expiries.get(peerId))
    expiries.delete(peerId)
    waitingSync.delete(peerId)
    heldPresence.delete(peerId)
    dropped.delete(peerId)
    forgetPresence(peerId)
    updatePeersList()
    for (const handler of leaveHandlers) handler(peerId)
  })

  // A renewed pass is shown to everyone again before the old one runs out.
  const stopRenewing = access?.onRenew?.(() => {
    for (const peerId of connected) presentTo(peerId)
  })

  return {
    room,
    sendYjsUpdate,
    sendAwareness,
    sendSyncStep1,
    agentPreview,
    upload,
    agentTools,
    roomBase,
    isRefused: (peerId) => refused.has(peerId),
    onPeerJoin(handler) {
      joinHandlers.add(handler)
      return () => joinHandlers.delete(handler)
    },
    onPeerLeave(handler) {
      leaveHandlers.add(handler)
      return () => leaveHandlers.delete(handler)
    },
    onSynced(handler) {
      syncedHandlers.add(handler)
      return () => syncedHandlers.delete(handler)
    },
    onVersionsChanged(handler) {
      versionsHandlers.add(handler)
      return () => versionsHandlers.delete(handler)
    },
    onCommentsChanged(handler) {
      commentsHandlers.add(handler)
      return () => commentsHandlers.delete(handler)
    },
    peerForClient(clientId) {
      for (const [peerId, clients] of awarenessClientsByPeer) {
        if (clients.has(clientId)) return peerId
      }
      return undefined
    },
    roleOf: (peerId) => roles.get(peerId),
    subjectOf: (peerId) => subjects.get(peerId),
    sender: () => sending,
    close() {
      stopRenewing?.()
      for (const timer of expiries.values()) clearTimeout(timer)
      expiries.clear()
      // Peers' updates still waiting for their turn go with the room.
      left = true
      queued.clear()
    }
  }
}
