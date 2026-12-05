import * as v from 'valibot'

/**
 * The room protocols a team file's live room may use. Protocol 1 holds every layer of
 * the file in the room; protocol 2 holds only the edits made over a stored revision, the room's
 * base, which peers read by its checksum. Editors that know protocol 2 still use 1 for the files
 * that do.
 */
export const ROOM_PROTOCOLS = [1, 2] as const
export type RoomProtocol = (typeof ROOM_PROTOCOLS)[number]
export const roomProtocolSchema = v.picklist(ROOM_PROTOCOLS)

/** The latest room protocol this package describes. */
export const LATEST_ROOM_PROTOCOL: RoomProtocol = 2

/**
 * The header an editor names the latest room protocol it opens with, on every request. Editors
 * from before it send none, which counts as protocol 1.
 */
export const ROOM_PROTOCOL_HEADER = 'X-Onnich-Room-Protocol' as const

/** The room protocol a request's header names: 1 when it names none or one it can't read. */
export function readRoomProtocolHeader(value: string | null | undefined): number {
  if (!value || !/^\d{1,3}$/u.test(value.trim())) return 1
  return Math.max(1, Number(value.trim()))
}

/**
 * The error a file answers an editor whose room protocol is older than the file's room with. Any
 * editor reads its code; the ones that know it ask the person to update.
 */
export const ROOM_PROTOCOL_OUTDATED = 'room_protocol_outdated' as const

/** The error a file answers a move to a room protocol the server doesn't allow yet with. */
export const ROOM_PROTOCOL_UNAVAILABLE = 'room_protocol_unavailable' as const

/**
 * A move of a file's room to `roomProtocol`, from an editor that just saved `revisionId` alone in
 * the room, so the stored file holds everything the old room did.
 */
export const roomProtocolUpgradeSchema = v.object({
  roomProtocol: v.literal(2),
  revisionId: v.pipe(v.string(), v.uuid())
})
export type RoomProtocolUpgrade = v.InferOutput<typeof roomProtocolUpgradeSchema>

/** A file's room after a move: its protocol and the collaboration epoch its new room is in. */
export const roomProtocolStateSchema = v.object({
  roomProtocol: roomProtocolSchema,
  roomEpoch: v.pipe(v.number(), v.integer(), v.minValue(0))
})
export type RoomProtocolState = v.InferOutput<typeof roomProtocolStateSchema>

/**
 * A workspace's readiness for protocol 2, as an administrator forced it: editors seen on older
 * protocols before `readyAt` no longer hold its files back.
 */
export const roomProtocolReadinessSchema = v.object({ readyAt: v.string() })
export type RoomProtocolReadiness = v.InferOutput<typeof roomProtocolReadinessSchema>

/**
 * A stored revision's checksum as a URL carries it: the checksum's base64 in its URL-safe
 * alphabet, without padding.
 */
export const urlChecksumSchema = v.pipe(v.string(), v.regex(/^[\w-]{43}$/u))

/** A checksum as the server stores it, from the URL-safe form a request carries. */
export function checksumFromURL(value: string): string {
  return `${value.replaceAll('-', '+').replaceAll('_', '/')}=`
}

/** A stored checksum (`checksumSchema`) in the URL-safe form a request carries. */
export function checksumForURL(checksum: string): string {
  return checksum.replace(/=$/u, '').replaceAll('+', '-').replaceAll('/', '_')
}
