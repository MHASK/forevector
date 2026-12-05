import { describe, expect, test, mock } from 'bun:test'

import type { ACPAgentDef } from '@onnich/core/constants'
import { createDeferred } from '@onnich/std/async'
import { expectDefined } from '@onnich/test-support/assert'

import {
  createAgentDiscovery,
  detectedAgents,
  spawnCommandFromLookup
} from '@/app/ai/agents/setup/discovery'
import type { AgentLookup } from '@/app/ai/agents/setup/native'
import { AgentNotInstalledError } from '@/app/ai/agents/setup/readiness'

function lookup(...commands: string[]): AgentLookup {
  return {
    searchPath: '/test/bin',
    executables: Object.fromEntries(commands.map((command) => [command, `/test/bin/${command}`])),
    mcpServer: null,
    harness: null
  }
}

describe('local agent discovery', () => {
  test('takes the MCP server and Pi’s harness only from what the build bundles', async () => {
    let bundled: Pick<AgentLookup, 'mcpServer' | 'harness'> = { mcpServer: null, harness: null }
    const discovery = createAgentDiscovery({
      enabled: true,
      // Programs of the same names on the PATH are not the ones the app starts.
      lookup: async () => ({ ...lookup('npm', 'onnich-mcp', 'onnich-harness'), ...bundled }),
      install: async () => undefined
    })
    await discovery.refresh()
    expect(discovery.canvasBridgeAvailable.value).toBe(false)
    expect(discovery.harnessAvailable.value).toBe(false)
    bundled = { mcpServer: '/app/onnich-mcp', harness: '/app/onnich-harness' }
    await discovery.refresh()
    expect(discovery.canvasBridgeAvailable.value).toBe(true)
    expect(discovery.harnessAvailable.value).toBe(true)
  })

  test('never runs an npm install that needs administrator rights', async () => {
    const install = mock(async () => undefined)
    const discovery = createAgentDiscovery({
      enabled: true,
      lookup: async () => ({ ...lookup('npm', 'claude'), npmGlobalWritable: false }),
      install
    })
    await discovery.refresh()
    expect(discovery.adapterNeedsAdmin.value).toBe(true)
    await discovery.install('claude-code')
    expect(install).not.toHaveBeenCalled()
    expect(discovery.error.value).toBe('npm-admin')
  })

  test('distinguishes native CLIs, adapters, and absent agents without starting them', () => {
    const agents = detectedAgents(lookup('claude', 'codex-acp'))
    expect(agents.map((agent) => [agent.definition.id, agent.status])).toEqual([
      ['claude-code', 'needs-adapter'],
      ['codex', 'available'],
      ['gemini-cli', 'not-installed'],
      ['antigravity', 'not-installed'],
      ['cursor', 'not-installed'],
      ['grok-build', 'not-installed']
    ])
  })

  test('offers an adapter that carries its agent even without the agent CLI', () => {
    const agents = detectedAgents(lookup())
    expect(agents.map((agent) => [agent.definition.id, agent.status])).toEqual([
      ['claude-code', 'needs-adapter'],
      ['codex', 'needs-adapter'],
      ['gemini-cli', 'not-installed'],
      ['antigravity', 'not-installed'],
      ['cursor', 'not-installed'],
      ['grok-build', 'not-installed']
    ])
  })

  test('refuses an agent the lookup did not find, and tries it when the lookup failed', () => {
    const agents = detectedAgents(lookup())
    const cursor = expectDefined(
      agents.find((agent) => agent.definition.id === 'cursor'),
      'Cursor'
    )
    const gemini = expectDefined(
      agents.find((agent) => agent.definition.id === 'gemini-cli'),
      'Gemini CLI'
    )
    expect(spawnCommandFromLookup(cursor.definition, { 'cursor-agent': '/bin/cursor-agent' })).toBe(
      'cursor-agent'
    )
    expect(spawnCommandFromLookup(cursor.definition, null)).toBe('cursor-agent')
    expect(() => spawnCommandFromLookup(cursor.definition, { 'cursor-agent': null })).toThrow(
      AgentNotInstalledError
    )
    expect(() => spawnCommandFromLookup(gemini.definition, { gemini: null })).toThrow(
      AgentNotInstalledError
    )
  })

  test('does not take another program named agent for Cursor', () => {
    // Grok Build, among others, installs an `agent` command of its own.
    const found = lookup('agent')
    const cursor = expectDefined(
      detectedAgents(found).find((agent) => agent.definition.id === 'cursor'),
      'Cursor'
    )
    expect(cursor.status).toBe('not-installed')
    expect(() => spawnCommandFromLookup(cursor.definition, found.executables)).toThrow(
      AgentNotInstalledError
    )
  })

  test('browser discovery performs no native operations', async () => {
    const scan = mock(async () => lookup('gemini'))
    const install = mock(async () => undefined)
    const discovery = createAgentDiscovery({ enabled: false, lookup: scan, install })
    await discovery.refresh()
    await discovery.install('claude-code')
    expect(scan).not.toHaveBeenCalled()
    expect(install).not.toHaveBeenCalled()
    expect(discovery.agents.value).toEqual([])
  })

  test('deduplicates concurrent scans and notices removals on refresh', async () => {
    const pending = createDeferred<AgentLookup>()
    const scan = mock(() => pending.promise)
    const discovery = createAgentDiscovery({
      enabled: true,
      lookup: scan,
      install: async () => undefined
    })
    const first = discovery.refresh()
    const second = discovery.refresh()
    expect(scan).toHaveBeenCalledTimes(1)
    pending.resolve(lookup('gemini', 'codex-acp'))
    await Promise.all([first, second])
    expect(discovery.availableAgents.value).toHaveLength(2)
    scan.mockImplementation(async () => lookup())
    await discovery.refresh()
    expect(discovery.availableAgents.value).toHaveLength(0)
  })

  test('installs only on request, blocks duplicate installs, and rescans afterward', async () => {
    let installed = false
    const pending = createDeferred<undefined>()
    const install = mock(async (_agent: ACPAgentDef) => {
      await pending.promise
      installed = true
    })
    const discovery = createAgentDiscovery({
      enabled: true,
      lookup: async () => lookup('claude', 'npm', ...(installed ? ['claude-agent-acp'] : [])),
      install
    })
    await discovery.refresh()
    expect(install).not.toHaveBeenCalled()
    const operation = discovery.install('claude-code')
    await discovery.install('claude-code')
    expect(install).toHaveBeenCalledTimes(1)
    expect(install.mock.calls[0]).toEqual([
      expect.objectContaining({ adapterPackage: '@agentclientprotocol/claude-agent-acp' })
    ])
    pending.resolve(undefined)
    await operation
    expect(discovery.availableAgents.value[0]?.definition.id).toBe('claude-code')
    expect(discovery.installing.value).toBeNull()
    expect(discovery.error.value).toBeNull()
  })

  test('failed installation remains retryable and does not publish raw errors', async () => {
    const discovery = createAgentDiscovery({
      enabled: true,
      lookup: async () => lookup('codex', 'npm'),
      install: async () => {
        throw new Error('private npm backend error')
      }
    })
    await discovery.refresh()
    await discovery.install('codex')
    expect(discovery.error.value).toBe('install')
    expect(discovery.installing.value).toBeNull()
    expect(discovery.availableAgents.value).toEqual([])
  })

  test('requires npm for adapter setup but not for native ACP agents', async () => {
    const install = mock(async () => undefined)
    const discovery = createAgentDiscovery({
      enabled: true,
      lookup: async () => lookup('claude', 'gemini'),
      install
    })
    await discovery.refresh()
    await discovery.install('claude-code')
    expect(discovery.error.value).toBe('npm')
    expect(install).not.toHaveBeenCalled()
    expect(discovery.availableAgents.value[0]?.definition.id).toBe('gemini-cli')
  })

  test('a failed scan preserves the last successful discovery and allows retry', async () => {
    const scan = mock(async () => lookup('gemini'))
    const discovery = createAgentDiscovery({
      enabled: true,
      lookup: scan,
      install: async () => undefined
    })
    await discovery.refresh()
    scan.mockImplementation(async () => {
      throw new Error('unavailable')
    })
    await discovery.refresh()
    expect(discovery.error.value).toBe('lookup')
    expect(discovery.scanning.value).toBe(false)
    expect(discovery.availableAgents.value[0]?.definition.id).toBe('gemini-cli')
    scan.mockImplementation(async () => lookup('gemini', 'codex-acp'))
    await discovery.refresh()
    expect(discovery.error.value).toBeNull()
    expect(discovery.availableAgents.value).toHaveLength(2)
  })
})
