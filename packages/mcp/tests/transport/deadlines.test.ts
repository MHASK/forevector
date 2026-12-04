import { describe, expect, test } from 'bun:test'

import {
  APP_RPC_DEADLINE_MS,
  CLIENT_RPC_DEADLINE_MS,
  SERVER_RPC_DEADLINE_MS,
  SLOW_APP_RPC_DEADLINE_MS,
  isSlowRPC,
  rpcDeadlines
} from '#mcp/transport/deadlines'

describe('deadlines for one request', () => {
  test('give a picture and a page by address the longer deadline', () => {
    expect(isSlowRPC({ command: 'tool', args: { name: 'generate_image', args: {} } })).toBe(true)
    expect(isSlowRPC({ command: 'import_html', args: { url: 'https://example.com' } })).toBe(true)
  })

  test('keep the default for every other call', () => {
    expect(isSlowRPC({ command: 'tool', args: { name: 'export_image', args: {} } })).toBe(false)
    expect(isSlowRPC({ command: 'import_html', args: { html: '<p>Hi</p>' } })).toBe(false)
    expect(isSlowRPC({ command: 'get_current_page' })).toBe(false)
    expect(isSlowRPC({ command: 'tool', args: 'generate_image' })).toBe(false)
    expect(rpcDeadlines({ command: 'get_current_page' })).toEqual({
      app: APP_RPC_DEADLINE_MS,
      server: SERVER_RPC_DEADLINE_MS,
      client: CLIENT_RPC_DEADLINE_MS
    })
  })

  test('nest the slow ones as the default ones nest', () => {
    const slow = rpcDeadlines({ command: 'tool', args: { name: 'generate_image' } })
    expect(slow.app).toBe(SLOW_APP_RPC_DEADLINE_MS)
    expect(slow.app).toBeGreaterThanOrEqual(60_000)
    expect(slow.server).toBeGreaterThan(slow.app)
    expect(slow.client).toBeGreaterThan(slow.server)
    expect(slow.client - slow.server).toBe(CLIENT_RPC_DEADLINE_MS - SERVER_RPC_DEADLINE_MS)
  })
})
