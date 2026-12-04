/**
 * Forevector: the shapes a branch's records take, as a work space's Yjs document holds them and as
 * peers and the server's text copy send them, so what arrives from outside is checked before it is
 * read. `types.ts` explains the model and derives its types from these.
 *
 * Every record here is text. A snapshot of design content never enters a space: records name one
 * by its `SnapshotRef`, and its bytes stay on the device that took it (`snapshots.ts`).
 */
import * as v from 'valibot'

import { stampSchema } from '@/app/forevector/work/schema'

/** Added and removed lines, a property counting as a line (`plans/diff.md`, rule 1). */
export const churnSchema = v.object({ added: v.number(), removed: v.number() })

/**
 * Where a snapshot of a document is kept: its key in the snapshot store of the device that took
 * it, and when. Peers without that device ask it for the bytes; the server never holds them.
 */
export const snapshotRefSchema = v.object({
  key: v.string(),
  /** The device that took it and holds its bytes (`WorkActor.device`). */
  device: v.string(),
  at: v.number()
})

/** Who made a branch, a round or a review: a person, or an agent run on a person's device. */
export const branchAuthorSchema = v.variant('kind', [
  v.object({ kind: v.literal('person') }),
  v.object({
    kind: v.literal('agent'),
    /** The `AgentRun.id` that made it. */
    runId: v.string(),
    /** The agent's profile name as its runner calls it. */
    label: v.string()
  })
])

/** Open while work goes on; merged into main, or closed without merging (kept for history). */
export const branchStateSchema = v.picklist(['open', 'merged', 'closed'])

/** One "Request review": the branch's head as it stood, numbered from 1. */
export const roundSchema = v.object({
  n: v.number(),
  ...stampSchema.entries,
  author: v.optional(branchAuthorSchema, { kind: 'person' }),
  /** The branch's state when review was asked for, which the round's reviews cover. */
  head: snapshotRefSchema,
  /** Churn against the base at that head. */
  churn: churnSchema,
  /** What the author says about this round, if anything. */
  note: v.optional(v.nullable(v.string()), null),
  /**
   * The ids of the pieces the round changed, at most `ROUND_PIECES_MAX`, so peers without its
   * snapshot can still see which pieces it touches (Branch clashes, Impacts on me). Text only.
   */
  pieceIds: v.optional(v.array(v.string()))
})

/** The most piece ids a round keeps (`roundSchema.pieceIds`). */
export const ROUND_PIECES_MAX = 500

/** Approve, request changes (sends the task back to In progress), or comment only. */
export const reviewVerdictSchema = v.picklist(['approve', 'changes', 'comment'])

export const reviewSchema = v.object({
  id: v.string(),
  ...stampSchema.entries,
  author: v.optional(branchAuthorSchema, { kind: 'person' }),
  /** The round it was given on; 0 before any round. An approval covers its round only. */
  round: v.number(),
  verdict: reviewVerdictSchema,
  note: v.optional(v.nullable(v.string()), null)
})

/** A rectangle in a frame's own coordinates. */
export const regionSchema = v.object({
  x: v.number(),
  y: v.number(),
  width: v.number(),
  height: v.number()
})

/** What a thread is pinned to: a piece, optionally one of its properties or a region of its frame. */
export const threadAnchorSchema = v.object({
  /** The stable id of the layer, component, variable or style. */
  pieceId: v.string(),
  /** The property row it sits on in the Properties layout, as `fill`. */
  propertyKey: v.optional(v.string()),
  /** The top-level frame the piece is in, for Viewed and the Split view. */
  frameId: v.string(),
  region: v.optional(regionSchema)
})

/** A plain JSON value, as a suggested property value. */
const jsonValueSchema = v.union([
  v.string(),
  v.number(),
  v.boolean(),
  v.null(),
  v.array(v.unknown()),
  v.record(v.string(), v.unknown())
])

/** A suggested change: set `key` of `pieceId` to `value`; the author applies it in one click. */
export const suggestionSchema = v.object({
  pieceId: v.string(),
  key: v.string(),
  value: jsonValueSchema
})

export const threadCommentSchema = v.object({
  id: v.string(),
  ...stampSchema.entries,
  author: v.optional(branchAuthorSchema, { kind: 'person' }),
  body: v.string(),
  suggestion: v.optional(v.nullable(suggestionSchema), null),
  /** Who applied its suggestion, and when; recorded only, the edit itself is the author's. */
  applied: v.optional(v.nullable(stampSchema), null)
})

export const threadSchema = v.object({
  id: v.string(),
  anchor: threadAnchorSchema,
  /** The round it was left on; 0 before any round. */
  round: v.number(),
  comments: v.array(threadCommentSchema),
  resolved: v.optional(v.nullable(stampSchema), null),
  /** Its piece changed after the round it was left on. */
  outdated: v.optional(v.boolean(), false)
})

/** How a branch landed: who merged it, and the named version saved on main. */
export const mergedSchema = v.object({
  ...stampSchema.entries,
  /** "Merged: <task title>", the version's name. */
  versionLabel: v.string(),
  /** The version's id where the file keeps versions (a Cloud document); null elsewhere. */
  versionId: v.optional(v.nullable(v.string()), null),
  /**
   * Main as the merge left it, kept on the device that merged (`mergedSnapshotKey`): the local
   * version entry the Time machine reads, for every kind of file. Absent on older records.
   */
  snapshot: v.optional(v.nullable(snapshotRefSchema))
})

/** Where a stored document is: its storage provider, server profile and workspace. */
export const docPlaceSchema = v.object({
  providerId: v.string(),
  profileId: v.optional(v.string()),
  containerId: v.optional(v.string())
})

/** One branch in a space, keyed by its id. */
export const branchRecordSchema = v.object({
  /** The task that owns it; a task has at most one branch. */
  taskId: v.string(),
  /** Main's file key. */
  fileKey: v.string(),
  /**
   * The branch document's file key, stored the way main is (`documents.ts`); null while the copy
   * is being made.
   */
  docKey: v.nullable(v.string()),
  /**
   * Where a stored branch document is, to open it from any device: its storage provider, server
   * profile and workspace. Null for a device copy, which only its device opens.
   */
  docPlace: v.optional(v.nullable(docPlaceSchema), null),
  /**
   * The live room the branch's tab shares it in, for others to join from the branch menu: a
   * branch of a document in a room is a room too. A stored document's branch is in its own
   * document's room instead, which opening it joins. Absent or null when none.
   */
  room: v.optional(v.nullable(v.string())),
  /**
   * The live room main is, when main is a document in a peer-to-peer room: the room is main, so
   * its peers see the branch there (`app/room-branches.ts`) and a merge lands in it, live. Absent
   * or null for any other main.
   */
  mainRoom: v.optional(v.nullable(v.string())),
  /** Shown in the branch menu, as `onboarding-dark`. */
  name: v.string(),
  createdBy: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
  author: v.optional(branchAuthorSchema, { kind: 'person' }),
  /** Main as it was at the fork: one side of every three-way diff. */
  base: v.nullable(snapshotRefSchema),
  state: branchStateSchema,
  /** The last edit seen on the branch, written at most once a minute. */
  edited: v.optional(v.nullable(stampSchema), null),
  /** The branch's live churn against its base, as its holder last counted it. */
  churn: v.optional(v.nullable(churnSchema), null),
  rounds: v.array(roundSchema),
  reviews: v.array(reviewSchema),
  threads: v.array(threadSchema),
  merged: v.optional(v.nullable(mergedSchema), null),
  closed: v.optional(v.nullable(stampSchema), null)
})
