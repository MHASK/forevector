import { isValid as isBase64 } from 'js-base64'
import * as v from 'valibot'

import { accessRoleSchema } from './teams'

/*
 * Forevector: a project's work space, the Yjs document Home's Board and tasks keep: each file's
 * stage and archived flag, and the project's tasks with their history and agent runs. Members'
 * devices hold it and sync it peer to peer; the team server keeps a text copy of it, so someone
 * alone sees the latest, and decides which teammate takes a run its runner left. Previews never
 * reach the server: peers send them in a document of their own.
 */

/** The most a project's space may hold on the server, as its merged Yjs state. */
export const WORK_SPACE_MAX_BYTES = 2 * 1024 * 1024

/**
 * The space document's root types. Files keep one map per field, keyed by file, so two devices
 * that first stage the same file offline both keep their stamp; tasks are maps of their own,
 * since only the device that makes a task makes its map.
 */
export const WORK_SPACE_ROOTS = {
  /** `{ schema: 1, kind, projectId?, key }`. */
  meta: 'meta',
  /** File key → `{ id, by, at }`; absent is Backlog. */
  stages: 'fileStages',
  /** File key → `{ by, at }`, or null once restored. */
  archived: 'fileArchived',
  /** File key → the space it moved to, or null once it came back. */
  moved: 'fileMoved',
  /** File key → its preview's hash; the bytes are only in the previews document. */
  previews: 'filePreviews',
  /** `{ file, from, to, by, at }`, the newest stage moves of every file. */
  moves: 'fileMoves',
  /** Task id → a map of the task's fields. */
  tasks: 'tasks',
  /** Claims to take a run its runner left, written while the server was out of reach. */
  claims: 'claims',
  /** Reserved for the team's brand kit. */
  brand: 'brand',
  /**
   * Branch id → a map of a task's branch: its records, review rounds, reviews and comment threads,
   * all text. Snapshots of design content stay on devices (the app's `versions/snapshots.ts`).
   */
  branches: 'branches'
} as const

/**
 * The root a space's preview images live under, in the second document peers send each other. A
 * space update that writes it is refused: the server holds no image data.
 */
export const WORK_PREVIEWS_ROOT = 'previews'

/** The room a project space's members meet in peer to peer, by project and epoch. */
export function workSpaceRoomId(projectId: string, epoch: number): string {
  return `fv:space:${projectId}:${epoch}`
}

/** Bytes as Base64 text, at most `maxBytes` of them. */
function encodedBytesSchema(maxBytes: number) {
  return v.pipe(
    v.string(),
    v.maxLength(Math.ceil(maxBytes / 3) * 4),
    v.check((value) => isBase64(value), 'Expected Base64')
  )
}

/** The longest state vector a request may name: one entry for each device that ever wrote. */
const STATE_VECTOR_MAX_BYTES = 64 * 1024

/** Who took a run, from which device, and when, as the server and every copy record it. */
const takenRunSchema = v.object({
  user: v.string(),
  device: v.string(),
  at: v.number()
})

export const workSpaceQuerySchema = v.object({
  /** What the device's copy holds, so the answer carries only what it lacks; none for all. */
  stateVector: v.optional(encodedBytesSchema(STATE_VECTOR_MAX_BYTES))
})
export type WorkSpaceQuery = v.InferOutput<typeof workSpaceQuerySchema>

/** Where a project's members meet peer to peer, and the password that keeps others out. */
export const workSpaceRoomSchema = v.object({ id: v.string(), key: v.string() })
export type WorkSpaceRoom = v.InferOutput<typeof workSpaceRoomSchema>

/** The server's copy of a project's space, as far as the asking device lacks it. */
export const workSpaceSchema = v.object({
  /** A Yjs V2 update with what the server holds beyond the request's state vector. */
  update: encodedBytesSchema(WORK_SPACE_MAX_BYTES),
  /** The server's state vector, so the device's next push sends only what the server lacks. */
  stateVector: encodedBytesSchema(STATE_VECTOR_MAX_BYTES),
  /** Starts at 0; a compacted space starts a new epoch, and copies of an older one start over. */
  epoch: v.number(),
  /** The person's role in the project: viewers read, editors and admins write. */
  role: accessRoleSchema,
  /** Where editors meet peer to peer; viewers read the server's copy alone. */
  room: v.nullable(workSpaceRoomSchema),
  /** The size of the server's copy, which may not pass `WORK_SPACE_MAX_BYTES`. */
  bytes: v.number()
})
export type WorkSpace = v.InferOutput<typeof workSpaceSchema>

export const pushWorkSpaceSchema = v.object({
  /** A Yjs V2 update: what the device holds beyond the server's last state vector. */
  update: encodedBytesSchema(WORK_SPACE_MAX_BYTES),
  /** The epoch the device's copy belongs to; a push to an older one is refused. */
  epoch: v.optional(v.number(), 0)
})
export type PushWorkSpaceInput = v.InferOutput<typeof pushWorkSpaceSchema>

export const pushedWorkSpaceSchema = v.object({
  stateVector: encodedBytesSchema(STATE_VECTOR_MAX_BYTES),
  bytes: v.number()
})
export type PushedWorkSpace = v.InferOutput<typeof pushedWorkSpaceSchema>

/**
 * A teammate's claim to run a task whose runner left it: compare-and-set on the run's claim, so
 * of two teammates who take it at once one runs it.
 */
export const claimWorkTaskSchema = v.object({
  /** The run being taken; a run started since makes the claim lose. */
  runId: v.pipe(v.string(), v.minLength(1), v.maxLength(100)),
  /** The claimer's device, which runs the task if the claim stands. */
  device: v.pipe(v.string(), v.minLength(1), v.maxLength(100)),
  /** The run's claim as the claimer's copy shows it, null when nobody took it yet. */
  expected: v.nullable(takenRunSchema),
  /** The claimer's state vector, so the answer carries what its copy lacks, the take included. */
  stateVector: encodedBytesSchema(STATE_VECTOR_MAX_BYTES)
})
export type ClaimWorkTaskInput = v.InferOutput<typeof claimWorkTaskSchema>

export const workTaskClaimSchema = v.object({
  /** Whether the claimer now runs the task. */
  won: v.boolean(),
  /** The run's claim as the server now holds it. */
  claim: v.nullable(takenRunSchema),
  /** What the claimer's copy lacks, the take written into the space among it. */
  update: encodedBytesSchema(WORK_SPACE_MAX_BYTES)
})
export type WorkTaskClaim = v.InferOutput<typeof workTaskClaimSchema>
