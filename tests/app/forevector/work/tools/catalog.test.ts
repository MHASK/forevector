import { describe, expect, test } from 'bun:test'

import { createMemoryWorkStore, DEVICE_SPACE_INFO } from '@/app/forevector/work/memory'
import { DEVICE_SPACE, stageOf } from '@/app/forevector/work/model'
import {
  checkWorkTool,
  runWorkTool,
  TASK_TOOLS,
  WORK_REFUSED,
  WORK_TOOL_NAMES
} from '@/app/forevector/work/tools/catalog'
import type {
  WorkApproval,
  WorkFile,
  WorkHost,
  WorkToolContext
} from '@/app/forevector/work/tools/host'

const FILES: WorkFile[] = [
  {
    key: 'file:/hero.fig',
    name: 'Hero',
    space: DEVICE_SPACE,
    kind: 'design',
    documentId: 'tab-1',
    updatedAt: null
  },
  {
    key: 'file:/logo.fig',
    name: 'Logo',
    space: DEVICE_SPACE,
    kind: 'design',
    documentId: null,
    updatedAt: null
  }
]

function setup(allow = true) {
  const store = createMemoryWorkStore({
    actor: { user: 'ada', device: 'ada-laptop' },
    spaces: [DEVICE_SPACE_INFO]
  })
  const asked: WorkApproval[] = []
  const opened: string[] = []
  const created: string[] = []
  const host: WorkHost = {
    files: () => FILES,
    projects: () => [{ id: DEVICE_SPACE, name: 'This device' }],
    open: async (file, show) => {
      opened.push(`${file.key}:${show}`)
      return { documentId: 'tab-9', name: file.name, key: file.key }
    },
    create: async (request) => {
      created.push(`${request.name}:${request.show}`)
      return { documentId: 'tab-10', name: request.name, key: 'recovery:new' }
    },
    brand: () => '# Brand',
    startRun: async () => {
      throw new Error('not in this test')
    }
  }
  const context: WorkToolContext = {
    store,
    host,
    approve: async (request) => {
      asked.push(request)
      return allow
    }
  }
  return { store, context, asked, opened, created }
}

describe('the work tools', () => {
  test('offered are the file tools and the brand; the task tools are kept for runs only', () => {
    expect(new Set(WORK_TOOL_NAMES)).toEqual(
      new Set([
        'list_files',
        'get_file',
        'open_file',
        'create_file',
        'archive_files',
        'move_files',
        'get_brand'
      ])
    )
    expect(new Set(TASK_TOOLS.map((tool) => tool.name))).toEqual(
      new Set([
        'set_file_stage',
        'list_tasks',
        'get_task',
        'create_task',
        'update_task',
        'start_agent_task',
        'claim_task',
        'finish_task',
        'split_task'
      ])
    )
    for (const tool of [...WORK_TOOL_NAMES, ...TASK_TOOLS.map((entry) => entry.name)]) {
      expect(checkWorkTool(tool, {}, setup().context)).not.toEqual({
        error: `Unknown work tool: ${tool}`
      })
    }
  })

  test('list the files this device knows, with their stage', async () => {
    const { context } = setup()
    const result = await runWorkTool('list_files', {}, context)
    expect(result).toMatchObject({
      files: [
        { id: 'file:/hero.fig', name: 'Hero', stage: 'backlog', document_id: 'tab-1' },
        { id: 'file:/logo.fig', name: 'Logo', stage: 'backlog', document_id: null }
      ],
      more: 0
    })
  })

  test('move a file’s stage without asking', async () => {
    const { store, context, asked } = setup()
    const result = await runWorkTool(
      'set_file_stage',
      { file_ids: ['file:/hero.fig'], stage: 'in-progress' },
      context
    )
    expect(result).toEqual({ moved: ['file:/hero.fig'], stage: 'in-progress' })
    expect(stageOf(store.snapshot.value.files.get('file:/hero.fig'))).toBe('in-progress')
    expect(asked).toEqual([])
  })

  test('ask before archiving, and leave the file be when the person says no', async () => {
    const refused = setup(false)
    const result = await runWorkTool(
      'archive_files',
      { file_ids: ['file:/logo.fig'] },
      refused.context
    )
    expect(result).toEqual({ error: WORK_REFUSED })
    expect(refused.asked.map((request) => request.risk.kind)).toEqual(['archive'])
    expect(refused.asked[0]?.detail).toEqual(['Logo'])
    expect(refused.store.snapshot.value.files.get('file:/logo.fig')?.archived ?? null).toBeNull()

    const allowed = setup(true)
    await runWorkTool('archive_files', { file_ids: ['file:/logo.fig'] }, allowed.context)
    expect(allowed.store.snapshot.value.files.get('file:/logo.fig')?.archived).toBeTruthy()
  })

  test('ask before assigning a teammate to a new task, not before assigning me', async () => {
    const { context, asked } = setup()
    const mine = await runWorkTool(
      'create_task',
      { title: 'Hero copy', assignees: ['me'] },
      context
    )
    expect(mine).toMatchObject({ title: 'Hero copy', assignees: ['ada'], status: 'backlog' })
    expect(asked).toEqual([])
    await runWorkTool('create_task', { title: 'Logo', assignees: ['bea'] }, context)
    expect(asked.map((request) => request.risk.kind)).toEqual(['assign-people'])
  })

  test('point a task at a file and find it by handle', async () => {
    const { context } = setup()
    const created = await runWorkTool(
      'create_task',
      { title: 'Hero copy', file_id: 'file:/hero.fig' },
      context
    )
    expect(created).toMatchObject({ file_id: 'file:/hero.fig' })
    const handle = (created as { handle: string }).handle
    expect(await runWorkTool('get_task', { task_id: handle }, context)).toMatchObject({
      title: 'Hero copy'
    })
    expect(await runWorkTool('list_tasks', { file_id: 'file:/hero.fig' }, context)).toMatchObject({
      tasks: [{ handle }],
      me: 'ada'
    })
  })

  test('open and make files behind the tab in front unless asked', async () => {
    const { context, opened, created } = setup()
    expect(await runWorkTool('open_file', { file_id: 'file:/logo.fig' }, context)).toEqual({
      document_id: 'tab-9',
      name: 'Logo',
      file_id: 'file:/logo.fig'
    })
    await runWorkTool('create_file', { name: 'Poster', show: 'front' }, context)
    expect(opened).toEqual(['file:/logo.fig:background'])
    expect(created).toEqual(['Poster:front'])
  })

  test('answer an error, not a throw, for bad arguments and unknown names', async () => {
    const { context } = setup()
    expect(await runWorkTool('set_file_stage', { file_ids: 'x' }, context)).toMatchObject({
      error: expect.stringContaining('Invalid arguments for set_file_stage')
    })
    expect(await runWorkTool('get_file', { file_id: 'file:/nope.fig' }, context)).toMatchObject({
      error: expect.stringContaining('No file')
    })
    expect(await runWorkTool('draw_circle', {}, context)).toEqual({
      error: 'Unknown work tool: draw_circle'
    })
  })

  test('say what a call would ask, without running it', () => {
    const { context } = setup()
    expect(
      checkWorkTool(
        'move_files',
        { file_ids: ['file:/hero.fig'], project_id: DEVICE_SPACE },
        context
      )
    ).toMatchObject({
      approval: { tool: 'move_files', risk: { kind: 'move-project', count: 1 } }
    })
    expect(checkWorkTool('list_files', {}, context)).toEqual({ approval: null })
  })

  test('give the brand guide', async () => {
    const { context } = setup()
    expect(await runWorkTool('get_brand', {}, context)).toEqual({ brand: '# Brand' })
  })
})
