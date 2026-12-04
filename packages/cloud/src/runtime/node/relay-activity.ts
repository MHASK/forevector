// Forevector: who is in which collaboration room and how much they edit, read on the main thread
// from the relay's socket traffic as it passes to and from the relay worker. It reads only frame
// headers and the ticket's claims, never a document's content, and logs and reports counts: no
// names, emails, or user IDs. The relay itself verifies tickets; a peer counts here once the relay
// welcomed it.
import { logCloud, type CloudLogFields } from '#cloud/server/logging'
import { decodeJwt } from 'jose'
import * as decoding from 'lib0/decoding'

import { COLLAB_ACTIONS } from '@open-pencil/collab'

// The relay's frame tags (`src/contract/relay.ts`).
const CLIENT_AUTH = 0
const CLIENT_MESSAGE = 1
const CLIENT_FRAGMENT = 2
const SERVER_WELCOME = 0

/** How often a room's traffic since the last summary is logged, when it had any. */
export const ROOM_TRAFFIC_LOG_MS = 60_000

/** A room as `/internal/metrics` reports it. */
export type RoomActivitySnapshot = {
  documentId: string
  roomId: string
  /** Open sockets the relay admitted. */
  peers: number
  /** Distinct people and guests among them. */
  users: number
  editors: number
  /** Document updates editors sent since the room opened, and their bytes. */
  updates: number
  updateBytes: number
  /** When an editor last sent a document update, as ISO 8601; null while nobody edited. */
  lastUpdateAt: string | null
  /** When any peer last sent anything, presence included. */
  lastActivityAt: string
  openedAt: string
}

type Ticket = { documentId: string; roomId: string; principal: string; edit: boolean }

type Traffic = {
  updates: number
  updateBytes: number
  syncs: number
  presence: number
  other: number
}

type Room = {
  documentId: string
  roomId: string
  peers: Map<number, { principal: string; edit: boolean }>
  total: Traffic
  window: Traffic
  lastUpdateAt: number | null
  lastActivityAt: number
  openedAt: number
}

type Peer = {
  ticket: Ticket | null
  room: Room | null
  joinedAt: number
  /** The namespace and bytes of the fragmented frame arriving, if one is. */
  fragment: { namespace: string; bytes: number } | null
}

const emptyTraffic = (): Traffic => ({
  updates: 0,
  updateBytes: 0,
  syncs: 0,
  presence: 0,
  other: 0
})

/** The claims the relay acts on, read without verifying: only a welcomed peer's are counted. */
function readTicket(token: string): Ticket | null {
  const { documentId, roomId, principal, permission } = decodeJwt(token)
  if (typeof documentId !== 'string' || typeof roomId !== 'string') return null
  const who = principal as { kind?: string; userId?: string; guestId?: string } | undefined
  const key = who?.kind === 'user' ? `user:${who.userId}` : `guest:${who?.guestId}`
  return { documentId, roomId, principal: key, edit: permission === 'edit' }
}

export type RoomActivityOptions = {
  /** Whether joins, departures, and traffic summaries are logged (`[collaboration] activity_logs`). */
  log: boolean
  now?: () => number
  write?: (message: string, fields: CloudLogFields) => void
}

export type RoomActivity = ReturnType<typeof createRoomActivity>

export function createRoomActivity(options: RoomActivityOptions) {
  const now = options.now ?? Date.now
  const write = options.write ?? ((message, fields) => logCloud('info', message, fields))
  const peers = new Map<number, Peer>()
  const rooms = new Map<string, Room>()

  function log(message: string, room: Room, fields: CloudLogFields = {}) {
    if (!options.log) return
    write(message, {
      source: 'relay',
      documentId: room.documentId,
      peers: room.peers.size,
      users: distinctUsers(room),
      ...fields
    })
  }

  const distinctUsers = (room: Room) =>
    new Set([...room.peers.values()].map((peer) => peer.principal)).size

  function count(peer: Peer, namespace: string, bytes: number) {
    const room = peer.room
    if (!room) return
    const at = now()
    room.lastActivityAt = at
    for (const traffic of [room.total, room.window]) {
      if (namespace === COLLAB_ACTIONS.yjsUpdate) {
        traffic.updates++
        traffic.updateBytes += bytes
      } else if (namespace === COLLAB_ACTIONS.syncReply) traffic.syncs++
      else if (namespace === COLLAB_ACTIONS.awareness || namespace.endsWith(':presence')) {
        traffic.presence++
      } else traffic.other++
    }
    if (namespace === COLLAB_ACTIONS.yjsUpdate) room.lastUpdateAt = at
  }

  function received(id: number, data: Uint8Array) {
    const peer = peers.get(id)
    if (!peer) return
    const decoder = decoding.createDecoder(data)
    const tag = decoding.readVarUint(decoder)
    if (tag === CLIENT_AUTH) {
      // A refreshed ticket of a peer already in a room keeps it in that room.
      if (!peer.room) peer.ticket = readTicket(decoding.readVarString(decoder))
    } else if (tag === CLIENT_MESSAGE) {
      count(peer, decoding.readVarString(decoder), data.byteLength)
    } else if (tag === CLIENT_FRAGMENT) {
      const more = decoding.readVarUint(decoder) === 1
      const chunk = decoding.readVarUint8Array(decoder)
      if (!peer.fragment) {
        const inner = decoding.createDecoder(chunk)
        if (decoding.readVarUint(inner) !== CLIENT_MESSAGE) return
        peer.fragment = { namespace: decoding.readVarString(inner), bytes: 0 }
      }
      peer.fragment.bytes += chunk.byteLength
      if (!more) {
        count(peer, peer.fragment.namespace, peer.fragment.bytes)
        peer.fragment = null
      }
    }
  }

  function sent(id: number, data: Uint8Array) {
    const peer = peers.get(id)
    if (!peer || peer.room || !peer.ticket || data[0] !== SERVER_WELCOME) return
    const { ticket } = peer
    const at = now()
    let room = rooms.get(ticket.roomId)
    if (!room) {
      room = {
        documentId: ticket.documentId,
        roomId: ticket.roomId,
        peers: new Map(),
        total: emptyTraffic(),
        window: emptyTraffic(),
        lastUpdateAt: null,
        lastActivityAt: at,
        openedAt: at
      }
      rooms.set(ticket.roomId, room)
    }
    room.peers.set(id, { principal: ticket.principal, edit: ticket.edit })
    peer.room = room
    peer.joinedAt = at
    log('Collaboration room joined', room, { permission: ticket.edit ? 'edit' : 'view' })
  }

  return {
    /** A socket the relay took; its id names it in the other calls. */
    opened(id: number) {
      peers.set(id, { ticket: null, room: null, joinedAt: now(), fragment: null })
    },
    /** A message from the socket to the relay. Unreadable bytes are the relay's to refuse. */
    received(id: number, data: Uint8Array) {
      try {
        received(id, data)
      } catch {
        const peer = peers.get(id)
        if (peer) peer.fragment = null
      }
    },
    /** A message from the relay to the socket. */
    sent(id: number, data: Uint8Array) {
      sent(id, data)
    },
    closed(id: number) {
      const peer = peers.get(id)
      peers.delete(id)
      const room = peer?.room
      if (!peer || !room) return
      room.peers.delete(id)
      log('Collaboration room left', room, {
        connectedSeconds: Math.round((now() - peer.joinedAt) / 1000)
      })
      if (room.peers.size === 0) rooms.delete(room.roomId)
    },
    /** Logs each room's traffic since the last summary, for rooms that had any. */
    summarize() {
      for (const room of rooms.values()) {
        const { window } = room
        if (window.updates + window.syncs + window.presence + window.other === 0) continue
        log('Collaboration room traffic', room, { ...window })
        room.window = emptyTraffic()
      }
    },
    snapshot(): RoomActivitySnapshot[] {
      return [...rooms.values()].map((room) => ({
        documentId: room.documentId,
        roomId: room.roomId,
        peers: room.peers.size,
        users: distinctUsers(room),
        editors: [...room.peers.values()].filter((peer) => peer.edit).length,
        updates: room.total.updates,
        updateBytes: room.total.updateBytes,
        lastUpdateAt: room.lastUpdateAt === null ? null : new Date(room.lastUpdateAt).toISOString(),
        lastActivityAt: new Date(room.lastActivityAt).toISOString(),
        openedAt: new Date(room.openedAt).toISOString()
      }))
    }
  }
}
