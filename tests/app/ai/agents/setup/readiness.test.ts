import { describe, expect, test } from 'bun:test'

import { createAgentDiscovery } from '@/app/ai/agents/setup/discovery'
import type { AgentLookup } from '@/app/ai/agents/setup/native'
import { AgentSetupError, assertAgentReady } from '@/app/ai/agents/setup/readiness'

function discovery(lookup: () => Promise<AgentLookup>, enabled = true) {
  return createAgentDiscovery({ enabled, lookup, install: async () => undefined })
}

/** A build that bundles its MCP server, and Pi's harness when `harness` names it. */
function build(harness: string | null = null) {
  return async (): Promise<AgentLookup> => ({
    searchPath: '/test/bin',
    executables: {},
    mcpServer: '/app/onnich-mcp',
    harness
  })
}

async function problem(agent: 'acp' | 'pi', lookup: () => Promise<AgentLookup>) {
  try {
    await assertAgentReady(agent, discovery(lookup))
    return null
  } catch (error) {
    if (error instanceof AgentSetupError) return error.problem
    throw error
  }
}

describe('assertAgentReady', () => {
  test('lets a Pi chat start in a build that bundles its harness', async () => {
    expect(await problem('pi', build('/app/onnich-harness'))).toBeNull()
  })

  test('names the harness a build without it lacks', async () => {
    expect(await problem('pi', build())).toBe('companion-missing')
  })

  test('ACP agents need only the MCP server the app ships', async () => {
    expect(await problem('acp', build())).toBeNull()
  })

  test('does not block a chat when the computer cannot be checked', async () => {
    expect(
      await problem('pi', async () => {
        throw new Error('lookup failed')
      })
    ).toBeNull()
    await assertAgentReady('pi', discovery(build(), false))
  })
})
