import { describe, expect, test } from 'bun:test'

import { automationCORSOrigin, devServerPort } from '#vite-config/automation'

describe('dev MCP origin', () => {
  test('uses the port the dev server was started on', () => {
    expect(devServerPort(['vite', '--port', '1440', '--strictPort'])).toBe(1440)
    expect(devServerPort(['vite', '--port=1460'])).toBe(1460)
  })

  test('falls back to the default port', () => {
    expect(devServerPort(['vite'])).toBe(1420)
    expect(devServerPort(['vite', '--port', 'nope'])).toBe(1420)
  })

  test('builds the origin from host and port', () => {
    expect(automationCORSOrigin(undefined, 1440)).toBe('http://localhost:1440')
    expect(automationCORSOrigin('10.0.0.2', 1420)).toBe('http://10.0.0.2:1420')
  })
})
