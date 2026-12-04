import type { Color } from '@open-pencil/scene-graph/primitives'

import { PRESENCE_PALETTE } from '@/theme/forevector/presence/palette'

/*
 * Forevector: which colour a person wears in a room. Each person keeps one colour (a device keeps
 * the one it first drew, an account the one its id gives), so teammates learn who is who. Two
 * people on the same colour in one room would read as one, so whoever came in later takes the
 * first free colour while they share the room, and keeps their own everywhere else.
 */

/** Whether two colours are the same colour, as people's colours are compared. */
export function sameColor(a: Color, b: Color): boolean {
  const near = (x: number, y: number) => Math.abs(x - y) < 1 / 512
  return near(a.r, b.r) && near(a.g, b.g) && near(a.b, b.b)
}

/** The palette colour at `index`, wrapping around. */
export function paletteColor(index: number): Color {
  const count = PRESENCE_PALETTE.length
  return PRESENCE_PALETTE[((Math.trunc(index) % count) + count) % count] ?? PRESENCE_PALETTE[0]
}

/** The same palette index for the same key on every device, as an account's id gives. */
export function paletteIndexForKey(key: string): number {
  let hash = 0
  for (const character of key) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0
  return hash % PRESENCE_PALETTE.length
}

/** Someone in the room as colour resolution sees them. */
export interface RoomColorPeer {
  readonly clientId: number
  readonly color: Color
  /** When they came into the room, as they say (milliseconds since the epoch). */
  readonly since?: number
}

/** Whether `a` came into the room before `b`: the earlier time, or the lower client on a tie. */
function cameFirst(a: RoomColorPeer, b: RoomColorPeer): boolean {
  const aSince = a.since ?? Number.POSITIVE_INFINITY
  const bSince = b.since ?? Number.POSITIVE_INFINITY
  if (aSince !== bSince) return aSince < bSince
  return a.clientId < b.clientId
}

/**
 * The colour `me` wears among `peers`: their own, unless someone who came in before them wears it,
 * in which case the first palette colour after theirs that nobody else wears (or their own once
 * every colour is taken). Everyone reads the same states, so both sides of a clash agree on who
 * moves.
 */
export function resolveRoomColor(
  me: RoomColorPeer & { readonly preferred: Color },
  peers: readonly RoomColorPeer[]
): Color {
  const clash = peers.some(
    (peer) =>
      peer.clientId !== me.clientId && sameColor(peer.color, me.preferred) && cameFirst(peer, me)
  )
  if (!clash) return me.preferred
  const start = PRESENCE_PALETTE.findIndex((color) => sameColor(color, me.preferred))
  for (let step = 1; step <= PRESENCE_PALETTE.length; step++) {
    const candidate = paletteColor((start === -1 ? 0 : start) + step)
    if (!peers.some((peer) => peer.clientId !== me.clientId && sameColor(peer.color, candidate)))
      return candidate
  }
  return me.preferred
}
