/**
 * Forevector: the work tools, defined once and offered three ways: to the Home chat and agent
 * runs (`ai.ts`), to the automation bridge (`src/app/automation/bridge/work-handlers.ts`), and,
 * through the bridge, to MCP clients (`packages/mcp/src/tool/work/specs.ts`, whose names,
 * descriptions and inputs a test keeps equal to these). The task tools (`TASK_TOOLS`) are kept for
 * an agent run's own chat only. They read and write Home's work through the
 * `WorkStore` and open and make files through the `WorkHost`; a risky step asks the person first
 * (`risk.ts`).
 */
import { uniq } from 'es-toolkit'
import { fromUint8Array } from 'js-base64'
import * as v from 'valibot'

import { errorMessage } from '@open-pencil/std/errors'
import { isRecord } from '@open-pencil/std/records'

import { DEVICE_SPACE, stageOf } from '../model'
import type { FileEntry, Task, TaskTarget, WorkSnapshot } from '../types'
import type { WorkApproval, WorkFile, WorkToolContext } from './host'
import { classifyWorkRisk } from './risk'
import {
  archiveFilesSchema,
  createFileSchema,
  createTaskSchema,
  getBrandSchema,
  getFileSchema,
  getTaskSchema,
  listFilesSchema,
  listTasksSchema,
  moveFilesSchema,
  openFileSchema,
  setFileStageSchema,
  startAgentTaskSchema,
  updateTaskSchema,
  claimTaskSchema,
  finishTaskSchema,
  splitTaskSchema
} from './schema'

/** A work tool: what it is for, what it takes, whether it writes, and what it does. */
export interface WorkToolDef<Schema extends v.GenericSchema = v.GenericSchema> {
  readonly name: string
  readonly description: string
  readonly input: Schema
  readonly effect: 'read' | 'write'
  run(args: v.InferOutput<Schema>, context: WorkToolContext): Promise<unknown>
}

function define<Schema extends v.GenericSchema>(def: WorkToolDef<Schema>): WorkToolDef {
  return def
}

/** At most this many items a list answers with; the rest are counted. */
const LIST_LIMIT = 200
/** At most this many lines a question about a step lists. */
const DETAIL_LINES = 10
/** How much of a task's history `get_task` gives. */
const HISTORY_SHOWN = 20

/** The files the host knows, with every staged file it does not, by key. */
function knownFiles(context: WorkToolContext): WorkFile[] {
  const { files } = context.store.snapshot.value
  const listed = [...context.host.files()]
  const keys = new Set(listed.map((file) => file.key))
  for (const entry of files.values()) {
    if (keys.has(entry.key)) continue
    listed.push({
      key: entry.key,
      name: entry.key,
      space: entry.space,
      kind: null,
      documentId: null,
      updatedAt: null
    })
  }
  return listed
}

function findFile(context: WorkToolContext, id: string): WorkFile {
  const file = knownFiles(context).find((entry) => entry.key === id)
  if (!file) throw new Error(`No file "${id}". Find its id with list_files.`)
  return file
}

/** Where a file's work is written: its own entry's space, else the space the host gives it. */
function fileRef(context: WorkToolContext, file: WorkFile): { key: string; space: string } {
  const { files, spaces } = context.store.snapshot.value
  const space = files.get(file.key)?.space ?? file.space
  return { key: file.key, space: spaces.has(space) ? space : DEVICE_SPACE }
}

function fileView(file: WorkFile, entry: FileEntry | undefined) {
  return {
    id: file.key,
    name: file.name,
    project_id: entry?.space ?? file.space,
    stage: stageOf(entry),
    archived: Boolean(entry?.archived),
    document_id: file.documentId,
    updated_at: file.updatedAt
  }
}

function findTask(snapshot: WorkSnapshot, id: string): Task {
  const task =
    snapshot.tasks.get(id) ?? [...snapshot.tasks.values()].find((entry) => entry.handle === id)
  if (!task) throw new Error(`No task "${id}". Find its id with list_tasks.`)
  return task
}

function taskSummary(task: Task) {
  return {
    id: task.id,
    handle: task.handle,
    title: task.title,
    project_id: task.space,
    status: task.status,
    priority: task.priority,
    assignees: task.assignees,
    agent: task.agent?.label ?? null,
    run: task.run ? { state: task.run.state, step: task.run.step } : null,
    file_id: task.target?.fileKey ?? null,
    archived: Boolean(task.archived)
  }
}

function taskDetail(task: Task) {
  const run = task.run
  return {
    ...taskSummary(task),
    description: task.description,
    target: task.target,
    created_by: task.createdBy,
    created_at: new Date(task.createdAt).toISOString(),
    run: run
      ? {
          state: run.state,
          step: run.step,
          summary: run.summary,
          note: run.note,
          changes: run.changes,
          runner: task.agent?.runnerUser ?? null,
          started_at: new Date(run.startedAt).toISOString(),
          ended_at: run.endedAt === null ? null : new Date(run.endedAt).toISOString()
        }
      : null,
    history: task.activity.slice(-HISTORY_SHOWN)
  }
}

/** `me` is the person the agent works for; everyone else is named by user id. */
function people(context: WorkToolContext, assignees: readonly string[] | undefined) {
  if (!assignees) return undefined
  const me = context.store.actor.user
  return uniq(assignees.map((person) => (person === 'me' ? me : person)))
}

/** The space a new task or file goes in: the one asked for, the file's, or this device's. */
function spaceFor(context: WorkToolContext, project: string | undefined, file?: WorkFile) {
  const { spaces } = context.store.snapshot.value
  const space = project ?? (file ? fileRef(context, file).space : DEVICE_SPACE)
  if (!spaces.has(space)) throw new Error(`No project "${space}". Find its id with list_files.`)
  return space
}

function targetOf(
  context: WorkToolContext,
  args: { file_id?: string; page_id?: string; node_id?: string; target_label?: string }
): { file?: WorkFile; target?: TaskTarget } {
  if (!args.file_id) return {}
  const file = findFile(context, args.file_id)
  return {
    file,
    target: {
      fileKey: file.key,
      ...(args.page_id && { pageId: args.page_id }),
      ...(args.node_id && { nodeId: args.node_id }),
      label: args.target_label ?? file.name
    }
  }
}

/** Names the things a step touches, at most `DETAIL_LINES` of them. */
function lines(items: readonly string[]): string[] {
  if (items.length <= DETAIL_LINES) return [...items]
  return [...items.slice(0, DETAIL_LINES - 1), `+${items.length - DETAIL_LINES + 1}`]
}

export const WORK_TOOLS: readonly WorkToolDef[] = [
  define({
    name: 'list_files',
    description:
      'List files with their id, project, and open tab. Filter by name, project, or archived.',
    input: listFilesSchema,
    effect: 'read',
    async run(args, context) {
      const { files } = context.store.snapshot.value
      const query = args.query?.toLocaleLowerCase()
      const matching = knownFiles(context)
        .map((file) => fileView(file, files.get(file.key)))
        .filter(
          (file) =>
            file.archived === (args.archived ?? false) &&
            (!query || file.name.toLocaleLowerCase().includes(query)) &&
            (!args.project_id || file.project_id === args.project_id) &&
            (!args.stage || file.stage === args.stage)
        )
      return {
        files: matching.slice(0, LIST_LIMIT),
        more: Math.max(0, matching.length - LIST_LIMIT),
        projects: context.host.projects()
      }
    }
  }),
  define({
    name: 'get_file',
    description: 'A file’s project and open tab, and its preview image when asked.',
    input: getFileSchema,
    effect: 'read',
    async run(args, context) {
      const snapshot = context.store.snapshot.value
      const file = findFile(context, args.file_id)
      const entry = snapshot.files.get(file.key)
      const tasks = [...snapshot.tasks.values()]
        .filter((task) => task.target?.fileKey === file.key && !task.archived)
        .map(taskSummary)
      const preview = args.preview && entry?.previewHash
      const bytes = preview ? context.store.preview(preview) : undefined
      return {
        ...fileView(file, entry),
        moves: entry?.moves ?? [],
        tasks,
        ...(bytes && { mimeType: 'image/webp', base64: fromUint8Array(bytes) })
      }
    }
  }),
  define({
    name: 'open_file',
    description:
      'Open a file in a tab behind the tab in front; show "front" brings it forward only when no document is in front. Its document_id goes to design tools.',
    input: openFileSchema,
    effect: 'read',
    async run(args, context) {
      const file = findFile(context, args.file_id)
      const opened = await context.host.open(file, args.show ?? 'background')
      return { document_id: opened.documentId, name: opened.name, file_id: file.key }
    }
  }),
  define({
    name: 'create_file',
    description:
      'Create a design in a project, or a draft on this device, opened behind the tab in front; show "front" brings it forward only when no document is in front.',
    input: createFileSchema,
    effect: 'write',
    async run(args, context) {
      const space = spaceFor(context, args.project_id)
      const created = await context.host.create({
        name: args.name,
        space,
        kind: args.kind ?? 'design',
        show: args.show ?? 'background'
      })
      return {
        document_id: created.documentId,
        name: created.name,
        file_id: created.key,
        project_id: space,
        // A draft is a file once it is saved; until then it has no stage.
        ...(created.key === null && { note: 'An unsaved draft has no file id until it is saved.' })
      }
    }
  }),
  define({
    name: 'archive_files',
    description:
      'Archive files, which hides them from Home until restored; archived false restores them.',
    input: archiveFilesSchema,
    effect: 'write',
    async run(args, context) {
      const files = args.file_ids.map((id) => findFile(context, id))
      const archived = args.archived ?? true
      await context.store.setArchived(
        files.map((file) => fileRef(context, file)),
        archived
      )
      return { files: files.map((file) => file.key), archived }
    }
  }),
  define({
    name: 'move_files',
    description: 'Move files, with their history, to another project.',
    input: moveFilesSchema,
    effect: 'write',
    async run(args, context) {
      const files = args.file_ids.map((id) => findFile(context, id))
      const space = spaceFor(context, args.project_id)
      await context.store.moveFiles(
        files.map((file) => fileRef(context, file)),
        space
      )
      return { moved: files.map((file) => file.key), project_id: space }
    }
  }),
  define({
    name: 'get_brand',
    description:
      'The brand guide the team’s designs follow: colors, type, voice, and components, as Markdown.',
    input: getBrandSchema,
    effect: 'read',
    async run(_args, context) {
      return { brand: context.host.brand() }
    }
  })
]

/**
 * Forevector reviews: tasks, the Board and file stages left what people and agents see (user,
 * 2026-12-04: Reviews replace them), so these are offered to no one but an agent run's own chat
 * (`ai.ts`), whose task and split runs still use them. Kept, with the data they read, for a later
 * cleanup; MCP lists none of them.
 */
export const TASK_TOOLS: readonly WorkToolDef[] = [
  define({
    name: 'set_file_stage',
    description: 'Move files to a stage: backlog, in-progress, in-review, done, or canceled.',
    input: setFileStageSchema,
    effect: 'write',
    async run(args, context) {
      const files = args.file_ids.map((id) => findFile(context, id))
      await context.store.setStage(
        files.map((file) => fileRef(context, file)),
        args.stage
      )
      return { moved: files.map((file) => file.key), stage: args.stage }
    }
  }),
  define({
    name: 'list_tasks',
    description:
      'List tasks with their handle, status, priority, people, agent run, and file. Filter by project, file, status, or archived.',
    input: listTasksSchema,
    effect: 'read',
    async run(args, context) {
      const matching = [...context.store.snapshot.value.tasks.values()]
        .filter(
          (task) =>
            Boolean(task.archived) === (args.archived ?? false) &&
            (!args.project_id || task.space === args.project_id) &&
            (!args.file_id || task.target?.fileKey === args.file_id) &&
            (!args.status || task.status === args.status)
        )
        .sort((a, b) => b.updatedAt - a.updatedAt)
      return {
        tasks: matching.slice(0, LIST_LIMIT).map(taskSummary),
        more: Math.max(0, matching.length - LIST_LIMIT),
        me: context.store.actor.user
      }
    }
  }),
  define({
    name: 'get_task',
    description:
      'A task’s description, target, people, agent run with its summary and changes, and recent history.',
    input: getTaskSchema,
    effect: 'read',
    async run(args, context) {
      return taskDetail(findTask(context.store.snapshot.value, args.task_id))
    }
  }),
  define({
    name: 'create_task',
    description:
      'Create a task in a project, optionally pointing at a file, page, or layer. Assigning people asks the person first.',
    input: createTaskSchema,
    effect: 'write',
    async run(args, context) {
      const { file, target } = targetOf(context, args)
      const task = await context.store.createTask({
        space: spaceFor(context, args.project_id, file),
        title: args.title,
        description: args.description,
        status: args.status,
        priority: args.priority,
        assignees: people(context, args.assignees),
        target
      })
      return taskSummary(task)
    }
  }),
  define({
    name: 'update_task',
    description:
      'Change a task’s title, description, status, priority, people, or target file. Assigning people asks the person first.',
    input: updateTaskSchema,
    effect: 'write',
    async run(args, context) {
      const task = findTask(context.store.snapshot.value, args.task_id)
      const { target } = targetOf(context, args)
      await context.store.updateTask(task.id, {
        ...(args.title !== undefined && { title: args.title }),
        ...(args.description !== undefined && { description: args.description }),
        ...(args.status !== undefined && { status: args.status }),
        ...(args.priority !== undefined && { priority: args.priority }),
        ...(args.assignees !== undefined && { assignees: people(context, args.assignees) }),
        ...(target && { target })
      })
      return taskSummary(findTask(context.store.snapshot.value, task.id))
    }
  }),
  define({
    name: 'start_agent_task',
    description:
      'Hand a task to your agent, which runs it on this device in the task’s file and leaves it In review. Asks the person first.',
    input: startAgentTaskSchema,
    effect: 'write',
    async run(args, context) {
      const task = findTask(context.store.snapshot.value, args.task_id)
      const run = await context.host.startRun(task.id, args.note)
      return { task_id: task.id, handle: task.handle, run: { id: run.id, state: run.state } }
    }
  }),
  define({
    name: 'claim_task',
    description:
      'Work on a task yourself, as its agent: live in the document the person works in, or on a branch of your own (mode copy). Answers the document_id to work in; your design calls reach that document only. Asks the person first.',
    input: claimTaskSchema,
    effect: 'write',
    async run(args, context) {
      const task = findTask(context.store.snapshot.value, args.task_id)
      if (!context.caller || !context.host.claimTask) {
        return { error: 'claim_task is for agents outside the app. Use start_agent_task instead.' }
      }
      return context.host.claimTask(task.id, context.caller, {
        ...(args.mode && { mode: args.mode }),
        ...(args.note && { note: args.note })
      })
    }
  }),
  // Forevector Wave 1: divide and conquer (`work/agent/split.ts`).
  define({
    name: 'split_task',
    description:
      'Split a task into parts, one per frame, for several agents at once: each part is a sub-task on its frame. This app’s agent starts the first parts (take); teammates’ agents take the rest with claim_task or Start in agent.',
    input: splitTaskSchema,
    effect: 'write',
    async run(args, context) {
      const task = findTask(context.store.snapshot.value, args.task_id)
      const { splitForAgents } = await import('../agent/split')
      const parts = await splitForAgents(context, task.id, args)
      const answer = parts.map(({ task: part, ...how }) => ({ ...taskSummary(part), ...how }))
      return { task_id: task.id, parts: answer }
    }
  }),
  define({
    name: 'finish_task',
    description:
      'Hand back a task you claimed, with a summary of what you did. On your own branch it goes to In review for a person to merge.',
    input: finishTaskSchema,
    effect: 'write',
    async run(args, context) {
      const task = findTask(context.store.snapshot.value, args.task_id)
      if (!context.caller || !context.host.finishTask) {
        return { error: 'finish_task is for agents outside the app that claimed a task.' }
      }
      return context.host.finishTask(task.id, context.caller, args.summary)
    }
  })
]

/** The names of the work tools, as each surface offers them. */
export const WORK_TOOL_NAMES: readonly string[] = WORK_TOOLS.map((tool) => tool.name)

/** A work tool by name, the task tools a run's chat still uses among them. */
export function workTool(name: string): WorkToolDef | undefined {
  return [...WORK_TOOLS, ...TASK_TOOLS].find((tool) => tool.name === name)
}

/** What a step that asks first touches, as the question lists it. */
function approvalDetail(
  name: string,
  args: Record<string, unknown>,
  context: WorkToolContext
): string[] {
  const snapshot = context.store.snapshot.value
  const fileNames = (ids: unknown) =>
    Array.isArray(ids)
      ? ids.map((id) => {
          const key = String(id)
          return knownFiles(context).find((file) => file.key === key)?.name ?? key
        })
      : []
  switch (name) {
    case 'archive_files':
    case 'set_file_stage':
      return lines(fileNames(args.file_ids))
    case 'move_files': {
      const project = context.host.projects().find((entry) => entry.id === args.project_id)
      return lines([...fileNames(args.file_ids), `→ ${project?.name ?? String(args.project_id)}`])
    }
    case 'create_task':
    case 'update_task': {
      const task =
        name === 'update_task' && typeof args.task_id === 'string'
          ? findTask(snapshot, args.task_id)
          : null
      const asked = typeof args.title === 'string' ? args.title : ''
      const title = task ? `${task.handle} ${task.title}` : asked
      return lines([title, ...(people(context, args.assignees as string[] | undefined) ?? [])])
    }
    case 'start_agent_task':
    case 'claim_task': {
      const task = findTask(snapshot, String(args.task_id))
      return [`${task.handle} ${task.title}`]
    }
    default:
      return []
  }
}

/** Who a task named by a call already has, so assigning them again asks nothing. */
function assignedBefore(name: string, args: Record<string, unknown>, context: WorkToolContext) {
  if (name !== 'update_task' || typeof args.task_id !== 'string') return []
  try {
    return findTask(context.store.snapshot.value, args.task_id).assignees
  } catch {
    return []
  }
}

/** The answer a step the person did not allow gives, which the agent reads. */
export const WORK_REFUSED = 'The person did not allow this step. Ask them before trying it again.'

function parseWorkArgs(
  def: WorkToolDef,
  args: unknown
): { input: Record<string, unknown> } | { error: string } {
  const parsed = v.safeParse(def.input, args ?? {})
  if (!parsed.success) {
    return { error: `Invalid arguments for ${def.name}:\n${v.summarize(parsed.issues)}` }
  }
  const input: unknown = parsed.output
  return isRecord(input) ? { input } : { error: `Invalid arguments for ${def.name}` }
}

/**
 * What the person is asked before a call of `name` with `args` runs, or null when it runs without
 * asking. Throws when the arguments name a task this device does not know.
 */
export function describeWorkApproval(
  name: string,
  input: Record<string, unknown>,
  context: Pick<WorkToolContext, 'store' | 'host'>
): WorkApproval | null {
  const full = { ...context, approve: async () => false }
  const risk = classifyWorkRisk(name, input, assignedBefore(name, input, full))
  return risk ? { tool: name, risk, detail: approvalDetail(name, input, full) } : null
}

/**
 * Checks a call's arguments and says what it would ask the person, without running it: how the
 * automation bridge asks an MCP client's person before it runs a risky step.
 */
export function checkWorkTool(
  name: string,
  args: unknown,
  context: Pick<WorkToolContext, 'store' | 'host'>
): { approval: WorkApproval | null } | { error: string } {
  const def = workTool(name)
  if (!def) return { error: `Unknown work tool: ${name}` }
  const parsed = parseWorkArgs(def, args)
  if ('error' in parsed) return parsed
  try {
    return { approval: describeWorkApproval(name, parsed.input, context) }
  } catch (error) {
    return { error: errorMessage(error) }
  }
}

/**
 * Runs a work tool: checks its arguments, asks the person first when the step is risky, and runs
 * it. A failure answers `{ error }`, as Core's tools do, so every surface reports it the same way.
 */
export async function runWorkTool(
  name: string,
  args: unknown,
  context: WorkToolContext
): Promise<unknown> {
  const def = workTool(name)
  if (!def) return { error: `Unknown work tool: ${name}` }
  const parsed = parseWorkArgs(def, args)
  if ('error' in parsed) return parsed
  try {
    const approval = describeWorkApproval(name, parsed.input, context)
    if (approval && !(await context.approve(approval))) return { error: WORK_REFUSED }
    return await def.run(parsed.input, context)
  } catch (error) {
    return { error: errorMessage(error) }
  }
}
