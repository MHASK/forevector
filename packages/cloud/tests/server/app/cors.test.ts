import { describe, expect, test } from 'bun:test'

import {
  CLOUD_BILLING_TOKEN_PATH,
  CLOUD_DISCOVERY_PATH,
  LEGACY_CLOUD_DISCOVERY_PATH
} from '#cloud/contract'
import { createCloudCORS } from '#cloud/server/app/cors'
import { Hono } from 'hono'

const CLOUD = 'https://cloud.example'
const BILLING = 'https://billing.example'

const cors = createCloudCORS(new Set([CLOUD]), BILLING)
const app = new Hono()
  .use(CLOUD_DISCOVERY_PATH, cors)
  .use(LEGACY_CLOUD_DISCOVERY_PATH, cors)
  .use('/api/*', cors)
  .get(CLOUD_DISCOVERY_PATH, (context) => context.json({ protocolVersion: 1 }))
  .get(LEGACY_CLOUD_DISCOVERY_PATH, (context) => context.json({ protocolVersion: 1 }))
  .post(CLOUD_BILLING_TOKEN_PATH, (context) => context.json({ token: 'signed' }))
  .get('/api/session', (context) => context.json({ user: null }))

function preflight(path: string, origin: string, method = 'POST') {
  return app.request(path, {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': method }
  })
}

describe('Cloud CORS', () => {
  // Forevector: an editor on any address reads discovery, at either address, before it signs in.
  test('lets every page read discovery, with no credentials', async () => {
    for (const path of [CLOUD_DISCOVERY_PATH, LEGACY_CLOUD_DISCOVERY_PATH]) {
      for (const origin of ['http://localhost:1440', CLOUD, null]) {
        const read = await app.request(path, { headers: origin ? { Origin: origin } : {} })
        expect(read.status).toBe(200)
        expect(read.headers.get('Access-Control-Allow-Origin')).toBe('*')
        expect(read.headers.get('Access-Control-Allow-Credentials')).toBeNull()
      }
      const asked = await preflight(path, 'http://localhost:1440', 'GET')
      expect(asked.headers.get('Access-Control-Allow-Origin')).toBe('*')
      expect(asked.headers.get('Access-Control-Allow-Methods')).toContain('GET')
    }
  })

  test("lets billing's pages ask for a billing token with the visitor's session", async () => {
    const asked = await preflight(CLOUD_BILLING_TOKEN_PATH, BILLING)
    expect(asked.headers.get('Access-Control-Allow-Origin')).toBe(BILLING)
    expect(asked.headers.get('Access-Control-Allow-Credentials')).toBe('true')
    const answered = await app.request(CLOUD_BILLING_TOKEN_PATH, {
      method: 'POST',
      headers: { Origin: BILLING }
    })
    expect(answered.headers.get('Access-Control-Allow-Origin')).toBe(BILLING)
  })

  test('gives billing nothing else, and nobody else a billing token', async () => {
    const session = await app.request('/api/session', { headers: { Origin: BILLING } })
    expect(session.headers.get('Access-Control-Allow-Origin')).toBeNull()
    const other = await preflight(CLOUD_BILLING_TOKEN_PATH, 'https://elsewhere.example')
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })

  test('without a billing service, billing is no different from any other page', async () => {
    const plain = new Hono()
      .use('/api/*', createCloudCORS(new Set([CLOUD])))
      .post(CLOUD_BILLING_TOKEN_PATH, (context) => context.json({ token: 'signed' }))
    const asked = await plain.request(CLOUD_BILLING_TOKEN_PATH, {
      method: 'OPTIONS',
      headers: { Origin: BILLING, 'Access-Control-Request-Method': 'POST' }
    })
    expect(asked.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })
})
