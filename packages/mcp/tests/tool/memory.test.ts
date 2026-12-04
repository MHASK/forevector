import { describe, expect, test } from 'bun:test'

import { MCP_SERVER_INSTRUCTIONS } from '#mcp/instructions'
import { createToolDescriptors } from '#mcp/tool/manifest'
import { callMemoryTool, memoryResult, memoryTools } from '#mcp/tool/memory/call'
import { MEMORY_TOOLS, type MemoryToolName } from '#mcp/tool/memory/specs'
import type { RPCSender } from '#mcp/tool/rpc'

/** The memory tools over an app that answers each command with `answer`, keeping what it got. */
function tools(answer: unknown) {
  const sent: Record<string, unknown>[] = []
  const sendRPC: RPCSender = (body) => {
    sent.push(body)
    return Promise.resolve(answer)
  }
  const call = (name: MemoryToolName, args: Record<string, unknown>) =>
    callMemoryTool(sendRPC, name, args, { session: 's1' })
  return { sent, call }
}

describe('design memory over MCP', () => {
  test('agents read the memory and only suggest rules to it', () => {
    const descriptors = createToolDescriptors(false)
    const memory = descriptors.filter((entry) => entry.name.includes('design_memory'))
    expect(memory).toEqual([
      expect.objectContaining({ name: 'get_design_memory', effect: 'read', enabled: true })
    ])
    expect(descriptors.find((entry) => entry.name === 'suggest_design_rule')).toEqual(
      expect.objectContaining({ effect: 'write', enabled: true })
    )
    // No tool adds a rule or a pin without a person.
    const names = descriptors.map((entry) => entry.name)
    for (const name of ['add_design_rule', 'pin_design_reference', 'accept_design_rule']) {
      expect(names).not.toContain(name)
    }
    expect(MEMORY_TOOLS.map((tool) => tool.name)).toEqual([
      'get_design_memory',
      'suggest_design_rule'
    ])
    expect(
      memoryTools(
        () => Promise.resolve({}),
        () => undefined
      ).map(([name]) => name)
    ).toEqual(MEMORY_TOOLS.map((tool) => tool.name))
  })

  test('every session is told to read the memory first', () => {
    expect(MCP_SERVER_INSTRUCTIONS).toContain('get_design_memory')
    expect(MCP_SERVER_INSTRUCTIONS).toContain('suggest_design_rule')
  })

  test('get_design_memory asks the app for the document named, with the agent', async () => {
    const body = { file: 'Landing', rules: [{ id: 'r1', rule: 'Use 8px radius' }] }
    const { sent, call } = tools({ ok: true, result: body })

    const result = await call('get_design_memory', { document_id: 'tab-2' })

    expect(result.isError).toBeFalsy()
    expect(JSON.parse(result.content[0]?.type === 'text' ? result.content[0].text : '')).toEqual(
      body
    )
    expect(sent).toEqual([
      {
        command: 'get_design_memory',
        args: expect.objectContaining({ document_id: 'tab-2', agent: { session: 's1' } })
      }
    ])
  })

  test('suggest_design_rule passes the rule on and reports a refusal as an error', async () => {
    const { sent, call } = tools({ ok: false, error: 'This is a rule of the file already.' })

    const result = await call('suggest_design_rule', { rule: 'Use 8px radius', after_review: true })

    expect(result.isError).toBe(true)
    expect(sent[0]).toEqual({
      command: 'suggest_design_rule',
      args: expect.objectContaining({ rule: 'Use 8px radius', after_review: true })
    })
  })

  test('reference previews come back as images, named in the text by node', () => {
    const result = memoryResult('get_design_memory', {
      rules: [],
      images: [{ node_id: '1:2', base64: 'iVBORw0KGgo=', mimeType: 'image/png' }]
    })

    expect(result.content).toEqual([
      { type: 'text', text: expect.stringContaining('"node_id": "1:2"') },
      { type: 'image', data: 'iVBORw0KGgo=', mimeType: 'image/png' }
    ])
    expect(JSON.stringify(result.content[0])).not.toContain('iVBORw0KGgo=')
  })

  test('an answer without previews stays text', () => {
    const result = memoryResult('get_design_memory', { rules: [] })
    expect(result.content).toEqual([{ type: 'text', text: expect.any(String) }])
  })
})
