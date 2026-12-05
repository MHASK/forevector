import * as v from 'valibot'

import { documentPermissionSchema } from './documents'

export const collaborationPrincipalSchema = v.variant('kind', [
  v.object({
    kind: v.literal('user'),
    userId: v.string(),
    name: v.string(),
    email: v.pipe(v.string(), v.email())
  }),
  v.object({
    kind: v.literal('guest'),
    guestId: v.string(),
    name: v.string()
  })
])
export type CollaborationPrincipal = v.InferOutput<typeof collaborationPrincipalSchema>

/**
 * Who the relay verified a peer to be, as it writes into that peer's presence under `cloud`, so
 * other peers can trust it over what the peer says of itself.
 */
export const cloudPresenceSchema = v.object({
  kind: v.picklist(['user', 'guest']),
  id: v.string(),
  name: v.string(),
  permission: documentPermissionSchema
})
export type CloudPresence = v.InferOutput<typeof cloudPresenceSchema>

/**
 * A P-256 public key as a JWK: the key a peer proves itself with in a peer-to-peer
 * room, or the key the coordination server signs room passes with.
 */
export const roomKeySchema = v.object({
  kty: v.literal('EC'),
  crv: v.literal('P-256'),
  x: v.pipe(v.string(), v.regex(/^[\w-]{43}$/u)),
  y: v.pipe(v.string(), v.regex(/^[\w-]{43}$/u))
})
export type RoomKey = v.InferOutput<typeof roomKeySchema>

/** What a ticket request may add: the key this peer proves its pass with. */
export const collaborationTicketRequestSchema = v.object({ peerKey: v.optional(roomKeySchema) })
export type CollaborationTicketRequest = v.InferOutput<typeof collaborationTicketRequestSchema>

/**
 * What a room pass says, as the coordination server signs it: the room, the role its
 * holder has there, who they are, and the key they prove it with, so a pass shown to one peer
 * cannot be shown again by another.
 */
export const roomPassClaimsSchema = v.object({
  room: v.string(),
  role: documentPermissionSchema,
  name: v.string(),
  sub: v.string(),
  cnf: v.object({ jwk: roomKeySchema }),
  exp: v.number()
})
export type RoomPassClaims = v.InferOutput<typeof roomPassClaimsSchema>

/**
 * The room name a project's server signs into the passes of one of the project's
 * peer-to-peer rooms. It names the project, so a pass someone holds through another project, where
 * they may do more, never holds in this one's rooms.
 */
export function projectRoomPassRoom(projectId: string, roomId: string): string {
  return `project:${projectId}:${roomId}`
}

/** Asking a project's server for a pass to one of its peer-to-peer rooms. */
export const projectRoomPassRequestSchema = v.object({
  room: v.pipe(v.string(), v.regex(/^[a-z0-9]{32}$/u)),
  peerKey: roomKeySchema
})
export type ProjectRoomPassRequest = v.InferOutput<typeof projectRoomPassRequestSchema>

/**
 * A pass to a project's room, of the person's role over the project's files, short
 * lived, so a role taken away ends at the latest when the pass it was last renewed with runs out.
 */
export const projectRoomPassSchema = v.object({
  pass: v.string(),
  passKey: roomKeySchema,
  role: documentPermissionSchema,
  expiresAt: v.string()
})
export type ProjectRoomPass = v.InferOutput<typeof projectRoomPassSchema>

export const collaborationTicketSchema = v.object({
  token: v.string(),
  provider: v.optional(v.picklist(['trystero', 'relay'])),
  serverURL: v.optional(v.pipe(v.string(), v.url())),
  documentId: v.pipe(v.string(), v.uuid()),
  roomId: v.string(),
  roomKey: v.pipe(v.string(), v.minLength(43), v.maxLength(128)),
  principal: collaborationPrincipalSchema,
  permission: documentPermissionSchema,
  /**
   * Why a peer whose access would let them edit may only view: `storage-limit` when the document's
   * owner holds their whole storage allowance, until they free space or their plan grows.
   */
  readOnly: v.optional(v.picklist(['storage-limit'])),
  roomEpoch: v.pipe(v.number(), v.integer(), v.minValue(0)),
  expiresAt: v.string(),
  serverEnforcedWrites: v.boolean(),
  /**
   * Whether the relay answers `RELAY_HEARTBEAT`. A relay from before it takes a ping for a
   * malformed frame and turns the peer away, so editors ask only a relay that says it answers.
   */
  relayHeartbeat: v.optional(v.boolean(), false),
  /**
   * The pass this peer shows the others in a peer-to-peer room, signed with its role
   * and bound to the key it asked with; only when it asked with one.
   */
  pass: v.optional(v.string()),
  /** The key the server signs passes with, which peers check each other's against. */
  passKey: v.optional(roomKeySchema),
  /**
   * The room protocol the file's room uses (`room-protocol.ts`); left out, as older
   * servers do, it is 1.
   */
  roomProtocol: v.optional(v.picklist([1, 2])),
  /**
   * Whether the server would move this file's room to the editor's newer protocol
   * once the editor saved it alone (`roomProtocol` routes): every editor its workspace saw lately
   * opens that protocol.
   */
  roomProtocolUpgrade: v.optional(v.boolean())
})
export type CollaborationTicket = v.InferOutput<typeof collaborationTicketSchema>

/**
 * Presence channels a room's viewers may send besides `awareness`, for rooms whose
 * content carries its own presence, as a canvas project's room does (`fv-canvas:presence`). The
 * relay forwards them as it is; a viewer's document writes, on any other channel, never leave it.
 */
export const VIEWER_PRESENCE_CHANNELS: readonly string[] = ['fv-canvas:presence']
