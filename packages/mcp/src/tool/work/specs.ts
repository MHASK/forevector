/**
 * Forevector: Home's work tools (files and the brand guide) as MCP lists them. The app defines
 * and runs them (`src/app/forevector/work/tools/catalog.ts`); this package cannot import app
 * code, so the names, descriptions and inputs are copied here, and a test in the app keeps them
 * equal. Nothing here reaches Node: the app reads the list through
 * `@open-pencil/mcp/tools` in the browser. The server runs them in `./call`.
 */
import * as v from 'valibot'

import { DOCUMENT_KINDS } from '@open-pencil/scene-graph'

import type { ToolDescriptor } from '#mcp/tool/metadata'

const stageSchema = v.picklist(['backlog', 'in-progress', 'in-review', 'done', 'canceled'])
// Forevector versions: a task whose branch closed is Canceled, as the app's statuses have it.
const taskStatusSchema = v.picklist(['backlog', 'in_progress', 'in_review', 'done', 'canceled'])
const taskPrioritySchema = v.picklist([0, 1, 2, 3, 4])

const fileIdSchema = v.pipe(v.string(), v.minLength(1), v.description('File id from list_files'))
const fileIdsSchema = v.pipe(
  v.array(fileIdSchema),
  v.minLength(1),
  v.description('File ids from list_files')
)
const projectIdSchema = v.pipe(
  v.string(),
  v.minLength(1),
  v.description('Project id from list_files; "device" for this device’s drafts')
)
const taskIdSchema = v.pipe(
  v.string(),
  v.minLength(1),
  v.description('Task id or handle, such as ME-3')
)
const showSchema = v.pipe(
  v.picklist(['front', 'background']),
  v.description('Bring the file’s tab to the front, or open it behind; background by default')
)
const assigneesSchema = v.pipe(
  v.array(v.string()),
  v.description('People by user id; "me" is the person you work for')
)
const targetEntries = {
  file_id: v.optional(fileIdSchema),
  page_id: v.optional(v.string()),
  node_id: v.optional(v.string()),
  target_label: v.optional(v.pipe(v.string(), v.description('What the page or layer is called')))
}

/** A work tool as MCP lists it: its descriptor fields and its input. */
interface WorkToolSpec {
  name: string
  description: string
  effect: 'read' | 'write'
  input:
    | v.ObjectSchema<v.ObjectEntries, undefined>
    | v.StrictObjectSchema<v.ObjectEntries, undefined>
}

export const WORK_TOOL_SPECS: readonly WorkToolSpec[] = [
  {
    name: 'list_files',
    description:
      'List files with their id, project, and open tab. Filter by name, project, or archived.',
    effect: 'read',
    input: v.strictObject({
      query: v.optional(v.pipe(v.string(), v.description('Text the file name contains'))),
      project_id: v.optional(projectIdSchema),
      stage: v.optional(stageSchema),
      archived: v.optional(v.pipe(v.boolean(), v.description('List archived files instead')))
    })
  },
  {
    name: 'get_file',
    description: 'A file’s project and open tab, and its preview image when asked.',
    effect: 'read',
    input: v.strictObject({
      file_id: fileIdSchema,
      preview: v.optional(v.pipe(v.boolean(), v.description('Include the file’s preview image')))
    })
  },
  {
    name: 'open_file',
    description:
      'Open a file in a tab behind the tab in front; show "front" brings it forward only when no document is in front. Its document_id goes to design tools.',
    effect: 'read',
    input: v.strictObject({ file_id: fileIdSchema, show: v.optional(showSchema) })
  },
  {
    name: 'create_file',
    description:
      'Create a design in a project, or a draft on this device, opened behind the tab in front; show "front" brings it forward only when no document is in front.',
    effect: 'write',
    input: v.strictObject({
      name: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
      project_id: v.optional(projectIdSchema),
      kind: v.optional(v.picklist(DOCUMENT_KINDS)),
      show: v.optional(showSchema)
    })
  },
  {
    name: 'archive_files',
    description:
      'Archive files, which hides them from Home until restored; archived false restores them.',
    effect: 'write',
    input: v.strictObject({
      file_ids: fileIdsSchema,
      archived: v.optional(v.pipe(v.boolean(), v.description('False restores them')))
    })
  },
  {
    name: 'move_files',
    description: 'Move files, with their history, to another project.',
    effect: 'write',
    input: v.strictObject({ file_ids: fileIdsSchema, project_id: projectIdSchema })
  },
  {
    name: 'get_brand',
    description:
      'The brand guide the team’s designs follow: colors, type, voice, and components, as Markdown.',
    effect: 'read',
    input: v.strictObject({})
  }
]

/**
 * Forevector reviews: the task tools, which MCP no longer lists now that Reviews replace tasks,
 * the Board and file stages (the app keeps them for an agent run's own chat, `TASK_TOOLS` in
 * `catalog.ts`). Kept for a later cleanup; nothing registers them.
 */
export const TASK_TOOL_SPECS: readonly WorkToolSpec[] = [
  {
    name: 'set_file_stage',
    description: 'Move files to a stage: backlog, in-progress, in-review, done, or canceled.',
    effect: 'write',
    input: v.strictObject({ file_ids: fileIdsSchema, stage: stageSchema })
  },
  {
    name: 'list_tasks',
    description:
      'List tasks with their handle, status, priority, people, agent run, and file. Filter by project, file, status, or archived.',
    effect: 'read',
    input: v.strictObject({
      project_id: v.optional(projectIdSchema),
      file_id: v.optional(fileIdSchema),
      status: v.optional(taskStatusSchema),
      archived: v.optional(v.pipe(v.boolean(), v.description('List archived tasks instead')))
    })
  },
  {
    name: 'get_task',
    description:
      'A task’s description, target, people, agent run with its summary and changes, and recent history.',
    effect: 'read',
    input: v.strictObject({ task_id: taskIdSchema })
  },
  {
    name: 'create_task',
    description:
      'Create a task in a project, optionally pointing at a file, page, or layer. Assigning people asks the person first.',
    effect: 'write',
    input: v.strictObject({
      title: v.pipe(v.string(), v.minLength(1), v.maxLength(500)),
      description: v.optional(v.pipe(v.string(), v.description('Markdown'))),
      project_id: v.optional(projectIdSchema),
      status: v.optional(taskStatusSchema),
      priority: v.optional(taskPrioritySchema),
      assignees: v.optional(assigneesSchema),
      ...targetEntries
    })
  },
  {
    name: 'update_task',
    description:
      'Change a task’s title, description, status, priority, people, or target file. Assigning people asks the person first.',
    effect: 'write',
    input: v.strictObject({
      task_id: taskIdSchema,
      title: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(500))),
      description: v.optional(v.string()),
      status: v.optional(taskStatusSchema),
      priority: v.optional(taskPrioritySchema),
      assignees: v.optional(assigneesSchema),
      ...targetEntries
    })
  },
  {
    name: 'start_agent_task',
    description:
      'Hand a task to your agent, which runs it on this device in the task’s file and leaves it In review. Asks the person first.',
    effect: 'write',
    input: v.strictObject({
      task_id: taskIdSchema,
      note: v.optional(v.pipe(v.string(), v.description('What the agent should start from')))
    })
  },
  // Forevector versions: an agent outside the app works on a task in a mode, then hands it back.
  {
    name: 'claim_task',
    description:
      'Work on a task yourself, as its agent: live in the document the person works in, or on a branch of your own (mode copy). Answers the document_id to work in; your design calls reach that document only. Asks the person first.',
    effect: 'write',
    input: v.strictObject({
      task_id: taskIdSchema,
      mode: v.optional(
        v.pipe(
          v.picklist(['live', 'suggest', 'copy']),
          v.description(
            'How you edit: live, in the document the person works in (the default); copy, on a branch of your own that a person reviews; suggest is for agents in the app'
          )
        )
      ),
      note: v.optional(v.pipe(v.string(), v.description('What you start from')))
    })
  },
  // Forevector Wave 1: divide and conquer, one part per frame for several agents at once.
  {
    name: 'split_task',
    description:
      'Split a task into parts, one per frame, for several agents at once: each part is a sub-task on its frame. This app’s agent starts the first parts (take); teammates’ agents take the rest with claim_task or Start in agent.',
    effect: 'write',
    input: v.strictObject({
      task_id: taskIdSchema,
      parts: v.pipe(
        v.array(
          v.strictObject({
            title: v.pipe(
              v.string(),
              v.minLength(1),
              v.maxLength(500),
              v.description('What to do there')
            ),
            frame_id: v.pipe(
              v.string(),
              v.minLength(1),
              v.description('The frame the part works in')
            ),
            frame_name: v.optional(v.string()),
            page_id: v.optional(
              v.pipe(v.string(), v.description('The frame’s page; the task’s by default'))
            ),
            description: v.optional(v.pipe(v.string(), v.description('Markdown')))
          })
        ),
        v.minLength(1),
        v.maxLength(8)
      ),
      take: v.optional(
        v.pipe(
          v.number(),
          v.integer(),
          v.minValue(0),
          v.description(
            'How many parts, first ones first, this app’s agent starts now; 1 by default'
          )
        )
      )
    })
  },
  {
    name: 'finish_task',
    description:
      'Hand back a task you claimed, with a summary of what you did. On your own branch it goes to In review for a person to merge.',
    effect: 'write',
    input: v.strictObject({
      task_id: taskIdSchema,
      summary: v.pipe(v.string(), v.minLength(1), v.description('What you did, for the person'))
    })
  }
]

/** The work tools' descriptors, after the app's own document tools. */
export function workToolDescriptors(): ToolDescriptor[] {
  return WORK_TOOL_SPECS.map((spec) => ({
    name: spec.name,
    description: spec.description,
    effect: spec.effect,
    availability: 'default',
    capabilities: [spec.effect === 'write' ? 'document:write' : 'document:read'],
    enabled: true
  }))
}
