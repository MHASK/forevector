import { afterEach, describe, expect, test } from 'bun:test'

import type { Tool } from 'ai'

import { expectDefined } from '@onnich/test-support/assert'

import { mcpStdioSettings } from '@/app/integrations/mcp/stdio/store'
import type { MCPStdioServer } from '@/app/integrations/mcp/stdio/types'
import {
  closeUserMCPServers,
  enabledUserMCPServers,
  userMCPResultText,
  userMCPToolName,
  userMCPToolsOf,
  type UserMCPHost
} from '@/app/integrations/mcp/tools'

import { fakeStdioHost } from '#tests/helpers/mcp/fake-stdio-host'

const server: MCPStdioServer = {
  id: 'mcps-echo',
  name: 'Echo box',
  enabled: true,
  command: 'node',
  args: ['echo.mjs'],
  envKeys: []
}

afterEach(async () => {
  await closeUserMCPServers()
  mcpStdioSettings.value = { version: 1, servers: [] }
})

describe('user MCP tool names and results', () => {
  test('are mcp_<server>_<tool>, unique and within 64 characters', () => {
    expect(userMCPToolName('Echo box', 'say.it', new Set())).toBe('mcp_Echo_box_say_it')
    expect(userMCPToolName('Echo box', 'say.it', new Set(['mcp_Echo_box_say_it']))).toBe(
      'mcp_Echo_box_say_it_2'
    )
    const long = userMCPToolName('s'.repeat(80), 't'.repeat(80), new Set())
    expect(long.length).toBe(64)
  })

  test('read text parts and name the rest', () => {
    expect(
      userMCPResultText({
        content: [
          { type: 'text', text: 'one' },
          { type: 'image', data: '', mimeType: 'image/png' }
        ]
      })
    ).toBe('one\n[image omitted]')
    expect(userMCPResultText({ content: [], structuredContent: { a: 1 } })).toBe('{"a":1}')
  })
})

describe('stdio servers for direct models', () => {
  function host(approved: boolean): UserMCPHost & { started: unknown[] } {
    const fake = fakeStdioHost()
    return {
      start: fake.start,
      started: fake.started,
      approval: () =>
        Promise.resolve(
          approved ? { command: server.command, args: [...server.args], envKeys: [] } : null
        )
    }
  }

  test('leave out a server whose command line is not approved, and start nothing', async () => {
    mcpStdioSettings.value = { version: 1, servers: [server] }
    const fake = host(false)
    const servers = await enabledUserMCPServers(fake)
    expect(servers.find((entry) => entry.id === server.id)).toBeUndefined()
    expect(fake.started).toEqual([])
  })

  test('leave out a server changed since it was approved', async () => {
    mcpStdioSettings.value = { version: 1, servers: [{ ...server, args: ['other.mjs'] }] }
    const servers = await enabledUserMCPServers(host(true))
    expect(servers.find((entry) => entry.id === server.id)).toBeUndefined()
  })

  test('give an approved server’s tools to the model, and call them', async () => {
    mcpStdioSettings.value = { version: 1, servers: [server] }
    const fake = host(true)
    const servers = await enabledUserMCPServers(fake)
    const tools = await userMCPToolsOf(servers.filter((entry) => entry.id === server.id))
    expect(Object.keys(tools)).toEqual(['mcp_Echo_box_echo'])
    expect(fake.started).toEqual([{ kind: 'mcpStdio', server: 'mcps-echo' }])
    // A ToolSet's tools take any input, which its type cannot say.
    const echo = tools.mcp_Echo_box_echo as Tool<{ text: string }, unknown>
    const execute = expectDefined(echo.execute)
    const result = await execute(
      { text: 'hi' },
      { toolCallId: 'call-1', messages: [], context: undefined }
    )
    expect(result).toEqual({ result: 'echo: hi' })
  })
})
