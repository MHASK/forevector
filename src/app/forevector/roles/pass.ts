import { base64url, compactVerify, CompactSign, importJWK, jwtVerify } from 'jose'
import * as v from 'valibot'

import {
  roomPassClaimsSchema,
  type RoomKey,
  type RoomPassClaims
} from '@open-pencil/cloud/contract'
import type { PeerRole } from '@open-pencil/collab'

/*
 * Forevector: showing a room pass to the peers of a peer-to-peer room. The coordination server
 * signs each person's role into a pass bound to a key their tab made and never lets out. Meeting
 * a peer, the tab signs a proof naming the pass, the room, itself and that peer, so the proof
 * holds only from this tab to that one: a peer it was shown to cannot show it to anyone else, nor
 * pass it off as their own. A proof may show its pass for less than the pass allows, as a tab a
 * prototype link opened only views, whatever its person may do in the file.
 */

/** How passes are signed (`packages/cloud/src/server/collaboration/pass.ts`). */
export const PASS_ALGORITHM = 'ES256'
/** The JWT type a room pass carries. */
export const PASS_TYPE = 'room-pass+jwt'
/** The type of the proof a peer shows for its pass. */
const PROOF_TYPE = 'room-pass-proof+jws'
/** How far apart two clocks may be and a pass still hold, in seconds. */
export const CLOCK_TOLERANCE_S = 60

/** The key a tab proves its pass with: the private half never leaves the tab. */
export type PeerKey = { privateKey: CryptoKey; publicKey: RoomKey }

/** What a proof says: the pass, the room, who shows it, to whom, and the most it is shown for. */
const proofSchema = v.object({
  pass: v.string(),
  room: v.string(),
  from: v.string(),
  to: v.string(),
  role: v.optional(v.picklist(['view', 'comment', 'edit']))
})
export type PassProof = v.InferOutput<typeof proofSchema>

export const P256 = { name: 'ECDSA', namedCurve: 'P-256' } as const

const ROLE_RANK: Record<PeerRole, number> = { view: 0, comment: 1, edit: 2 }

/** The lesser of two roles; `role` alone when no limit is given. */
export function lesserRole(role: PeerRole, limit: PeerRole | undefined): PeerRole {
  return limit !== undefined && ROLE_RANK[limit] < ROLE_RANK[role] ? limit : role
}

/** A new key for this tab, whose private half cannot be read out, not even by the tab. */
export async function createPeerKey(): Promise<PeerKey> {
  const pair = await crypto.subtle.generateKey(P256, false, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
  if (!jwk.x || !jwk.y) throw new Error('The peer key has no public coordinates')
  return { privateKey: pair.privateKey, publicKey: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y } }
}

/** This tab's proof of its pass for one peer. */
export async function signPassProof(key: PeerKey, proof: PassProof): Promise<Uint8Array> {
  const jws = await new CompactSign(new TextEncoder().encode(JSON.stringify(proof)))
    .setProtectedHeader({ alg: PASS_ALGORITHM, typ: PROOF_TYPE })
    .sign(key.privateKey)
  return new TextEncoder().encode(jws)
}

/** What a proof is checked against: who signs passes, the room, and both peers' IDs. */
export type ProofCheck = {
  issuerKey: RoomKey
  room: string
  /** The peer the proof came from, as the transport says. */
  from: string
  /** This tab, which the proof must be for. */
  to: string
  /** When the check happens; now unless a test says otherwise. */
  now?: Date
}

function readProof(jws: string): PassProof | null {
  const [, payload] = jws.split('.')
  if (!payload) return null
  try {
    const parsed = v.safeParse(
      proofSchema,
      JSON.parse(new TextDecoder().decode(base64url.decode(payload)))
    )
    return parsed.success ? parsed.output : null
  } catch {
    return null
  }
}

/**
 * The pass a peer's proof shows, or null unless all of it holds: the proof is for this room, from
 * that peer to this tab; the pass is the server's, for this room, and current; and the proof is
 * signed with the key the pass names. Its role is the pass's, or less where the proof says so.
 */
export async function verifyPassProof(
  data: Uint8Array,
  { issuerKey, room, from, to, now = new Date() }: ProofCheck
): Promise<RoomPassClaims | null> {
  try {
    const jws = new TextDecoder().decode(data)
    const proof = readProof(jws)
    if (!proof || proof.room !== room || proof.from !== from || proof.to !== to) return null
    const issuer = await importJWK({ ...issuerKey, alg: PASS_ALGORITHM }, PASS_ALGORITHM)
    const { payload } = await jwtVerify(proof.pass, issuer, {
      algorithms: [PASS_ALGORITHM],
      typ: PASS_TYPE,
      clockTolerance: CLOCK_TOLERANCE_S,
      currentDate: now
    })
    const claims = v.safeParse(roomPassClaimsSchema, payload)
    if (!claims.success || claims.output.room !== room) return null
    const holder = await importJWK(
      { ...claims.output.cnf.jwk, alg: PASS_ALGORITHM },
      PASS_ALGORITHM
    )
    const { protectedHeader } = await compactVerify(jws, holder, {
      algorithms: [PASS_ALGORITHM]
    })
    if (protectedHeader.typ !== PROOF_TYPE) return null
    return { ...claims.output, role: lesserRole(claims.output.role, proof.role) }
  } catch {
    return null
  }
}
