import { describe, expect, test } from 'bun:test'

import { outsideAgentName } from '@/app/forevector/automation/agent-names'

describe('outside agent names', () => {
  test('go by the program the client says it is', () => {
    expect(outsideAgentName('claude-code', new Set())).toBe('Claude Code')
    expect(outsideAgentName('codex-mcp-client', new Set())).toBe('Codex')
    expect(outsideAgentName('Gemini-CLI-mcp-client', new Set())).toBe('Gemini CLI')
  })

  test('count on for a second session of the same program', () => {
    expect(outsideAgentName('codex-mcp-client', new Set(['Codex']))).toBe('Codex 2')
    expect(outsideAgentName('claude-code', new Set(['Claude Code', 'Claude Code 2']))).toBe(
      'Claude Code 3'
    )
  })

  test('leave a program not known here, or none, to its callsign', () => {
    expect(outsideAgentName('my-script', new Set())).toBeNull()
    expect(outsideAgentName('codexer', new Set())).toBeNull()
    expect(outsideAgentName(undefined, new Set())).toBeNull()
    expect(outsideAgentName('  ', new Set())).toBeNull()
  })
})
