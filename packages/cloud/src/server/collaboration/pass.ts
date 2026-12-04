import type { DocumentPermission, RoomKey } from '#cloud/contract'
import { exportJWK, SignJWT } from 'jose'

/*
 * Forevector: room passes. In a peer-to-peer room no server sees the edits, so each peer checks
 * the others' writes itself, against a pass this server signed with the peer's role. The pass is
 * bound to a key the peer made and keeps, which it proves to each peer it meets, so a pass one
 * peer was shown is no use to it. The signing key comes from the server's own secret, so every
 * instance of a deployment signs alike and nothing is stored.
 */

/** How passes are signed, which peers check them with. */
export const ROOM_PASS_ALGORITHM = 'ES256'
/** The JWT type a room pass carries, so no other token of this server passes for one. */
export const ROOM_PASS_TYPE = 'room-pass+jwt'

/** A PKCS #8 P-256 private key with no public key in it, before its 32-byte scalar. */
const P256_PKCS8_PREFIX = Uint8Array.from([
  0x30, 0x41, 0x02, 0x01, 0x00, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
  0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x04, 0x27, 0x30, 0x25, 0x02, 0x01,
  0x01, 0x04, 0x20
])

type PassSigningKey = { privateKey: CryptoKey; publicKey: RoomKey }

const keys = new Map<string, Promise<PassSigningKey>>()

async function deriveSigningKey(authSecret: string): Promise<PassSigningKey> {
  const secret = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(authSecret),
    'HKDF',
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('tomadora-cloud:room-pass'),
      info: new TextEncoder().encode('room-pass-signing-key:1')
    },
    secret,
    256
  )
  const scalar = new Uint8Array(bits)
  // Below 2^255, so always under the curve's order; never zero in practice.
  scalar[0] = (scalar[0] ?? 0) & 0x7f
  const pkcs8 = new Uint8Array(P256_PKCS8_PREFIX.length + scalar.length)
  pkcs8.set(P256_PKCS8_PREFIX)
  pkcs8.set(scalar, P256_PKCS8_PREFIX.length)
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256' }
  const extractable = await crypto.subtle.importKey('pkcs8', pkcs8, algorithm, true, ['sign'])
  // Through jose, whose JWK type every runtime's WebCrypto types agree on.
  const jwk = await exportJWK(extractable)
  if (!jwk.x || !jwk.y) throw new Error('The room pass key has no public half')
  return {
    privateKey: await crypto.subtle.importKey('pkcs8', pkcs8, algorithm, false, ['sign']),
    publicKey: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }
  }
}

function signingKey(authSecret: string): Promise<PassSigningKey> {
  let key = keys.get(authSecret)
  if (!key) {
    key = deriveSigningKey(authSecret)
    keys.set(authSecret, key)
  }
  return key
}

/** The public key this server signs room passes with, which peers check passes against. */
export async function roomPassKey(authSecret: string): Promise<RoomKey> {
  return (await signingKey(authSecret)).publicKey
}

export type RoomPassInput = {
  authSecret: string
  roomId: string
  role: DocumentPermission
  /** Who holds it, by user or guest ID, and the name peers show. */
  subject: string
  name: string
  /** The key its holder proves it with. */
  peerKey: RoomKey
  /** When it stops being accepted, in seconds since the epoch. */
  expiresAt: number
}

/** Signs a room pass: `role` in `roomId` for whoever proves they hold `peerKey`. */
export async function signRoomPass(input: RoomPassInput): Promise<string> {
  const { privateKey } = await signingKey(input.authSecret)
  const { kty, crv, x, y } = input.peerKey
  return new SignJWT({
    room: input.roomId,
    role: input.role,
    name: input.name,
    cnf: { jwk: { kty, crv, x, y } }
  })
    .setProtectedHeader({ alg: ROOM_PASS_ALGORITHM, typ: ROOM_PASS_TYPE })
    .setSubject(input.subject)
    .setIssuedAt()
    .setExpirationTime(input.expiresAt)
    .sign(privateKey)
}
