/**
 * Forevector: the live room of a canvas project stored on a team server. Its ID comes from the
 * server's collaboration ticket, as a stored design's does (`cloud:<document>:<epoch>`), so
 * everyone who opens the same stored canvas meets in the same room, and a restored version moves
 * the room on. The ticket also says what this person may do there.
 */
import { cloudTicketRelayJoin } from '@open-pencil/cloud/client'
import type { JoinCollabRoom } from '@open-pencil/collab'

import type { RoomIdentity } from '@/app/collab/session'
import { joinCollabRoom } from '@/app/collab/transport'

import { accountRoomIdentity } from '../rooms/identity'
import { cloudConnection } from '../sessions/connection'
import { signedInCloud } from './documents'

/** A stored canvas's room, as this person may use it. */
export type CloudCanvasRoom = {
  /** The room to join with `join`: the same for everyone on the document until its epoch moves. */
  roomId: string
  /**
   * `view` for people who may only look: they join, see everyone's edits and pointers, and may
   * send only their presence; `edit` for those who may change the canvas and save it.
   */
  permission: 'view' | 'edit'
  /**
   * Whether the server itself drops a viewer's writes: true through the team server's relay;
   * false when rooms meet peer to peer, where each client keeps to its permission.
   */
  enforced: boolean
  /** Joins the room; the transport stays connected until it leaves. */
  join: JoinCollabRoom
  /** Who this person is there: their account's name, as design rooms show them; none signed out. */
  identity?: RoomIdentity
}

/** What a room tells about itself while joined: the server restored it, or turned this peer away. */
export type CloudCanvasRoomEvents = { onRestored?: () => void; onRefused?: () => void }

/**
 * The room of a stored canvas, through the team server's relay where it has one, which checks
 * each peer's ticket and keeps viewers to their presence. A server without a relay lets rooms
 * meet peer to peer through its signalling; the room's name then carries the document's room key,
 * which only people with access receive, so nobody else finds it.
 */
export async function cloudCanvasRoom(
  serverId: string,
  documentId: string,
  events: CloudCanvasRoomEvents = {}
): Promise<CloudCanvasRoom> {
  const { client } = await signedInCloud(serverId)
  const ticket = await client.getCollaborationTicket(documentId)
  const permission = ticket.permission === 'edit' && !ticket.readOnly ? 'edit' : 'view'
  const account = cloudConnection(serverId).account
  const identity = account
    ? accountRoomIdentity(() => cloudConnection(serverId).account ?? account)
    : undefined
  if (ticket.provider === 'relay' && ticket.serverURL) {
    return {
      roomId: ticket.roomId,
      permission,
      enforced: true,
      identity,
      join: cloudTicketRelayJoin(
        ticket.serverURL,
        ticket,
        () => client.getCollaborationTicket(documentId),
        events
      )
    }
  }
  return {
    roomId: `${ticket.roomId}:${ticket.roomKey}`,
    permission,
    enforced: false,
    identity,
    join: joinCollabRoom
  }
}
