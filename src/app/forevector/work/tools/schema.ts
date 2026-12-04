/**
 * Forevector: what each work tool takes, as the chat, the automation bridge and MCP check it
 * (`catalog.ts`). Descriptions stay short: every client loads them with each request
 * (`packages/docs/development/ai-chat.md`).
 */
import * as v from 'valibot'

import { DOCUMENT_KINDS } from '@open-pencil/scene-graph'

import { stageSchema, taskPrioritySchema, taskStatusSchema } from '../schema'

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

export const listFilesSchema = v.strictObject({
  query: v.optional(v.pipe(v.string(), v.description('Text the file name contains'))),
  project_id: v.optional(projectIdSchema),
  stage: v.optional(stageSchema),
  archived: v.optional(v.pipe(v.boolean(), v.description('List archived files instead')))
})

export const getFileSchema = v.strictObject({
  file_id: fileIdSchema,
  preview: v.optional(v.pipe(v.boolean(), v.description('Include the file’s preview image')))
})

export const openFileSchema = v.strictObject({
  file_id: fileIdSchema,
  show: v.optional(showSchema)
})

export const createFileSchema = v.strictObject({
  name: v.pipe(v.string(), v.minLength(1), v.maxLength(200)),
  project_id: v.optional(projectIdSchema),
  kind: v.optional(v.picklist(DOCUMENT_KINDS)),
  show: v.optional(showSchema)
})

export const setFileStageSchema = v.strictObject({ file_ids: fileIdsSchema, stage: stageSchema })

export const archiveFilesSchema = v.strictObject({
  file_ids: fileIdsSchema,
  archived: v.optional(v.pipe(v.boolean(), v.description('False restores them')))
})

export const moveFilesSchema = v.strictObject({
  file_ids: fileIdsSchema,
  project_id: projectIdSchema
})

export const listTasksSchema = v.strictObject({
  project_id: v.optional(projectIdSchema),
  file_id: v.optional(fileIdSchema),
  status: v.optional(taskStatusSchema),
  archived: v.optional(v.pipe(v.boolean(), v.description('List archived tasks instead')))
})

export const getTaskSchema = v.strictObject({ task_id: taskIdSchema })

const targetEntries = {
  file_id: v.optional(fileIdSchema),
  page_id: v.optional(v.string()),
  node_id: v.optional(v.string()),
  target_label: v.optional(v.pipe(v.string(), v.description('What the page or layer is called')))
}

export const createTaskSchema = v.strictObject({
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(500)),
  description: v.optional(v.pipe(v.string(), v.description('Markdown'))),
  project_id: v.optional(projectIdSchema),
  status: v.optional(taskStatusSchema),
  priority: v.optional(taskPrioritySchema),
  assignees: v.optional(assigneesSchema),
  ...targetEntries
})

export const updateTaskSchema = v.strictObject({
  task_id: taskIdSchema,
  title: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(500))),
  description: v.optional(v.string()),
  status: v.optional(taskStatusSchema),
  priority: v.optional(taskPrioritySchema),
  assignees: v.optional(assigneesSchema),
  ...targetEntries
})

export const startAgentTaskSchema = v.strictObject({
  task_id: taskIdSchema,
  note: v.optional(v.pipe(v.string(), v.description('What the agent should start from')))
})

// Forevector versions: an agent outside the app works on a task in a mode, then hands it back.
const agentModeInputSchema = v.pipe(
  v.picklist(['live', 'suggest', 'copy']),
  v.description(
    'How you edit: live, in the document the person works in (the default); copy, on a branch of your own that a person reviews; suggest is for agents in the app'
  )
)

export const claimTaskSchema = v.strictObject({
  task_id: taskIdSchema,
  mode: v.optional(agentModeInputSchema),
  note: v.optional(v.pipe(v.string(), v.description('What you start from')))
})

// Forevector Wave 1: a task split into parts, one per frame, for several agents at once.
const splitPartSchema = v.strictObject({
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(500), v.description('What to do there')),
  frame_id: v.pipe(v.string(), v.minLength(1), v.description('The frame the part works in')),
  frame_name: v.optional(v.string()),
  page_id: v.optional(v.pipe(v.string(), v.description('The frame’s page; the task’s by default'))),
  description: v.optional(v.pipe(v.string(), v.description('Markdown')))
})

export const splitTaskSchema = v.strictObject({
  task_id: taskIdSchema,
  parts: v.pipe(v.array(splitPartSchema), v.minLength(1), v.maxLength(8)),
  take: v.optional(
    v.pipe(
      v.number(),
      v.integer(),
      v.minValue(0),
      v.description('How many parts, first ones first, this app’s agent starts now; 1 by default')
    )
  )
})

export const finishTaskSchema = v.strictObject({
  task_id: taskIdSchema,
  summary: v.pipe(v.string(), v.minLength(1), v.description('What you did, for the person'))
})

export const getBrandSchema = v.strictObject({})
