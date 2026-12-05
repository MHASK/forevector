import { decodeProtectedHeader, importJWK, jwtVerify, SignJWT } from 'jose'
import * as v from 'valibot'

import { roomKeySchema, roomPassClaimsSchema, type RoomKey } from '@onnich/cloud/contract'
import type { PeerRole } from '@onnich/collab'

import { ROOM_ID_CHARS, ROOM_ID_LENGTH } from '@/constants'

import { RoomPassEndedError, type RoomPassSource } from './access'
import { CLOCK_TOLERANCE_S, P256, PASS_ALGORITHM, PASS_TYPE, type PeerKey } from './pass'

/*
 * "Share live" links that carry their own access, with no server to ask. The device
 * that shares a file makes a room key; the room's ID is a digest of its public half, so the key
 * and the room cannot be told apart, and anyone can check a pass against the room it names. An
 * edit link carries the room key itself, so whoever edits can share the file on. A comment or
 * view link carries a pass of that role, signed with the room key and bound to a key of its own,
 * whose private half rides along: the pass proves the role, and changing the link changes its
 * signature, so a view link never becomes more. A room with no key, made before these links,
 * takes anyone's edits, as it always did.
 */

/** How long a comment or view link holds once it is made. */
export const LINK_LIFETIME_MS = 30 * 24 * 60 * 60_000
/** How long the pass a room key's holder signs itself holds; it signs a new one before then. */
const OWN_PASS_LIFETIME_MS = 60 * 60_000

const KEY_PART = /^[\w-]{43}$/u
const ROLE_TAGS = { edit: 'e', comment: 'c', view: 'v' } as const
const ROLE_RANK: Record<string, number> = { v: 0, c: 1, e: 2 }
const ECDSA_SHA256 = { name: 'ECDSA', hash: 'SHA-256' } as const

/** What a link carries: the room key, or a pass of a lesser role and the key it is bound to. */
export type RoomCapability =
  | {
      kind: 'key'
      roomId: string
      role: 'edit'
      roomKey: RoomKey
      privateKey: CryptoKey
      /** As it goes in a link. */
      text: string
    }
  | {
      kind: 'pass'
      roomId: string
      role: 'comment' | 'view'
      roomKey: RoomKey
      pass: string
      holder: PeerKey
      /** When the pass stops holding, in milliseconds since the epoch. */
      expiresAt: number
      text: string
    }
export type RoomKeyCapability = Extract<RoomCapability, { kind: 'key' }>

/** The room a key names: 32 of the room alphabet's characters from its RFC 7638 thumbprint. */
export async function roomIdOfKey(key: RoomKey): Promise<string> {
  const canonical = JSON.stringify({ crv: key.crv, kty: key.kty, x: key.x, y: key.y })
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical))
  )
  let id = ''
  for (let index = 0; index < ROOM_ID_LENGTH; index++) {
    id += ROOM_ID_CHARS[(digest[index] ?? 0) % ROOM_ID_CHARS.length]
  }
  return id
}

function importPrivate(publicKey: RoomKey, d: string): Promise<CryptoKey> {
  const { kty, crv, x, y } = publicKey
  return crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, P256, false, ['sign'])
}

/** Whether a private key is the other half of `publicKey`, by signing with one and checking with the other. */
async function halvesMatch(privateKey: CryptoKey, publicKey: RoomKey): Promise<boolean> {
  const probe = crypto.getRandomValues(new Uint8Array(32))
  const signature = await crypto.subtle.sign(ECDSA_SHA256, privateKey, probe)
  const { kty, crv, x, y } = publicKey
  const verifier = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, P256, false, ['verify'])
  return crypto.subtle.verify(ECDSA_SHA256, verifier, signature, probe)
}

/** A new key pair whose private half can be written into a link, with that half as text. */
async function linkablePair(): Promise<{ publicKey: RoomKey; d: string }> {
  const pair = await crypto.subtle.generateKey(P256, true, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  if (!jwk.x || !jwk.y || !jwk.d) throw new Error('The key has no coordinates')
  return { publicKey: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, d: jwk.d }
}

/** A new room, with the key that names it: the capability of an edit link. */
export async function createRoomKey(): Promise<RoomKeyCapability> {
  const { publicKey, d } = await linkablePair()
  return {
    kind: 'key',
    roomId: await roomIdOfKey(publicKey),
    role: 'edit',
    roomKey: publicKey,
    privateKey: await importPrivate(publicKey, d),
    text: `e.${publicKey.x}.${publicKey.y}.${d}`
  }
}

/**
 * What a link's text carries for `roomId`, or null unless all of it holds: a room key that names
 * the room, or a pass the room's key signed for it, of the role the link says, current, with the
 * private half of the key it is bound to.
 */
export async function parseRoomCapability(
  roomId: string,
  text: string,
  now = Date.now()
): Promise<RoomCapability | null> {
  try {
    const parts = text.split('.')
    const [tag] = parts
    if (tag === 'e' && parts.length === 4) return await keyCapability(roomId, parts, text)
    if ((tag !== 'c' && tag !== 'v') || parts.length !== 5) return null
    return await passCapability(roomId, tag === 'c' ? 'comment' : 'view', parts, text, now)
  } catch {
    return null
  }
}

/** An edit link's room key, from its text's `parts`; null unless the key names the room. */
async function keyCapability(
  roomId: string,
  parts: readonly string[],
  text: string
): Promise<RoomCapability | null> {
  const [, x = '', y = '', d = ''] = parts
  if (![x, y, d].every((part) => KEY_PART.test(part))) return null
  const roomKey: RoomKey = { kty: 'EC', crv: 'P-256', x, y }
  if ((await roomIdOfKey(roomKey)) !== roomId) return null
  const privateKey = await importPrivate(roomKey, d)
  if (!(await halvesMatch(privateKey, roomKey))) return null
  return { kind: 'key', roomId, role: 'edit', roomKey, privateKey, text }
}

/** A comment or view link's pass, from its text's `parts`; null unless all of it holds at `now`. */
async function passCapability(
  roomId: string,
  role: 'comment' | 'view',
  parts: readonly string[],
  text: string,
  now: number
): Promise<RoomCapability | null> {
  const d = parts[4] ?? ''
  const pass = parts.slice(1, 4).join('.')
  const roomKey = v.parse(roomKeySchema, decodeProtectedHeader(pass).jwk)
  if ((await roomIdOfKey(roomKey)) !== roomId || !KEY_PART.test(d)) return null
  const issuer = await importJWK({ ...roomKey, alg: PASS_ALGORITHM }, PASS_ALGORITHM)
  const { payload } = await jwtVerify(pass, issuer, {
    algorithms: [PASS_ALGORITHM],
    typ: PASS_TYPE,
    clockTolerance: CLOCK_TOLERANCE_S,
    currentDate: new Date(now)
  })
  const claims = v.parse(roomPassClaimsSchema, payload)
  if (claims.room !== roomId || claims.role !== role) return null
  const holderKey = claims.cnf.jwk
  const privateKey = await importPrivate(holderKey, d)
  if (!(await halvesMatch(privateKey, holderKey))) return null
  return {
    kind: 'pass',
    roomId,
    role,
    roomKey,
    pass,
    holder: { privateKey, publicKey: holderKey },
    expiresAt: claims.exp * 1000,
    text
  }
}

/** A pass the room key signs: `role` for whoever holds `holder`'s private half. */
function signWithRoomKey(
  capability: RoomKeyCapability,
  pass: { role: PeerRole; holder: RoomKey; expiresAt: number; subject: string }
): Promise<string> {
  const { kty, crv, x, y } = pass.holder
  return new SignJWT({
    room: capability.roomId,
    role: pass.role,
    name: '',
    cnf: { jwk: { kty, crv, x, y } }
  })
    .setProtectedHeader({ alg: PASS_ALGORITHM, typ: PASS_TYPE, jwk: capability.roomKey })
    .setSubject(pass.subject)
    .setExpirationTime(Math.floor(pass.expiresAt / 1000))
    .sign(capability.privateKey)
}

/**
 * The text of a link of `role` to the room: made anew from the room key, or the link's own when
 * it carries that role. Null when the capability cannot give that role.
 */
export async function linkCapabilityText(
  capability: RoomCapability,
  role: PeerRole,
  { now = Date.now(), lifetimeMs = LINK_LIFETIME_MS }: { now?: number; lifetimeMs?: number } = {}
): Promise<string | null> {
  if (capability.kind === 'pass') return capability.role === role ? capability.text : null
  if (role === 'edit') return capability.text
  const { publicKey, d } = await linkablePair()
  const pass = await signWithRoomKey(capability, {
    role,
    holder: publicKey,
    expiresAt: now + lifetimeMs,
    subject: `link:${role}`
  })
  return `${ROLE_TAGS[role]}.${pass}.${d}`
}

/** Whether one link's text carries more than another's: the room key over a pass, comment over view. */
export function carriesMore(text: string, than: string): boolean {
  return (ROLE_RANK[text.slice(0, 1)] ?? -1) > (ROLE_RANK[than.slice(0, 1)] ?? -1)
}

/**
 * Where a tab's passes come from in a room a link opened: signed by itself when it holds the room
 * key, renewed as they near their end; the link's pass, which nobody can renew, otherwise.
 */
export function capabilityPassSource(capability: RoomCapability): RoomPassSource {
  if (capability.kind === 'key') {
    return async (peerKey) => {
      const expiresAt = Date.now() + OWN_PASS_LIFETIME_MS
      return {
        pass: await signWithRoomKey(capability, {
          role: 'edit',
          holder: peerKey,
          expiresAt,
          subject: 'room-key'
        }),
        passKey: capability.roomKey,
        role: 'edit',
        expiresAt
      }
    }
  }
  return () => {
    if (capability.expiresAt <= Date.now()) return Promise.reject(new RoomPassEndedError())
    return Promise.resolve({
      pass: capability.pass,
      passKey: capability.roomKey,
      role: capability.role,
      expiresAt: capability.expiresAt,
      holder: capability.holder
    })
  }
}

/** The fragment a link's capability rides in, which never reaches any server. */
const LINK_PARAM = 'pass'

/** `url` with a link's capability. */
export function withCapability(url: string, text: string): string {
  return `${url.split('#')[0] ?? url}#${LINK_PARAM}=${text}`
}

/** The capability in a link or an address's fragment, or null. */
export function capabilityInLink(link: string): string | null {
  const hash = link.indexOf('#')
  if (hash === -1) return null
  const text = new URLSearchParams(link.slice(hash + 1)).get(LINK_PARAM)
  return text && /^[\w.-]{1,4096}$/u.test(text) ? text : null
}
