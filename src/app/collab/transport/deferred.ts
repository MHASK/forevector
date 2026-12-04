import type {
  CollabAction,
  CollabActionReceiver,
  CollabMediaTransport,
  CollabRoomTransport
} from '@open-pencil/collab'

/*
 * Forevector: a room whose transport is joined once something asynchronous settles, such as the
 * team server handing out signalling credentials. Rooms are joined synchronously, so this stands in
 * until then: nobody can be in the room yet, so what is sent before is dropped, and handlers given
 * before are passed on. A room that never gets a transport never reaches signalling, so it shows
 * as unreachable.
 */

type ActionSlot = {
  send: CollabAction[0] | null
  receiver: CollabActionReceiver | null
}

type PeerHandler = (peerId: string) => void
type TrackHandler = (track: MediaStreamTrack, peerId: string) => void

export function deferredCollabRoom(
  pending: Promise<CollabRoomTransport | null>,
  discoveryMs: number
): CollabRoomTransport {
  let room: CollabRoomTransport | null = null
  let left = false
  const slots = new Map<string, ActionSlot>()
  let peerJoin: PeerHandler | null = null
  let peerLeave: PeerHandler | null = null
  let peerTrack: TrackHandler | null = null

  function bind(joined: CollabRoomTransport, namespace: string, slot: ActionSlot) {
    const [send, receive] = joined.makeAction(namespace)
    slot.send = send
    receive((data, peerId) => slot.receiver?.(data, peerId))
  }

  function adopt(joined: CollabRoomTransport) {
    room = joined
    for (const [namespace, slot] of slots) bind(joined, namespace, slot)
    if (peerJoin) joined.onPeerJoin(peerJoin)
    if (peerLeave) joined.onPeerLeave(peerLeave)
    if (peerTrack) joined.media?.onPeerTrack(peerTrack)
  }

  async function settle() {
    try {
      const joined = await pending
      if (!joined) return
      if (left) await joined.leave()
      else adopt(joined)
    } catch (error) {
      console.warn('[Live sharing] Could not join the room', error)
    }
  }
  const settled = settle()

  const media: CollabMediaTransport = {
    addTrack: (track, stream, peerId) => room?.media?.addTrack(track, stream, peerId),
    removeTrack: (track, peerId) => room?.media?.removeTrack(track, peerId),
    replaceTrack: (previous, next, peerId) => room?.media?.replaceTrack(previous, next, peerId),
    onPeerTrack(handler) {
      peerTrack = handler
      room?.media?.onPeerTrack(handler)
    },
    connection: (peerId) => room?.media?.connection(peerId)
  }

  return {
    // Forevector: who this peer is on the room it joins, once joined.
    get selfId() {
      return room?.selfId
    },
    makeAction(namespace): CollabAction {
      if (slots.has(namespace)) {
        throw new Error(`Collaboration action ${namespace} is already registered`)
      }
      const slot: ActionSlot = { send: null, receiver: null }
      slots.set(namespace, slot)
      if (room) bind(room, namespace, slot)
      return [
        (data, peerId) => slot.send?.(data, peerId),
        (handler) => {
          slot.receiver = handler
        }
      ]
    },
    onPeerJoin(handler) {
      peerJoin = handler
      room?.onPeerJoin(handler)
    },
    onPeerLeave(handler) {
      peerLeave = handler
      room?.onPeerLeave(handler)
    },
    signalingConnected: () => room?.signalingConnected() ?? false,
    discoveryMs,
    media,
    async leave() {
      left = true
      await settled
      await room?.leave()
      room = null
    }
  }
}
