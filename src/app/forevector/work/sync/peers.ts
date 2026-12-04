/**
 * Forevector: a project space's peer-to-peer sync. A project's editors meet in one room
 * (`fv:space:<projectId>:<epoch>`, its password the room key only editors get from the server)
 * and sync the space over the same protocol a file's room uses (`connectCollabRoom`). The space's
 * previews travel in the same room on channels of their own, and never reach the server.
 *
 * Admission: until Phase 2c.1's tickets let peers prove their role to each other, the room key
 * is the gate. `admits` is the seam those tickets fill: sync data from a peer it turns away (a
 * viewer, once roles are known) is dropped before it reaches the space.
 */
import { noop } from 'es-toolkit'
import { Awareness } from 'y-protocols/awareness'
import type * as Y from 'yjs'

import {
  COLLAB_ACTIONS,
  connectCollabRoom,
  type CollabRoomConnection,
  type CollabRoomTransport
} from '@open-pencil/collab'

import type { WorkActor } from '../types'

/** What a member's device says about itself in a space's room. */
export interface SpacePresence {
  readonly user: string
  readonly device: string
}

type PeerHandler = (peerId: string) => void

/**
 * One room carrying several channels, each a transport of its own with its actions under a
 * prefix; peers joining and leaving reach every channel. Once it leaves, channels send nothing:
 * a space's document outlives its room, and still tells the room's connection what changed.
 */
export function shareRoom(room: CollabRoomTransport) {
  let left = false
  const joins = new Map<string, PeerHandler>()
  const leaves = new Map<string, PeerHandler>()
  room.onPeerJoin((peerId) => {
    for (const handler of joins.values()) handler(peerId)
  })
  room.onPeerLeave((peerId) => {
    for (const handler of leaves.values()) handler(peerId)
  })
  return {
    channel(prefix: string): CollabRoomTransport {
      return {
        makeAction(namespace) {
          const [send, receive] = room.makeAction(`${prefix}${namespace}`)
          return [(data, peerId) => void (left || send(data, peerId)), receive]
        },
        onPeerJoin: (handler) => void joins.set(prefix, handler),
        onPeerLeave: (handler) => void leaves.set(prefix, handler),
        signalingConnected: () => room.signalingConnected(),
        discoveryMs: room.discoveryMs,
        media: null,
        // The shared room leaves once, for every channel.
        leave: () => Promise.resolve()
      }
    },
    leave() {
      left = true
      return room.leave()
    }
  }
}

/** The channels whose data changes a space, which a turned-away peer may not send. */
const GUARDED_ACTIONS = new Set<string>([COLLAB_ACTIONS.yjsUpdate, COLLAB_ACTIONS.syncReply])

/** `room`, with sync data from peers `admits` turns away dropped on arrival. */
export function admitting(
  room: CollabRoomTransport,
  admits: (peerId: string) => boolean
): CollabRoomTransport {
  return {
    ...room,
    makeAction(namespace) {
      const [send, receive] = room.makeAction(namespace)
      if (!GUARDED_ACTIONS.has(namespace)) return [send, receive]
      return [
        send,
        (handler) =>
          receive((data, peerId) => {
            if (admits(peerId)) handler(data, peerId)
          })
      ]
    }
  }
}

export interface SpacePeersOptions {
  readonly roomId: string
  readonly room: CollabRoomTransport
  readonly space: Y.Doc
  readonly previews: Y.Doc
  readonly actor: WorkActor
  /** Whether a peer's sync data counts, from what it says about itself; the admission seam. */
  readonly admits: (peerId: string, presence: SpacePresence | null) => boolean
  /** Peers came or went. */
  readonly onPeers: () => void
}

export interface SpacePeers {
  /** The other members' devices in the room now. */
  readonly peers: () => SpacePresence[]
  close(): Promise<void>
}

function presenceOf(state: unknown): SpacePresence | null {
  if (!state || typeof state !== 'object') return null
  const user = 'user' in state ? state.user : null
  const device = 'device' in state ? state.device : null
  return typeof user === 'string' && typeof device === 'string' ? { user, device } : null
}

/** Joins a project space's room: the space on one channel, its previews on another. */
export function joinSpacePeers(options: SpacePeersOptions): SpacePeers {
  const shared = shareRoom(options.room)
  const awareness = new Awareness(options.space)
  awareness.setLocalState({ user: options.actor.user, device: options.actor.device })
  let connection: CollabRoomConnection | null = null

  function presenceOfPeer(peerId: string): SpacePresence | null {
    if (!connection) return null
    for (const [clientId, state] of awareness.getStates()) {
      if (clientId !== awareness.clientID && connection.peerForClient(clientId) === peerId) {
        return presenceOf(state)
      }
    }
    return null
  }
  const admits = (peerId: string) => options.admits(peerId, presenceOfPeer(peerId))

  connection = connectCollabRoom({
    roomId: options.roomId,
    ydoc: options.space,
    awareness,
    updatePeersList: options.onPeers,
    joinRoom: () => admitting(shared.channel(''), admits)
  })
  const previewAwareness = new Awareness(options.previews)
  previewAwareness.setLocalState(null)
  connectCollabRoom({
    roomId: options.roomId,
    ydoc: options.previews,
    awareness: previewAwareness,
    updatePeersList: noop,
    joinRoom: () => admitting(shared.channel('pv:'), admits)
  })
  awareness.on('change', options.onPeers)

  return {
    peers() {
      const found: SpacePresence[] = []
      for (const [clientId, state] of awareness.getStates()) {
        const presence = clientId === awareness.clientID ? null : presenceOf(state)
        if (presence) found.push(presence)
      }
      return found
    },
    async close() {
      awareness.off('change', options.onPeers)
      awareness.destroy()
      previewAwareness.destroy()
      await shared.leave()
    }
  }
}
