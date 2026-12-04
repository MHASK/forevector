/**
 * Forevector: reading and writing a space's Yjs document (layout in `./schema.ts`). Every value
 * read is checked against the work schemas, since a peer on another build may have written it;
 * what does not pass reads as absent. Writers keep the history caps: the newest 20 stage moves
 * of each file and the newest 200 events of each task.
 */
import { uniq } from 'es-toolkit'
import * as v from 'valibot'
import * as Y from 'yjs'

import { STAGE_MOVES_KEPT, TASK_EVENTS_KEPT } from '../model'
import {
  agentRunSchema,
  spaceMetaSchema,
  stageMarkSchema,
  stampSchema,
  taskAgentSchema,
  taskEventSchema,
  taskPrioritySchema,
  taskStatusSchema,
  taskTargetSchema
} from '../schema'
import type {
  FileKey,
  FileRecord,
  Stage,
  StageMark,
  StageMove,
  Stamp,
  TaskEvent,
  TaskId,
  TaskRecord
} from '../types'
import { CLAIM_KEY_SEPARATOR, fileMoveSchema, WORK_SPACE_ROOTS } from './schema'

export type SpaceMeta = v.InferOutput<typeof spaceMetaSchema>

/** A space's document by its roots. */
export interface SpaceRoots {
  readonly doc: Y.Doc
  readonly meta: Y.Map<unknown>
  readonly stages: Y.Map<unknown>
  readonly archived: Y.Map<unknown>
  readonly moved: Y.Map<unknown>
  readonly previews: Y.Map<unknown>
  readonly moves: Y.Array<unknown>
  readonly tasks: Y.Map<unknown>
  readonly claims: Y.Map<unknown>
}

export function spaceRoots(doc: Y.Doc): SpaceRoots {
  return {
    doc,
    meta: doc.getMap(WORK_SPACE_ROOTS.meta),
    stages: doc.getMap(WORK_SPACE_ROOTS.stages),
    archived: doc.getMap(WORK_SPACE_ROOTS.archived),
    moved: doc.getMap(WORK_SPACE_ROOTS.moved),
    previews: doc.getMap(WORK_SPACE_ROOTS.previews),
    moves: doc.getArray(WORK_SPACE_ROOTS.moves),
    tasks: doc.getMap(WORK_SPACE_ROOTS.tasks),
    claims: doc.getMap(WORK_SPACE_ROOTS.claims)
  }
}

function parsed<const Schema extends v.GenericSchema>(
  schema: Schema,
  value: unknown
): v.InferOutput<Schema> | null {
  const result = v.safeParse(schema, value)
  return result.success ? result.output : null
}

const text = (value: unknown) => (typeof value === 'string' ? value : null)

/** Keeps the newest `count` of `items`. */
function newest<T>(items: readonly T[], count: number): T[] {
  return items.slice(Math.max(0, items.length - count))
}

export function readMeta(roots: SpaceRoots): SpaceMeta | null {
  return parsed(spaceMetaSchema, roots.meta.toJSON())
}

/** Writes the space's meta, unless a copy already holds one. */
export function ensureMeta(roots: SpaceRoots, meta: SpaceMeta): void {
  if (readMeta(roots)) return
  roots.doc.transact(() => {
    for (const [field, value] of Object.entries(meta)) roots.meta.set(field, value)
  })
}

/** Every file the space knows, the ones moved elsewhere included. */
export function readFiles(roots: SpaceRoots): Map<FileKey, FileRecord> {
  const moves = new Map<FileKey, StageMove[]>()
  for (const entry of roots.moves) {
    const move = parsed(fileMoveSchema, entry)
    if (!move) continue
    const { file, ...rest } = move
    const list = moves.get(file) ?? []
    list.push(rest)
    moves.set(file, list)
  }
  const keys = new Set([
    ...roots.stages.keys(),
    ...roots.archived.keys(),
    ...roots.moved.keys(),
    ...roots.previews.keys()
  ])
  const files = new Map<FileKey, FileRecord>()
  for (const key of keys) {
    files.set(key, {
      stage: parsed(stageMarkSchema, roots.stages.get(key)),
      archived: parsed(stampSchema, roots.archived.get(key)),
      previewHash: text(roots.previews.get(key)),
      moves: newest(moves.get(key) ?? [], STAGE_MOVES_KEPT),
      movedTo: text(roots.moved.get(key))
    })
  }
  return files
}

function taskMap(roots: SpaceRoots, id: TaskId): Y.Map<unknown> | null {
  const map = roots.tasks.get(id)
  return map instanceof Y.Map ? map : null
}

/** A task's fields from its map, or null for one a copy has only part of. */
export function readTask(map: Y.Map<unknown>): TaskRecord | null {
  const seq = map.get('seq')
  const title = map.get('title')
  const createdBy = map.get('createdBy')
  const createdAt = map.get('createdAt')
  if (typeof seq !== 'number' || typeof title !== 'string') return null
  if (typeof createdBy !== 'string' || typeof createdAt !== 'number') return null
  const description = map.get('description')
  const assignees = map.get('assignees')
  const activity = map.get('activity')
  const updatedAt = map.get('updatedAt')
  const branch = map.get('branch')
  const parent = map.get('parent')
  return {
    seq,
    title,
    description: description instanceof Y.Text ? description.toJSON() : '',
    status: parsed(taskStatusSchema, map.get('status')) ?? 'backlog',
    priority: parsed(taskPrioritySchema, map.get('priority')) ?? 0,
    assignees:
      assignees instanceof Y.Array
        ? uniq(assignees.toArray().filter((user) => typeof user === 'string'))
        : [],
    agent: parsed(taskAgentSchema, map.get('agent')),
    target: parsed(taskTargetSchema, map.get('target')),
    createdBy,
    createdAt,
    updatedAt: typeof updatedAt === 'number' ? updatedAt : createdAt,
    archived: parsed(stampSchema, map.get('archived')),
    run: parsed(agentRunSchema, map.get('run')),
    activity:
      activity instanceof Y.Array
        ? newest(
            activity.toArray().flatMap((event) => parsed(taskEventSchema, event) ?? []),
            TASK_EVENTS_KEPT
          )
        : [],
    // Forevector versions: the branch the task owns.
    branch: typeof branch === 'string' ? branch : null,
    // Forevector versions: the exploration task this one is a direction of.
    parent: typeof parent === 'string' ? parent : null
  }
}

/** Every task the space holds whole. */
export function readTasks(roots: SpaceRoots): Map<TaskId, TaskRecord> {
  const tasks = new Map<TaskId, TaskRecord>()
  for (const [id, map] of roots.tasks) {
    const record = map instanceof Y.Map ? readTask(map) : null
    if (record) tasks.set(id, record)
  }
  return tasks
}

/** Drops the oldest stage moves of `file` past the cap. */
function trimMoves(roots: SpaceRoots, file: FileKey): void {
  const indexes: number[] = []
  roots.moves.forEach((entry, index) => {
    if (parsed(fileMoveSchema, entry)?.file === file) indexes.push(index)
  })
  const extra = indexes.slice(0, Math.max(0, indexes.length - STAGE_MOVES_KEPT))
  for (const index of extra.toReversed()) roots.moves.delete(index, 1)
}

/** Moves a file to `mark`'s stage from `from`, recording the move. */
export function writeStage(roots: SpaceRoots, file: FileKey, mark: StageMark, from: Stage): void {
  roots.stages.set(file, mark)
  roots.moves.push([{ file, from, to: mark.id, by: mark.by, at: mark.at }])
  trimMoves(roots, file)
}

export function writeArchived(roots: SpaceRoots, file: FileKey, stamp: Stamp | null): void {
  roots.archived.set(file, stamp)
}

export function writeMovedTo(roots: SpaceRoots, file: FileKey, to: string | null): void {
  if (to !== null || roots.moved.has(file)) roots.moved.set(file, to)
}

export function writePreviewHash(roots: SpaceRoots, file: FileKey, hash: string | null): void {
  roots.previews.set(file, hash)
}

/** Forevector: takes a file's entry out of the space, its stage moves too, as a re-key does. */
export function clearFile(roots: SpaceRoots, file: FileKey): void {
  roots.stages.delete(file)
  roots.archived.delete(file)
  roots.previews.delete(file)
  roots.moved.delete(file)
  const indexes: number[] = []
  roots.moves.forEach((entry, index) => {
    if (parsed(fileMoveSchema, entry)?.file === file) indexes.push(index)
  })
  for (const index of indexes.toReversed()) roots.moves.delete(index, 1)
}

/** A file's whole record, copied in from the space it moved from. */
export function writeFile(roots: SpaceRoots, file: FileKey, record: FileRecord): void {
  if (record.stage) roots.stages.set(file, record.stage)
  if (record.archived) roots.archived.set(file, record.archived)
  if (record.previewHash) roots.previews.set(file, record.previewHash)
  writeMovedTo(roots, file, null)
  if (record.moves.length) {
    roots.moves.push(record.moves.map((move) => ({ file, ...move })))
    trimMoves(roots, file)
  }
}

/** Adds `events` to a task's history, dropping its oldest past the cap. */
function addEvents(map: Y.Map<unknown>, events: readonly TaskEvent[]): void {
  if (!events.length) return
  let activity = map.get('activity')
  if (!(activity instanceof Y.Array)) {
    activity = new Y.Array<unknown>()
    map.set('activity', activity)
  }
  if (!(activity instanceof Y.Array)) return
  activity.push([...events])
  const extra = activity.length - TASK_EVENTS_KEPT
  if (extra > 0) activity.delete(0, extra)
}

export function createTaskMap(roots: SpaceRoots, id: TaskId, record: TaskRecord): void {
  const map = new Y.Map<unknown>()
  roots.tasks.set(id, map)
  const { description, assignees, activity, ...fields } = record
  for (const [field, value] of Object.entries(fields)) map.set(field, value)
  map.set('description', new Y.Text(description))
  const people = new Y.Array<string>()
  people.push([...assignees])
  map.set('assignees', people)
  map.set('activity', new Y.Array<unknown>())
  addEvents(map, activity)
}

/** Replaces only what changed in the middle of a text, so concurrent edits elsewhere merge. */
function replaceText(target: Y.Text, next: string): void {
  const current = target.toJSON()
  if (current === next) return
  let start = 0
  while (start < current.length && start < next.length && current[start] === next[start]) start++
  let end = 0
  while (
    end < current.length - start &&
    end < next.length - start &&
    current[current.length - 1 - end] === next[next.length - 1 - end]
  ) {
    end++
  }
  target.delete(start, current.length - start - end)
  target.insert(start, next.slice(start, next.length - end))
}

/** Takes people off and puts people on, so a concurrent assignment elsewhere stays. */
function replaceAssignees(map: Y.Map<unknown>, next: readonly string[]): void {
  let list = map.get('assignees')
  if (!(list instanceof Y.Array)) {
    list = new Y.Array<string>()
    map.set('assignees', list)
  }
  if (!(list instanceof Y.Array)) return
  const current = list.toArray()
  for (let index = current.length - 1; index >= 0; index--) {
    if (!next.includes(current[index])) list.delete(index, 1)
  }
  const added = next.filter((user) => !current.includes(user))
  if (added.length) list.push(added)
}

/** The fields a task write may set, besides its history. */
export type TaskFields = Partial<Omit<TaskRecord, 'seq' | 'createdBy' | 'createdAt' | 'activity'>>

/** Writes `fields` into a task, adds `events` to its history, and moves its update time. */
export function patchTask(
  roots: SpaceRoots,
  id: TaskId,
  fields: TaskFields,
  events: readonly TaskEvent[],
  at: number
): void {
  const map = taskMap(roots, id)
  if (!map) throw new Error(`No task ${id}`)
  const { description, assignees, ...rest } = fields
  for (const [field, value] of Object.entries<unknown>(rest)) {
    if (value !== undefined) map.set(field, value)
  }
  if (description !== undefined) {
    const current = map.get('description')
    if (current instanceof Y.Text) replaceText(current, description)
    else map.set('description', new Y.Text(description))
  }
  if (assignees) replaceAssignees(map, assignees)
  map.set('updatedAt', at)
  addEvents(map, events)
}

/** The keys a transaction touched: files, tasks, and whether the space's meta changed. */
export function changedIn(roots: SpaceRoots, transaction: Y.Transaction) {
  const files = new Set<FileKey>()
  const tasks = new Set<TaskId>()
  let meta = false
  const fileRoots = new Set<unknown>([roots.stages, roots.archived, roots.moved, roots.previews])
  for (const [type, keys] of transaction.changed) {
    const root: unknown = type
    if (root === roots.meta) meta = true
    else if (fileRoots.has(root)) {
      for (const key of keys) if (key !== null) files.add(key)
    } else if (root === roots.tasks) {
      for (const key of keys) if (key !== null) tasks.add(key)
    } else if (root === roots.claims) {
      for (const key of keys) if (key !== null) tasks.add(key.split(CLAIM_KEY_SEPARATOR)[0] ?? key)
    } else {
      const task = taskOf(roots, type)
      if (task) tasks.add(task)
    }
  }
  return { files, tasks, meta }
}

/** A type a transaction changed. */
type ChangedType = Y.Transaction['changed'] extends Map<infer Type, unknown> ? Type : never

/** The task a nested type belongs to, by id. */
function taskOf(roots: SpaceRoots, type: ChangedType): TaskId | null {
  const tasksRoot: unknown = roots.tasks
  let item = type._item
  while (item) {
    const parent: unknown = item.parent
    if (parent === tasksRoot) return item.parentSub
    if (!(parent instanceof Y.AbstractType)) return null
    item = parent._item
  }
  return null
}

export { taskMap }
