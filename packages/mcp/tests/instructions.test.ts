import { describe, expect, test } from 'bun:test'

import { MCP_SERVER_INSTRUCTIONS } from '#mcp/instructions'

describe('server instructions', () => {
  test('describe reviews, and no longer tasks, the Board or directions', () => {
    for (const tool of ['request_review', 'list_reviews', 'waiting_for_me', 'review']) {
      expect(MCP_SERVER_INSTRUCTIONS).toContain(tool)
    }
    expect(MCP_SERVER_INSTRUCTIONS).not.toMatch(/\btasks?\b|Board|split_task|directions/i)
  })
})
