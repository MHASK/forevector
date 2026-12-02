import { describe, expect, test } from 'bun:test'
import { createHmac } from 'node:crypto'

import { responseJSON } from '#cloud-tests/helpers/response'
import { PEER_TO_PEER_PATH, peerToPeerConfigSchema } from '#cloud/contract'
import type { CloudAPIEnvironment } from '#cloud/server/api/types'
import {
  createPeerToPeerRoutes,
  peerToPeerConfigFor,
  signalingCredentials,
  turnCredentials,
  verifySignalingCredentials,
  type PeerToPeerSettings
} from '#cloud/server/collaboration'
import { Hono } from 'hono'

const authSecret = 'forevector-ice-test-secret-at-least-32-characters'
const turnSecret = 'coturn-static-auth-secret'
const now = Date.UTC(2026, 11, 2, 12, 0, 0)
const settings: PeerToPeerSettings = {
  signaling: true,
  stunURLs: ['stun:turn.example.com:3478'],
  turnURLs: [
    'turn:turn.example.com:3478?transport=udp',
    'turn:turn.example.com:3478?transport=tcp'
  ],
  turnSecret,
  credentialLifetimeSeconds: 3600
}
const config = { authSecret, publicURL: 'https://forevector.example.com' }

describe('TURN REST credentials', () => {
  test('sign <expiry>:<name> with HMAC-SHA1 as coturn use-auth-secret checks', () => {
    const expiresAt = Math.floor(now / 1000) + 3600
    const { username, credential } = turnCredentials(turnSecret, 'user-1', expiresAt)
    expect(username).toMatch(new RegExp(`^${expiresAt}:[0-9a-f]{32}$`))
    // What coturn computes from the username it is given and its static-auth-secret.
    expect(credential).toBe(createHmac('sha1', turnSecret).update(username).digest('base64'))
    // The account ID itself never reaches the TURN server.
    expect(username).not.toContain('user-1')
  })
})

describe('signalling credentials', () => {
  const expiresAt = Math.floor(now / 1000) + 60

  test('verify until they expire', () => {
    const { username, password } = signalingCredentials(authSecret, 'user-1', expiresAt)
    expect(verifySignalingCredentials(authSecret, username, password, now)).toBe(true)
    expect(verifySignalingCredentials(authSecret, username, password, expiresAt * 1000)).toBe(false)
  })

  test('refuse another server, a changed username or password, and nothing at all', () => {
    const { username, password } = signalingCredentials(authSecret, 'user-1', expiresAt)
    const other = 'another-server-secret-at-least-32-characters'
    expect(verifySignalingCredentials(other, username, password, now)).toBe(false)
    const later = username.replace(String(expiresAt), String(expiresAt + 1000))
    expect(verifySignalingCredentials(authSecret, later, password, now)).toBe(false)
    const flipped = `${password.slice(0, -1)}${password.endsWith('0') ? '1' : '0'}`
    expect(verifySignalingCredentials(authSecret, username, flipped, now)).toBe(false)
    expect(verifySignalingCredentials(authSecret, username, 'not-hex', now)).toBe(false)
    expect(verifySignalingCredentials(authSecret, null, null, now)).toBe(false)
    expect(verifySignalingCredentials(authSecret, 'public', 'public', now)).toBe(false)
  })
})

describe('peer-to-peer settings for a person', () => {
  test('name the server signalling endpoint and STUN and TURN servers with credentials', () => {
    const answer = peerToPeerConfigFor(config, settings, 'user-1', now)
    expect(answer.signaling?.urls).toEqual([
      'wss://forevector.example.com/api/collaboration/signal'
    ])
    expect(answer.iceServers).toEqual([
      { urls: settings.stunURLs },
      expect.objectContaining({ urls: settings.turnURLs })
    ])
    expect(answer.expiresAt).toBe(new Date(now + 3600 * 1000).toISOString())
    const signaling = answer.signaling
    if (!signaling) throw new Error('Expected signalling')
    expect(
      verifySignalingCredentials(
        authSecret,
        signaling.username ?? null,
        signaling.password ?? null,
        now
      )
    ).toBe(true)
  })

  test('leave out what the deployment does not offer', () => {
    const answer = peerToPeerConfigFor(
      config,
      { ...settings, signaling: false, turnURLs: [], turnSecret: undefined },
      'user-1',
      now
    )
    expect(answer.signaling).toBeNull()
    expect(answer.iceServers).toEqual([{ urls: settings.stunURLs }])
  })

  test('use the signalling URL the deployment names', () => {
    const signalingURL = 'wss://signal.example.com/mqtt'
    const answer = peerToPeerConfigFor(config, { ...settings, signalingURL }, 'user-1', now)
    expect(answer.signaling?.urls).toEqual([signalingURL])
  })
})

describe('GET /api/collaboration/peer-to-peer', () => {
  function app(peerToPeer?: PeerToPeerSettings) {
    return new Hono<CloudAPIEnvironment>()
      .use('*', async (context, next) => {
        context.set('actor', { userId: 'user-1', email: 'a@example.com', name: 'A' })
        await next()
      })
      .route(
        '/',
        createPeerToPeerRoutes({ ...config, peerToPeer }, () => now)
      )
  }

  test('answers a signed-in person with settings that are never cached', async () => {
    const response = await app(settings).request(PEER_TO_PEER_PATH)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const body = await responseJSON(response, peerToPeerConfigSchema)
    expect(body.iceServers).toHaveLength(2)
  })

  test('answers 404 where the deployment offers none', async () => {
    const response = await app().request(PEER_TO_PEER_PATH)
    expect(response.status).toBe(404)
  })
})
