import { describe, expect, test } from 'bun:test'
import { createInterface } from 'node:readline'
import { PassThrough } from 'node:stream'

import * as v from 'valibot'

import {
  stdioPathConsent,
  workConsentFor,
  workConsentSummary,
  type PathConsent,
  type WorkConsent,
  type WorkConsentRequest
} from '#mcp/consent'
import { createToolDescriptors } from '#mcp/tool/manifest'
import type { RPCSender } from '#mcp/tool/rpc'
import { callWorkTool, workRiskAction } from '#mcp/tool/work/call'
import { WORK_TOOL_SPECS } from '#mcp/tool/work/specs'

const approval = { tool: 'archive_files', risk: { kind: 'archive', count: 2 }, detail: ['A', 'B'] }

/** The app's side of `work`: answers a check with `checked`, a call with `result`, keeping both. */
function app(checked: unknown, result: unknown = { archived: true }) {
  const sent: Record<string, unknown>[] = []
  const sendRPC: RPCSender = async (body) => {
    const args = v.parse(v.record(v.string(), v.unknown()), body.args)
    sent.push({ command: body.command, ...args })
    return { ok: true, result: args.check ? { approval: checked } : result }
  }
  return { sent, sendRPC }
}

function text(result: { content: { type: string; text?: string }[] }): string {
  return result.content[0]?.text ?? ''
}

describe('work tool descriptors', () => {
  test('every work tool is listed once, as a default tool after the document tools', () => {
    const names = createToolDescriptors(false).map((descriptor) => descriptor.name)
    for (const spec of WORK_TOOL_SPECS) {
      expect(names.filter((name) => name === spec.name)).toHaveLength(1)
    }
    const listed = createToolDescriptors(true).find((entry) => entry.name === 'archive_files')
    expect(listed).toMatchObject({
      effect: 'write',
      availability: 'default',
      capabilities: ['document:write'],
      enabled: true
    })
  })

  test('each risk kind reads as a sentence, and an unknown one names its tool', () => {
    expect(workRiskAction('archive', 'archive_files')).toBe('Archive files')
    expect(workRiskAction('later', 'some_tool')).toBe('Run some_tool')
  })
})

describe('callWorkTool', () => {
  test('a step that asks nothing runs once checked, without asking', async () => {
    const { sent, sendRPC } = app(null, { files: ['file:/a.fig'], archived: false })
    const asked: WorkConsentRequest[] = []
    const consent: WorkConsent = async (request) => {
      asked.push(request)
    }
    const args = { file_ids: ['file:/a.fig'], archived: false }

    const result = await callWorkTool(sendRPC, {
      name: 'archive_files',
      args,
      agent: { session: 's1' },
      consent,
      client: 'cli'
    })

    expect(result.isError).toBeFalsy()
    expect(JSON.parse(text(result))).toEqual({ files: ['file:/a.fig'], archived: false })
    expect(asked).toEqual([])
    expect(sent).toEqual([
      { command: 'work', name: 'archive_files', args, agent: { session: 's1' }, check: true },
      { command: 'work', name: 'archive_files', args, agent: { session: 's1' }, approved: true }
    ])
  })

  test('a risky step asks the person with what it touches, and runs once allowed', async () => {
    const { sent, sendRPC } = app(approval)
    const asked: WorkConsentRequest[] = []
    const consent: WorkConsent = async (request) => {
      asked.push(request)
    }

    const result = await callWorkTool(sendRPC, {
      name: 'archive_files',
      args: { file_ids: ['a', 'b'] },
      consent,
      client: 'claude-code'
    })

    expect(result.isError).toBeFalsy()
    expect(asked).toEqual([
      {
        tool: 'archive_files',
        risk: 'archive',
        action: 'Archive files',
        detail: ['A', 'B'],
        client: 'claude-code'
      }
    ])
    expect(sent.map((body) => body.approved ?? body.check)).toEqual([true, true])
  })

  test('a refused step never reaches the app as a call', async () => {
    const { sent, sendRPC } = app(approval)
    const refuse: WorkConsent = async () => {
      throw new Error('The person did not allow archive_files')
    }

    const result = await callWorkTool(sendRPC, {
      name: 'archive_files',
      args: { file_ids: ['a'] },
      consent: refuse,
      client: undefined
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toContain('did not allow')
    expect(sent).toHaveLength(1)
    expect(sent[0].check).toBe(true)
  })

  test('without a consent a risky step goes through, as paths do', async () => {
    const { sent, sendRPC } = app(approval)
    const result = await callWorkTool(sendRPC, {
      name: 'archive_files',
      args: { file_ids: ['a'] },
      consent: undefined,
      client: undefined
    })
    expect(result.isError).toBeFalsy()
    expect(sent.at(-1)?.approved).toBe(true)
  })

  test("the app's refusal of a call reads as the tool's error", async () => {
    const sendRPC: RPCSender = async () => ({ ok: false, error: 'No file "x". Find its id.' })
    const result = await callWorkTool(sendRPC, {
      name: 'get_file',
      args: { file_id: 'x' },
      consent: undefined,
      client: undefined
    })
    expect(result.isError).toBe(true)
    expect(JSON.parse(text(result))).toEqual({ error: 'No file "x". Find its id.' })
  })

  test("a file's preview comes back as an image beside the rest of the answer", async () => {
    const { sendRPC } = app(null, {
      id: 'file:/a.fig',
      name: 'A',
      mimeType: 'image/webp',
      base64: 'UklGRg=='
    })
    const result = await callWorkTool(sendRPC, {
      name: 'get_file',
      args: { file_id: 'file:/a.fig', preview: true },
      consent: undefined,
      client: undefined
    })
    expect(JSON.parse(text(result))).toEqual({ id: 'file:/a.fig', name: 'A' })
    expect(result.content[1]).toEqual({ type: 'image', data: 'UklGRg==', mimeType: 'image/webp' })
  })
})

const workQuestionSchema = v.pipe(
  v.string(),
  v.parseJson(),
  v.strictObject({
    type: v.literal('consent'),
    id: v.number(),
    tool: v.string(),
    access: v.literal('write'),
    path: v.string(),
    client: v.optional(v.string()),
    kind: v.literal('work'),
    risk: v.string(),
    action: v.string(),
    detail: v.array(v.string())
  })
)

/** A stdio consent with the desktop app's end of its streams. */
function desktop() {
  const input = new PassThrough()
  const output = new PassThrough()
  const consent = stdioPathConsent(input, output)
  const lines: string[] = []
  const waiters: (() => void)[] = []
  createInterface({ input: output }).on('line', (line) => {
    lines.push(line)
    for (const wake of waiters.splice(0)) wake()
  })
  async function line(index: number): Promise<string> {
    if (lines.length > index) return lines[index]
    await new Promise<void>((resolve) => {
      waiters.push(resolve)
    })
    return line(index)
  }
  return {
    consent,
    line,
    answer(id: number, allowed: boolean) {
      input.write(`${JSON.stringify({ type: 'consent', id, allowed })}\n`)
    }
  }
}

const archive: WorkConsentRequest = {
  tool: 'archive_files',
  risk: 'archive',
  action: 'Archive files',
  detail: ['Hero', 'Logo'],
  client: 'claude-code'
}

describe('stdio work consent', () => {
  test('asks over the path consent’s streams, in a line a file question can show', async () => {
    const app = desktop()
    const work = workConsentFor(app.consent)
    if (!work) throw new Error('A stdio consent asks about work too')
    const pending = work(archive)

    const question = v.parse(workQuestionSchema, await app.line(0))
    expect(question).toEqual({
      type: 'consent',
      id: question.id,
      tool: 'archive_files',
      access: 'write',
      path: 'Archive files: Hero, Logo',
      client: 'claude-code',
      kind: 'work',
      risk: 'archive',
      action: 'Archive files',
      detail: ['Hero', 'Logo']
    })
    app.answer(question.id, true)
    await expect(pending).resolves.toBeUndefined()
  })

  test('asks again for every step, and throws once refused', async () => {
    const app = desktop()
    const work = workConsentFor(app.consent)
    if (!work) throw new Error('A stdio consent asks about work too')
    const first = work(archive)
    app.answer(v.parse(workQuestionSchema, await app.line(0)).id, true)
    await first

    const second = work(archive)
    const asked = v.parse(workQuestionSchema, await app.line(1))
    app.answer(asked.id, false)
    await expect(second).rejects.toThrow('did not allow archive_files')
  })

  test('shares question ids with path questions, so answers never cross', async () => {
    const app = desktop()
    const work = workConsentFor(app.consent)
    if (!work) throw new Error('A stdio consent asks about work too')
    const saving = app.consent({ tool: 'save_document', access: 'write', path: '/root/a.fig' })
    const archiving = work(archive)
    const pathQuestion = v.parse(
      v.pipe(v.string(), v.parseJson(), v.object({ id: v.number() })),
      await app.line(0)
    )
    const workQuestion = v.parse(workQuestionSchema, await app.line(1))
    expect(workQuestion.id).not.toBe(pathQuestion.id)

    const outcomes = Promise.allSettled([saving, archiving])
    app.answer(workQuestion.id, false)
    app.answer(pathQuestion.id, true)
    const [saved, archived] = await outcomes
    expect(saved.status).toBe('fulfilled')
    expect(archived.status).toBe('rejected')
  })

  test('a consent of its own has no work consent, and a summary without detail is the action', () => {
    const own: PathConsent = async () => undefined
    expect(workConsentFor(own)).toBeUndefined()
    expect(workConsentFor(undefined)).toBeUndefined()
    expect(workConsentSummary({ action: 'Hand a task to an agent', detail: [] })).toBe(
      'Hand a task to an agent'
    )
  })
})
