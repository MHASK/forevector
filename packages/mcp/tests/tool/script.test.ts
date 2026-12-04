import { describe, expect, test } from 'bun:test'

import * as v from 'valibot'

import { createToolDescriptors } from '#mcp/tool/manifest'
import type { RPCSender } from '#mcp/tool/rpc'
import { callScriptTool, scriptTools } from '#mcp/tool/script/call'
import { SCRIPT_TOOLS, type ScriptToolName } from '#mcp/tool/script/specs'

/** The script tools over an app that answers each command with `answer`, keeping what it got. */
function tools(answer: unknown) {
  const sent: Record<string, unknown>[] = []
  const sendRPC: RPCSender = (body) => {
    sent.push(body)
    return Promise.resolve(answer)
  }
  const call = (name: ScriptToolName, args: Record<string, unknown>) =>
    callScriptTool(sendRPC, name, args, { session: 's1' })
  return { sent, call }
}

describe('script layers over MCP', () => {
  test('agents read a script, and write and run it as document writes', () => {
    const descriptors = createToolDescriptors(false)
    const byName = (name: string) => descriptors.find((entry) => entry.name === name)
    expect(byName('get_script')).toEqual(
      expect.objectContaining({ effect: 'read', capabilities: ['document:read'], enabled: true })
    )
    for (const name of ['set_script', 'run_script']) {
      expect(byName(name)).toEqual(
        expect.objectContaining({ effect: 'write', capabilities: ['document:write'] })
      )
    }
    expect(SCRIPT_TOOLS.map((tool) => tool.name)).toEqual([
      'get_script',
      'set_script',
      'run_script'
    ])
    expect(
      scriptTools(
        () => Promise.resolve({}),
        () => undefined
      ).map(([name]) => name)
    ).toEqual(SCRIPT_TOOLS.map((tool) => tool.name))
  })

  test('params are names a script can write, with plain values', () => {
    const input = SCRIPT_TOOLS[1].input
    expect(v.safeParse(input, { node_id: '1:2', params: { count: 3, on: true } }).success).toBe(
      true
    )
    expect(v.safeParse(input, { node_id: '1:2', params: { 'not a name': 1 } }).success).toBe(false)
    expect(v.safeParse(input, { node_id: '1:2', params: { nested: { a: 1 } } }).success).toBe(false)
    expect(v.safeParse(input, { node_id: '1:2', stray: true }).success).toBe(false)
  })

  test('set_script asks the app for the document named, with the agent', async () => {
    const body = { node_id: '1:2', params: { count: 3 }, children: ['1:3'] }
    const { sent, call } = tools({ ok: true, result: body })

    const result = await call('set_script', {
      node_id: '1:2',
      source: '<Frame />',
      params: { count: 3 },
      document_id: 'tab-2'
    })

    expect(result.isError).toBeFalsy()
    expect(JSON.parse(result.content[0]?.type === 'text' ? result.content[0].text : '')).toEqual(
      body
    )
    expect(sent).toEqual([
      {
        command: 'set_script',
        args: expect.objectContaining({
          node_id: '1:2',
          document_id: 'tab-2',
          agent: { session: 's1' }
        })
      }
    ])
  })

  test('a script that fails comes back as an error', async () => {
    const { call } = tools({ ok: false, error: 'params.nope is undefined' })
    const result = await call('run_script', { node_id: '1:2' })
    expect(result.isError).toBe(true)
  })
})
