import { afterEach, describe, expect, test } from 'bun:test'

import { createMCPSessionManager } from '#mcp/server/sessions'
import { BRANCH_TOOLS } from '#mcp/tool/branches/specs'
import { createToolDescriptors } from '#mcp/tool/manifest'
import { registerTools } from '#mcp/tool/registration'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
})

function request(body: unknown, sessionId?: string) {
  return new Request('http://localhost/mcp', {
    method: 'POST',
    headers: {
      accept: 'application/json, text/event-stream',
      'content-type': 'application/json',
      ...(sessionId ? { 'mcp-session-id': sessionId } : {})
    },
    body: JSON.stringify(body)
  })
}

async function read(response: Response): Promise<unknown> {
  const text = await response.text()
  return JSON.parse(text.startsWith('{') ? text : (text.split('data: ')[1] ?? ''))
}

/** An MCP server whose app answers each command with `results[command]`, keeping what it got. */
async function server(results: Record<string, unknown>) {
  const sent: { command: string; args: Record<string, unknown> }[] = []
  const manager = createMCPSessionManager({
    serverVersion: '0.0.0',
    registerTools: (mcpServer, agentSession, onToolSettled) =>
      registerTools(mcpServer, {
        policy: { allowEval: false, disabledTools: [], scope: 'document' },
        agentSession,
        onToolSettled,
        sendRPC: async (body) => {
          const { command, args } = body as { command: string; args: Record<string, unknown> }
          if (command === 'list_documents') return { ok: true, result: { documents: [] } }
          sent.push({ command, args })
          return { ok: true, ...(results[command] as object) }
        }
      })
  })
  cleanups.push(() => manager.clear())
  const connection = await manager.resolveTransport(undefined)
  if ('error' in connection) throw new Error(connection.error)
  const init = await connection.handleRequest(
    request({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '1' }
      }
    })
  )
  const sessionId = init.headers.get('mcp-session-id') ?? undefined
  let id = 1
  const call = async (name: string, args: Record<string, unknown>) => {
    const message = await read(
      await connection.handleRequest(
        request(
          { jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } },
          sessionId
        )
      )
    )
    const { result } = message as { result: { isError?: boolean; content: { text?: string }[] } }
    return { isError: result.isError, body: JSON.parse(result.content[0]?.text ?? 'null') }
  }
  const list = async () => {
    const message = await read(
      await connection.handleRequest(
        request({ jsonrpc: '2.0', id: ++id, method: 'tools/list', params: {} }, sessionId)
      )
    )
    return (message as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name)
  }
  return { sent, call, list }
}

const BRANCH = { name: 'edits-to-landing', id: 'b1', main: false, main_file: '/Users/ana/L.fig' }

describe('which line a document is on', () => {
  test('agents read it with two tools, and none of them merges', async () => {
    const descriptors = createToolDescriptors(false)
    for (const tool of BRANCH_TOOLS) {
      expect(descriptors.filter((entry) => entry.name === tool.name)).toEqual([
        expect.objectContaining({ effect: 'read', availability: 'default', enabled: true })
      ])
    }
    expect(descriptors.filter((entry) => entry.name.includes('merge'))).toEqual([])
    const { list } = await server({})
    const names = await list()
    expect(names).toContain('get_branch')
    expect(names).toContain('list_branches')
    expect(names.filter((name) => name.includes('merge'))).toEqual([])
  })

  test('get_branch asks the app about the document named, and passes the target on', async () => {
    const answer = { result: { branch: BRANCH, merge_waits_for: ['no-approval'] } }
    const { sent, call } = await server({ get_branch: { ...answer, target: { branch: BRANCH } } })

    const read = await call('get_branch', { document_id: 'tab-2' })

    expect(read.isError).toBeFalsy()
    expect(read.body).toEqual({ ...answer.result, target: { branch: BRANCH } })
    expect(sent).toEqual([
      { command: 'get_branch', args: expect.objectContaining({ document_id: 'tab-2' }) }
    ])
  })

  test('save_document says where the save went and what to tell the person', async () => {
    const note =
      'Saved to branch "edits-to-landing"; /Users/ana/L.fig is unchanged until a person merges the branch.'
    const { call } = await server({
      save_document: {
        result: { saved: true, saved_to: 'branch', note },
        target: { branch: BRANCH }
      }
    })

    const saved = await call('save_document', {})

    expect(saved.body).toEqual({
      saved: true,
      saved_to: 'branch',
      note,
      target: { branch: BRANCH }
    })
  })
})
