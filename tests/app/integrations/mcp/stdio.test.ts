import { afterEach, describe, expect, test } from 'bun:test'

import {
  commandLine,
  EnvNameError,
  parseEnv,
  splitArgs
} from '@/app/integrations/mcp/stdio/command-line'
import {
  createMCPStdioDraft,
  matchesApproval,
  mcpStdioSettings,
  planMCPStdioServer
} from '@/app/integrations/mcp/stdio/store'
import { HostStdioTransport } from '@/app/integrations/mcp/stdio/transport'
import type { MCPStdioDraft, MCPStdioServer } from '@/app/integrations/mcp/stdio/types'

import { fakeStdioHost } from '#tests/helpers/mcp/fake-stdio-host'

const server: MCPStdioServer = {
  id: 'mcps-github',
  name: 'GitHub',
  enabled: true,
  command: 'npx',
  args: ['-y', '@modelcontextprotocol/server-github'],
  envKeys: ['GITHUB_TOKEN']
}

function draft(overrides: Partial<MCPStdioDraft> = {}): MCPStdioDraft {
  return { ...createMCPStdioDraft(), name: 'GitHub', command: 'npx', ...overrides }
}

afterEach(() => {
  mcpStdioSettings.value = { version: 1, servers: [] }
})

describe('stdio command lines', () => {
  test('splits arguments as typed, with quotes and escapes and no expansion', () => {
    expect(splitArgs(`-y "@a/b c" 'd e' f\\ g $HOME ''`)).toEqual([
      '-y',
      '@a/b c',
      'd e',
      'f g',
      '$HOME',
      ''
    ])
    expect(() => splitArgs('"open')).toThrow('never closed')
  })

  test('shows a command line that reads back to the same words', () => {
    const args = ['a b', "it's", '--flag=1', '']
    const line = commandLine('npx', args)
    expect(line).toBe(`npx 'a b' 'it'"'"'s' --flag=1 ''`)
    expect(splitArgs(line)).toEqual(['npx', ...args])
  })

  test('reads NAME=value lines and refuses a name that is not one', () => {
    expect(parseEnv('# token\nGITHUB_TOKEN = ghp_1\n\nEMPTY\nURL=a=b')).toEqual({
      GITHUB_TOKEN: 'ghp_1',
      EMPTY: '',
      URL: 'a=b'
    })
    expect(() => parseEnv('1BAD=x')).toThrow(EnvNameError)
  })
})

describe('planMCPStdioServer', () => {
  test('names the field that is wrong', () => {
    expect(planMCPStdioServer(draft({ name: ' ' }))).toMatchObject({ field: 'name' })
    expect(planMCPStdioServer(draft({ name: 'Tomadora' }))).toMatchObject({ code: 'taken' })
    expect(planMCPStdioServer(draft({ name: 'open-pencil' }))).toMatchObject({ code: 'taken' })
    expect(planMCPStdioServer(draft({ command: 'bash' }))).toMatchObject({ code: 'launcher' })
    expect(planMCPStdioServer(draft({ command: 'sh' }))).toMatchObject({ code: 'launcher' })
    expect(planMCPStdioServer(draft({ args: '"x' }))).toMatchObject({ field: 'args' })
    expect(planMCPStdioServer(draft({ env: 'A-B=1' }))).toMatchObject({ field: 'env', name: 'A-B' })
  })

  test('keeps a launcher or a full path, and only the variables’ names', () => {
    const planned = planMCPStdioServer(
      draft({ command: '/opt/bin/server', args: '--port 3 "a b"', env: 'Z=1\nA=2' })
    )
    if (!planned.ok) throw new Error('not planned')
    expect(planned.plan.server).toMatchObject({
      command: '/opt/bin/server',
      args: ['--port', '3', 'a b'],
      envKeys: ['A', 'Z']
    })
    expect(planned.plan.env).toEqual({ Z: '1', A: '2' })
  })

  test('keeps an existing server’s variables when none are typed', () => {
    mcpStdioSettings.value = { version: 1, servers: [server] }
    const planned = planMCPStdioServer(createMCPStdioDraft(server))
    if (!planned.ok) throw new Error('not planned')
    expect(planned.plan.env).toBe('keep')
    expect(planned.plan.server.envKeys).toEqual(['GITHUB_TOKEN'])
  })
})

describe('matchesApproval', () => {
  const approval = { command: 'npx', args: [...server.args], envKeys: ['GITHUB_TOKEN'] }

  test('holds only for the exact command line and variable names', () => {
    expect(matchesApproval(server, approval)).toBe(true)
    expect(matchesApproval(server, null)).toBe(false)
    expect(matchesApproval({ ...server, args: ['-y', 'other'] }, approval)).toBe(false)
    expect(matchesApproval({ ...server, command: 'bunx' }, approval)).toBe(false)
    expect(matchesApproval({ ...server, envKeys: [] }, approval)).toBe(false)
  })
})

describe('HostStdioTransport', () => {
  test('starts the approved server by id and puts its lines back together', async () => {
    const host = fakeStdioHost()
    const transport = new HostStdioTransport('mcps-github', host.start)
    const received: unknown[] = []
    transport.onmessage = (message) => received.push(message)
    await transport.start()
    expect(host.started).toEqual([{ kind: 'mcpStdio', server: 'mcps-github' }])
    await transport.send({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    expect(received).toHaveLength(1)
    expect(received[0]).toMatchObject({ id: 1, result: { tools: [{ name: 'echo' }] } })
    let closed = false
    transport.onclose = () => (closed = true)
    await transport.close()
    expect(closed).toBe(true)
    await expect(transport.send({ jsonrpc: '2.0', id: 2, method: 'ping' })).rejects.toThrow(
      'not running'
    )
  })
})
