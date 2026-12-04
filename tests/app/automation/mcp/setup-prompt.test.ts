import { describe, expect, test } from 'bun:test'

import { mcpServerSetupPrompt, needsMCPInstall } from '@/app/automation/mcp/setup-prompt'

describe('MCP server setup prompt', () => {
  test('offers the prompt only for reasons an install fixes', () => {
    expect(needsMCPInstall({ code: 'not-installed' })).toBe(true)
    expect(needsMCPInstall({ code: 'outdated', detail: '0.15.1' })).toBe(true)
    expect(needsMCPInstall({ code: 'timeout' })).toBe(false)
  })

  // Forevector: the desktop app ships its server, so the prompt names no package to install.
  test('points the agent at the app’s own release and at connecting a terminal agent', () => {
    const prompt = mcpServerSetupPrompt({ code: 'outdated', detail: '0.15.1' })
    expect(prompt).toContain("comes with its MCP server, at the app's own version (0.0.0-test)")
    expect(prompt).toContain('found MCP server version 0.15.1')
    expect(prompt).toContain('Settings → AI → "Connect a terminal agent"')
    expect(prompt).not.toMatch(/npm|openpencil|open-pencil/i)
  })

  test('explains a missing server when the app has none', () => {
    expect(mcpServerSetupPrompt({ code: 'not-installed' })).toContain(
      'could not find the MCP server it comes with'
    )
  })
})
