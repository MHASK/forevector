import { describe, expect, test } from 'bun:test'

import { toolJSONSchema } from '@open-pencil/core/tools'
import { createToolDescriptors, TASK_TOOL_SPECS, WORK_TOOL_SPECS } from '@open-pencil/mcp/tools'

import { forgetSessionDocument, withSessionDocument } from '@/app/automation/bridge/target'
import { createWorkHandler } from '@/app/automation/bridge/work-handlers'
import { createMemoryWorkStore } from '@/app/forevector/work/memory'
import { DEVICE_SPACE } from '@/app/forevector/work/model'
import { TASK_TOOLS, WORK_REFUSED, WORK_TOOLS } from '@/app/forevector/work/tools/catalog'
import type { WorkFile, WorkHost } from '@/app/forevector/work/tools/host'

function file(key: string, name: string): WorkFile {
  return { key, name, space: DEVICE_SPACE, kind: 'design', documentId: null, updatedAt: null }
}

const FILES = [file('file:/hero.fig', 'Hero'), file('file:/logo.fig', 'Logo')]

/** A host that knows two files and does nothing else. */
const host: WorkHost = {
  files: () => FILES,
  projects: () => [{ id: DEVICE_SPACE, name: 'This device' }],
  open: async () => {
    throw new Error('not in these tests')
  },
  create: async () => {
    throw new Error('not in these tests')
  },
  brand: () => null,
  startRun: async () => {
    throw new Error('not in these tests')
  }
}

function setup() {
  const store = createMemoryWorkStore()
  const handle = createWorkHandler({ host, store: () => store })
  return { store, handle }
}

describe('the work command', () => {
  test('a check says what a risky step asks, and runs nothing', async () => {
    const { store, handle } = setup()
    const response = await handle({
      name: 'archive_files',
      args: { file_ids: ['file:/hero.fig', 'file:/logo.fig'] },
      check: true
    })
    expect(response).toEqual({
      ok: true,
      result: {
        approval: {
          tool: 'archive_files',
          risk: { kind: 'archive', count: 2 },
          detail: ['Hero', 'Logo']
        }
      }
    })
    expect(store.snapshot.value.files.size).toBe(0)
  })

  test('a check of a step that asks nothing has no approval', async () => {
    const { handle } = setup()
    const response = await handle({
      name: 'set_file_stage',
      args: { file_ids: ['file:/hero.fig'], stage: 'done' },
      check: true
    })
    expect(response).toEqual({ ok: true, result: { approval: null } })
  })

  test('a risky step runs only once approved', async () => {
    const { store, handle } = setup()
    const args = { file_ids: ['file:/hero.fig'] }

    expect(await handle({ name: 'archive_files', args })).toEqual({
      ok: false,
      error: WORK_REFUSED
    })
    expect(store.snapshot.value.files.get('file:/hero.fig')?.archived ?? null).toBeNull()

    const response = await handle({ name: 'archive_files', args, approved: true })
    expect(response).toEqual({
      ok: true,
      result: { files: ['file:/hero.fig'], archived: true }
    })
    expect(store.snapshot.value.files.get('file:/hero.fig')?.archived).not.toBeNull()
  })

  test('a step that asks nothing runs without approval', async () => {
    const { store, handle } = setup()
    const response = await handle({
      name: 'set_file_stage',
      args: { file_ids: ['file:/logo.fig'], stage: 'in-review' }
    })
    expect(response.ok).toBe(true)
    expect(store.snapshot.value.files.get('file:/logo.fig')?.stage?.id).toBe('in-review')
  })

  test('a file a session opens is the document its later calls work on', async () => {
    const store = createMemoryWorkStore()
    const opening: WorkHost = {
      ...host,
      open: async (opened) => ({ ...opened, documentId: 'tab-not-open' })
    }
    const handle = createWorkHandler({ host: opening, store: () => store })
    const agent = { session: 'session-open', kind: 'mcp' }
    const response = await handle({ name: 'open_file', args: { file_id: 'file:/hero.fig' }, agent })
    expect(response).toEqual({
      ok: true,
      result: { document_id: 'tab-not-open', name: 'Hero', file_id: 'file:/hero.fig' }
    })
    // The tab is not open in this test, so the session's call names the file it remembers.
    expect(() => withSessionDocument('session-open', {})).toThrow('"Hero"')
    forgetSessionDocument('session-open')
  })

  test('invalid arguments, an unknown tool, or an unknown file fail the command', async () => {
    const { handle } = setup()
    const invalid = await handle({
      name: 'set_file_stage',
      args: { file_ids: ['file:/logo.fig'], stage: 'shipped' },
      approved: true
    })
    expect(invalid.ok).toBe(false)
    expect('error' in invalid && invalid.error).toContain('Invalid arguments for set_file_stage')

    const checked = await handle({ name: 'set_file_stage', args: { stage: 'done' }, check: true })
    expect(checked.ok).toBe(false)

    expect(await handle({ name: 'launch_rockets', args: {} })).toEqual({
      ok: false,
      error: 'Unknown work tool: launch_rockets'
    })

    const missing = await handle({ name: 'get_file', args: { file_id: 'file:/gone.fig' } })
    expect(missing.ok).toBe(false)
    expect('error' in missing && missing.error).toContain('No file "file:/gone.fig"')

    expect((await handle({ args: {} })).ok).toBe(false)
  })
})

describe('the work tools MCP offers', () => {
  test('are the app’s, with the same names, descriptions, effects, and inputs', () => {
    const descriptors = new Map(
      createToolDescriptors(false).map((descriptor) => [descriptor.name, descriptor])
    )
    expect(WORK_TOOL_SPECS.map((spec) => spec.name)).toEqual(WORK_TOOLS.map((tool) => tool.name))
    for (const tool of WORK_TOOLS) {
      expect(descriptors.get(tool.name)).toMatchObject({
        name: tool.name,
        description: tool.description,
        effect: tool.effect
      })
      const spec = WORK_TOOL_SPECS.find((entry) => entry.name === tool.name)
      expect(spec && toolJSONSchema(spec.input)).toEqual(toolJSONSchema(tool.input))
    }
  })

  test('leave out the task tools, whose kept copies stay equal to the app’s', () => {
    const listed = new Set(createToolDescriptors(false).map((descriptor) => descriptor.name))
    expect(TASK_TOOL_SPECS.map((spec) => spec.name)).toEqual(TASK_TOOLS.map((tool) => tool.name))
    for (const tool of TASK_TOOLS) {
      expect(listed.has(tool.name)).toBe(false)
      const spec = TASK_TOOL_SPECS.find((entry) => entry.name === tool.name)
      expect(spec?.description).toBe(tool.description)
      expect(spec && toolJSONSchema(spec.input)).toEqual(toolJSONSchema(tool.input))
    }
  })
})
