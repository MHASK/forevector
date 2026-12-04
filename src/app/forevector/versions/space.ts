/**
 * Forevector: branch records in a work space's Yjs document, beside its tasks. Like the rest of the
 * space they reach the project's members peer to peer and the server's text copy; they hold text
 * only, never a snapshot's bytes (`snapshots.ts`).
 *
 * ```
 * branches   Y.Map<branchId, Y.Map>
 *   taskId, fileKey, docKey, name, createdBy, createdAt, updatedAt, author, base, state,
 *   edited, churn, merged, closed                       plain values
 *   rounds    Y.Array<Round>                            appended by the author
 *   reviews   Y.Array<Review>                           appended by every reviewer
 *   threads   Y.Map<threadId, Y.Map>
 *     anchor, round, resolved, outdated                 plain values
 *     comments  Y.Array<ThreadComment>                  appended by anyone
 *     applied   Y.Map<commentId, { by, at }>            a suggestion applied
 * ```
 *
 * Every value read is checked against the schemas (`schema.ts`), since a peer on another build may
 * have written it; what does not pass reads as absent.
 */
import * as v from 'valibot'
import * as Y from 'yjs'

import { WORK_SPACE_ROOTS } from '@open-pencil/cloud/contract'

import { stampSchema } from '@/app/forevector/work/schema'
import type { Stamp } from '@/app/forevector/work/types'

import {
  branchAuthorSchema,
  docPlaceSchema,
  branchStateSchema,
  churnSchema,
  mergedSchema,
  reviewSchema,
  roundSchema,
  snapshotRefSchema,
  threadAnchorSchema,
  threadCommentSchema
} from './schema'
import type {
  BranchId,
  BranchRecord,
  CommentId,
  Review,
  Round,
  Thread,
  ThreadComment,
  ThreadId
} from './types'

function parsed<const Schema extends v.GenericSchema>(
  schema: Schema,
  value: unknown
): v.InferOutput<Schema> | null {
  const result = v.safeParse(schema, value)
  return result.success ? result.output : null
}

/** The space's branches root. */
export function branchesRoot(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(WORK_SPACE_ROOTS.branches)
}

function branchMap(doc: Y.Doc, id: BranchId): Y.Map<unknown> {
  const map = branchesRoot(doc).get(id)
  if (!(map instanceof Y.Map)) throw new Error(`No branch ${id}`)
  return map
}

/** The array under `key` of `map`, made when missing. */
function arrayIn(map: Y.Map<unknown>, key: string): Y.Array<unknown> {
  const current = map.get(key)
  if (current instanceof Y.Array) return current
  const made = new Y.Array<unknown>()
  map.set(key, made)
  return made
}

/** The map under `key` of `map`, made when missing. */
function mapIn(map: Y.Map<unknown>, key: string): Y.Map<unknown> {
  const current = map.get(key)
  if (current instanceof Y.Map) return current
  const made = new Y.Map<unknown>()
  map.set(key, made)
  return made
}

function list<const Schema extends v.GenericSchema>(
  schema: Schema,
  value: unknown
): v.InferOutput<Schema>[] {
  if (!(value instanceof Y.Array)) return []
  return value.toArray().flatMap((item) => parsed(schema, item) ?? [])
}

function readThread(id: ThreadId, map: Y.Map<unknown>): Thread | null {
  const anchor = parsed(threadAnchorSchema, map.get('anchor'))
  const round = map.get('round')
  if (!anchor || typeof round !== 'number') return null
  const applied = map.get('applied')
  const appliedOf = (comment: ThreadComment): Stamp | null =>
    (applied instanceof Y.Map ? parsed(stampSchema, applied.get(comment.id)) : null) ??
    comment.applied
  const comments = list(threadCommentSchema, map.get('comments')).map((comment) => ({
    ...comment,
    applied: appliedOf(comment)
  }))
  const outdated = map.get('outdated')
  return {
    id,
    anchor,
    round,
    comments,
    resolved: parsed(stampSchema, map.get('resolved')),
    outdated: outdated === true
  }
}

/** A branch's fields from its map, or null for one a copy has only part of. */
export function readBranch(map: Y.Map<unknown>): BranchRecord | null {
  const text = (key: string) => {
    const value = map.get(key)
    return typeof value === 'string' ? value : null
  }
  const number = (key: string) => {
    const value = map.get(key)
    return typeof value === 'number' ? value : null
  }
  const taskId = text('taskId')
  const fileKey = text('fileKey')
  const name = text('name')
  const createdBy = text('createdBy')
  const createdAt = number('createdAt')
  const state = parsed(branchStateSchema, map.get('state'))
  if (!taskId || !fileKey || name === null || !createdBy || createdAt === null || !state) {
    return null
  }
  const threads = map.get('threads')
  return {
    taskId,
    fileKey,
    docKey: text('docKey'),
    docPlace: parsed(docPlaceSchema, map.get('docPlace')),
    room: text('room'),
    mainRoom: text('mainRoom'),
    name,
    createdBy,
    createdAt,
    updatedAt: number('updatedAt') ?? createdAt,
    author: parsed(branchAuthorSchema, map.get('author')) ?? { kind: 'person' },
    base: parsed(snapshotRefSchema, map.get('base')),
    state,
    edited: parsed(stampSchema, map.get('edited')),
    churn: parsed(churnSchema, map.get('churn')),
    rounds: list(roundSchema, map.get('rounds')).toSorted((a, b) => a.n - b.n),
    reviews: list(reviewSchema, map.get('reviews')).toSorted((a, b) => a.at - b.at),
    threads:
      threads instanceof Y.Map
        ? [...threads.entries()]
            .flatMap(([id, thread]) =>
              thread instanceof Y.Map ? (readThread(id, thread) ?? []) : []
            )
            .toSorted((a, b) => (a.comments[0]?.at ?? 0) - (b.comments[0]?.at ?? 0))
        : [],
    merged: parsed(mergedSchema, map.get('merged')),
    closed: parsed(stampSchema, map.get('closed'))
  }
}

/** Every branch the space holds whole. */
export function readBranches(doc: Y.Doc): Map<BranchId, BranchRecord> {
  const branches = new Map<BranchId, BranchRecord>()
  for (const [id, map] of branchesRoot(doc)) {
    const record = map instanceof Y.Map ? readBranch(map) : null
    if (record) branches.set(id, record)
  }
  return branches
}

/** Makes a branch's map; only the device that makes the branch does. */
export function createBranchMap(doc: Y.Doc, id: BranchId, record: BranchRecord): void {
  const map = new Y.Map<unknown>()
  branchesRoot(doc).set(id, map)
  const { rounds, reviews, threads, ...fields } = record
  for (const [field, value] of Object.entries(fields)) map.set(field, value)
  const roundList = new Y.Array<unknown>()
  roundList.push([...rounds])
  map.set('rounds', roundList)
  const reviewList = new Y.Array<unknown>()
  reviewList.push([...reviews])
  map.set('reviews', reviewList)
  map.set('threads', new Y.Map<unknown>())
  for (const thread of threads) writeThread(doc, id, thread)
}

/** The plain fields a branch write may set. */
export type BranchFields = Partial<
  Omit<BranchRecord, 'taskId' | 'createdBy' | 'createdAt' | 'rounds' | 'reviews' | 'threads'>
>

/** Writes `fields` into a branch and moves its update time. */
export function patchBranch(doc: Y.Doc, id: BranchId, fields: BranchFields, at: number): void {
  const map = branchMap(doc, id)
  for (const [field, value] of Object.entries<unknown>(fields)) {
    if (value !== undefined) map.set(field, value)
  }
  map.set('updatedAt', at)
}

export function pushRound(doc: Y.Doc, id: BranchId, round: Round): void {
  arrayIn(branchMap(doc, id), 'rounds').push([round])
}

export function pushReview(doc: Y.Doc, id: BranchId, review: Review): void {
  arrayIn(branchMap(doc, id), 'reviews').push([review])
}

function threadsOf(doc: Y.Doc, id: BranchId): Y.Map<unknown> {
  return mapIn(branchMap(doc, id), 'threads')
}

/** A thread's map, which must be there. */
export function threadMap(doc: Y.Doc, id: BranchId, thread: ThreadId): Y.Map<unknown> {
  const map = threadsOf(doc, id).get(thread)
  if (!(map instanceof Y.Map)) throw new Error(`No thread ${thread} on branch ${id}`)
  return map
}

/** Makes a thread's map with its comments. */
export function writeThread(doc: Y.Doc, id: BranchId, thread: Thread): void {
  const map = new Y.Map<unknown>()
  threadsOf(doc, id).set(thread.id, map)
  map.set('anchor', thread.anchor)
  map.set('round', thread.round)
  map.set('resolved', thread.resolved)
  map.set('outdated', thread.outdated)
  const comments = new Y.Array<unknown>()
  comments.push([...thread.comments])
  map.set('comments', comments)
  map.set('applied', new Y.Map<unknown>())
}

export function pushComment(
  doc: Y.Doc,
  id: BranchId,
  thread: ThreadId,
  comment: ThreadComment
): void {
  const map = threadMap(doc, id, thread)
  arrayIn(map, 'comments').push([comment])
}

export function setThreadField(
  doc: Y.Doc,
  id: BranchId,
  thread: ThreadId,
  field: 'resolved' | 'outdated',
  value: Stamp | boolean | null
): void {
  threadMap(doc, id, thread).set(field, value)
}

export function setApplied(
  doc: Y.Doc,
  id: BranchId,
  thread: ThreadId,
  comment: CommentId,
  stamp: Stamp
): void {
  const map = threadMap(doc, id, thread)
  mapIn(map, 'applied').set(comment, stamp)
}

/** The branches a transaction touched, by id. */
export function changedBranches(doc: Y.Doc, transaction: Y.Transaction): Set<BranchId> {
  const root: unknown = branchesRoot(doc)
  const ids = new Set<BranchId>()
  for (const [type, keys] of transaction.changed) {
    const changed: unknown = type
    if (changed === root) {
      for (const key of keys) if (key !== null) ids.add(key)
      continue
    }
    let item = type._item
    while (item) {
      const parent: unknown = item.parent
      if (parent === root) {
        if (item.parentSub) ids.add(item.parentSub)
        break
      }
      if (!(parent instanceof Y.AbstractType)) break
      item = parent._item
    }
  }
  return ids
}
