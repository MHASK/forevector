import {
  getRelaySockets,
  joinRoom as joinTrysteroRoom,
  selfId,
  type Room
} from '@trystero-p2p/mqtt'

import type { CollabAction, CollabMediaTransport, CollabRoomTransport } from '@open-pencil/collab'

import { COLLAB_APP_ID } from '@/constants'

import type { PeerTransportConfig } from './peer-to-peer'

/**
 * Trystero announces a newcomer to the room's brokers four times in its first 7.5 seconds, so
 * after those and a WebRTC handshake everyone already in the room has met it.
 */
export const TRYSTERO_DISCOVERY_MS = 12_000

function trysteroMedia(room: Room): CollabMediaTransport {
  return {
    addTrack(track, stream, peerId) {
      void Promise.allSettled(room.addTrack(track, stream, { target: peerId }))
    },
    removeTrack(track, peerId) {
      room.removeTrack(track, { target: peerId })
    },
    replaceTrack(previous, next, peerId) {
      void Promise.allSettled(room.replaceTrack(previous, next, { target: peerId }))
    },
    onPeerTrack(handler) {
      room.onPeerTrack = (track, _stream, peerId) => handler(track, peerId)
    },
    connection: (peerId) => room.getPeers()[peerId]
  }
}

/**
 * Whether any relay socket Trystero shares between this window's rooms is open. Its types leave
 * the sockets untyped, and MQTT's may wrap a WebSocket rather than be one.
 */
function relayOpen(): boolean {
  const sockets: unknown = getRelaySockets()
  if (!sockets || typeof sockets !== 'object') return false
  return Object.values(sockets).some(
    (socket: unknown) =>
      typeof socket === 'object' &&
      socket !== null &&
      'readyState' in socket &&
      socket.readyState === WebSocket.OPEN
  )
}

/**
 * Forevector: joins with the brokers and ICE servers `resolvePeerTransport` chose, rather than
 * the public ones upstream hard-coded. `iceServers` is always given, even empty, since Trystero
 * otherwise adds public STUN servers of its own. With a `password`, only peers that know it meet
 * (a project space's room key, `src/app/forevector/work/sync/`).
 */
export function joinTrysteroCollabRoom(
  roomId: string,
  config: PeerTransportConfig,
  password?: string
): CollabRoomTransport {
  const options: Parameters<typeof joinTrysteroRoom>[0] = {
    appId: COLLAB_APP_ID,
    rtcConfig: { iceServers: config.iceServers }
  }
  if (config.relayURLs) options.relayConfig = { urls: config.relayURLs }
  if (password) options.password = password
  const room = joinTrysteroRoom(options, roomId)

  return {
    // Forevector: peers' proofs of their room passes name whom they are for.
    selfId,
    makeAction(namespace): CollabAction {
      const action = room.makeAction<Uint8Array>(namespace)
      return [
        (data, peerId) => void action.send(data, peerId ? { target: peerId } : {}),
        (handler) => {
          action.onMessage = (data, { peerId }) => handler(new Uint8Array(data), peerId)
        }
      ]
    },
    onPeerJoin(handler) {
      room.onPeerJoin = handler
    },
    onPeerLeave(handler) {
      room.onPeerLeave = handler
    },
    // Brokers are shared by every room this window joins; any one of them carries announcements.
    signalingConnected: relayOpen,
    discoveryMs: TRYSTERO_DISCOVERY_MS,
    media: trysteroMedia(room),
    leave: async () => {
      await room.leave()
    }
  }
}
