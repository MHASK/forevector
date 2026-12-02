import {
  PEER_TO_PEER_PATH,
  defaultSignalingURL,
  type PeerIceServer,
  type PeerToPeerConfig
} from '#cloud/contract'
import type { CloudAPIEnvironment } from '#cloud/server/api/types'
import type { CloudServerConfig } from '#cloud/server/config'
import { hkdf } from '@noble/hashes/hkdf.js'
import { hmac } from '@noble/hashes/hmac.js'
import { sha1 } from '@noble/hashes/legacy.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js'
import { Hono } from 'hono'
import { fromUint8Array } from 'js-base64'

/*
 * Forevector: the ICE servers and signalling a team server hands its signed-in editors for
 * peer-to-peer rooms, so "Share live" never leans on public brokers or STUN/TURN servers. TURN
 * credentials follow the TURN REST scheme coturn checks with `use-auth-secret`: the username is
 * `<expiry>:<name>` and the password the Base64 HMAC-SHA1 of it under the shared secret. The
 * signalling endpoint's credentials are this server's own, signed with a key derived from its
 * auth secret.
 */

export type PeerToPeerSettings = NonNullable<CloudServerConfig['peerToPeer']>

const SIGNALING_KEY_INFO = utf8ToBytes('forevector-peer-signaling')

/** A name for the account that says nothing of it to a TURN server's logs or another peer. */
function credentialName(userId: string): string {
  return bytesToHex(sha256(utf8ToBytes(userId))).slice(0, 32)
}

/** TURN REST credentials for coturn's `use-auth-secret`, valid until `expiresAt` (seconds). */
export function turnCredentials(
  secret: string,
  userId: string,
  expiresAt: number
): { username: string; credential: string } {
  const username = `${expiresAt}:${credentialName(userId)}`
  const credential = fromUint8Array(hmac(sha1, utf8ToBytes(secret), utf8ToBytes(username)))
  return { username, credential }
}

function signalingKey(authSecret: string): Uint8Array {
  return hkdf(sha256, utf8ToBytes(authSecret), SIGNALING_KEY_INFO, new Uint8Array(), 32)
}

/** Credentials for this server's signalling endpoint, valid until `expiresAt` (seconds). */
export function signalingCredentials(
  authSecret: string,
  userId: string,
  expiresAt: number
): { username: string; password: string } {
  const username = `${expiresAt}.${credentialName(userId)}`
  const password = bytesToHex(hmac(sha256, signalingKey(authSecret), utf8ToBytes(username)))
  return { username, password }
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let difference = 0
  for (const [index, byte] of left.entries()) difference |= byte ^ (right[index] ?? 0)
  return difference === 0
}

/**
 * Whether a signalling CONNECT carries credentials this server signed that have not expired.
 * `now` is in milliseconds, as `Date.now()`.
 */
export function verifySignalingCredentials(
  authSecret: string,
  username: string | null,
  password: string | null,
  now: number
): boolean {
  if (!username || !password) return false
  const match = /^(\d{1,12})\.[0-9a-f]{32}$/.exec(username)
  if (!match || Number(match[1]) * 1000 <= now) return false
  let given: Uint8Array
  try {
    given = hexToBytes(password)
  } catch {
    return false
  }
  return constantTimeEqual(given, hmac(sha256, signalingKey(authSecret), utf8ToBytes(username)))
}

/** What one signed-in person gets: signalling and ICE servers, with credentials until `expiresAt`. */
export function peerToPeerConfigFor(
  config: Pick<CloudServerConfig, 'authSecret' | 'publicURL'>,
  settings: PeerToPeerSettings,
  userId: string,
  now: number
): PeerToPeerConfig {
  const expiresAt = Math.floor(now / 1000) + settings.credentialLifetimeSeconds
  const iceServers: PeerIceServer[] = []
  if (settings.stunURLs.length > 0) iceServers.push({ urls: settings.stunURLs })
  if (settings.turnURLs.length > 0 && settings.turnSecret) {
    iceServers.push({
      urls: settings.turnURLs,
      ...turnCredentials(settings.turnSecret, userId, expiresAt)
    })
  }
  return {
    signaling: settings.signaling
      ? {
          protocol: 'mqtt',
          urls: [settings.signalingURL ?? defaultSignalingURL(config.publicURL)],
          ...signalingCredentials(config.authSecret, userId, expiresAt)
        }
      : null,
    iceServers,
    expiresAt: new Date(expiresAt * 1000).toISOString()
  }
}

/**
 * `GET /api/collaboration/peer-to-peer` for a signed-in session; mounted behind
 * `requireActiveActor`, it takes no token. A server without `[collaboration.peer_to_peer]`
 * answers 404, as a server from before it does.
 */
export function createPeerToPeerRoutes(
  config: Pick<CloudServerConfig, 'authSecret' | 'publicURL' | 'peerToPeer'>,
  now: () => number = Date.now
) {
  return new Hono<CloudAPIEnvironment>().get(PEER_TO_PEER_PATH, (context) => {
    const settings = config.peerToPeer
    if (!settings) return context.json({ error: { code: 'not_found' as const } }, 404)
    context.header('Cache-Control', 'no-store')
    return context.json(peerToPeerConfigFor(config, settings, context.get('actor').userId, now()))
  })
}
