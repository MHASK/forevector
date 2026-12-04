/**
 * Forevector: branches, the change sets tasks own (plans: `scratchpad/plans/versions-build.md`,
 * `diff.md`). The records are the contract the branch menu, the review screens, the Board and the
 * agents build on.
 *
 * A branch is a hidden copy of a file, made when its task starts, when someone picks "Start a
 * branch", or when someone first edits a file they edit alone with no branch open (`lifecycle/`,
 * `app/auto.ts`). It opens in the editor like any file, so saving, collab, undo and rendering all
 * keep working; it is stored the way its main is (`documents.ts`). A file edited alone changes
 * main only by merge; a shared file, one in a room, is edited on main live by everyone there.
 *
 * Records. A branch, its review rounds, reviews and comment threads are text, kept in the work
 * space of its task (`branches` beside `tasks`), so they sync peer to peer and through the server's
 * text copy as tasks do. They are written through the work store (`BranchWrites`, part of
 * `WorkStore`) and read from its snapshot (`WorkSnapshot.branches`).
 *
 * Snapshots. A base (main at the fork) and each round's head are design content, so they never
 * enter a space: a record names one by its `SnapshotRef`, and its bytes stay in the snapshot store
 * of the device that took it (`snapshots.ts`).
 *
 * Viewed marks are this device's alone: which frames of a branch this person has looked at, by the
 * key of the frame's render they saw (`viewed.ts`).
 *
 * Stage. A task's Board stage follows its branch (`taskStage` in `model.ts`): no edits keeps the
 * task's own status, edits make it In progress, a review round In review, merging Done and closing
 * Canceled; a person's manual move holds until the branch next really changes.
 */
import type * as v from 'valibot'

import type { SpaceId, TaskId } from '@/app/forevector/work/types'

import type {
  branchAuthorSchema,
  branchRecordSchema,
  branchStateSchema,
  churnSchema,
  docPlaceSchema,
  mergedSchema,
  regionSchema,
  reviewSchema,
  reviewVerdictSchema,
  roundSchema,
  snapshotRefSchema,
  suggestionSchema,
  threadAnchorSchema,
  threadCommentSchema,
  threadSchema
} from './schema'

export type Churn = v.InferOutput<typeof churnSchema>
export type SnapshotRef = v.InferOutput<typeof snapshotRefSchema>
export type BranchAuthor = v.InferOutput<typeof branchAuthorSchema>
export type BranchState = v.InferOutput<typeof branchStateSchema>
export type Round = v.InferOutput<typeof roundSchema>
export type ReviewVerdict = v.InferOutput<typeof reviewVerdictSchema>
export type Review = v.InferOutput<typeof reviewSchema>
export type Region = v.InferOutput<typeof regionSchema>
export type ThreadAnchor = v.InferOutput<typeof threadAnchorSchema>
export type Suggestion = v.InferOutput<typeof suggestionSchema>
export type ThreadComment = v.InferOutput<typeof threadCommentSchema>
export type Thread = v.InferOutput<typeof threadSchema>
export type Merged = v.InferOutput<typeof mergedSchema>
export type BranchRecord = v.InferOutput<typeof branchRecordSchema>
export type DocPlace = v.InferOutput<typeof docPlaceSchema>

export type BranchId = string
export type ThreadId = string
export type CommentId = string

/** A branch, with where it is. */
export interface Branch extends BranchRecord {
  readonly id: BranchId
  /** Its task's space. */
  readonly space: SpaceId
}

export interface NewBranch {
  /** The task that will own it; it must have no open branch. Its space is the branch's. */
  readonly taskId: TaskId
  /** Main's file key. */
  readonly fileKey: string
  /** The branch document's key, or null to set it once the copy is made (`updateBranch`). */
  readonly docKey?: string | null
  readonly name: string
  readonly base?: SnapshotRef | null
  /** A person unless given. */
  readonly author?: BranchAuthor
}

/**
 * What changes on a branch as it goes. `edited: true` stamps the last edit with the store's actor
 * and now; `churn` is the holder's live count; `author` changes when a person takes over an agent's
 * branch, or a sent-back agent continues it in a new run.
 */
export type BranchPatch = Partial<
  Pick<
    BranchRecord,
    'fileKey' | 'name' | 'docKey' | 'docPlace' | 'room' | 'mainRoom' | 'base' | 'churn' | 'author'
  >
> & {
  readonly edited?: true
}

export interface NewRound {
  readonly head: SnapshotRef
  readonly churn: Churn
  readonly note?: string | null
  readonly author?: BranchAuthor
  /** The pieces the round changed; kept up to `ROUND_PIECES_MAX`. */
  readonly pieceIds?: readonly string[]
}

export interface NewReview {
  readonly verdict: ReviewVerdict
  readonly note?: string | null
  /** The latest round unless given. */
  readonly round?: number
  readonly author?: BranchAuthor
}

export interface NewComment {
  readonly body: string
  readonly suggestion?: Suggestion | null
  readonly author?: BranchAuthor
}

export interface NewThread extends NewComment {
  readonly anchor: ThreadAnchor
  /** The latest round unless given. */
  readonly round?: number
}

export interface NewMerge {
  readonly versionLabel: string
  readonly versionId?: string | null
  /** Main as the merge left it, on this device (`mergedSnapshotKey`). */
  readonly snapshot?: SnapshotRef | null
  /** Who merges: never an agent. A person unless given. */
  readonly author?: BranchAuthor
}

/**
 * The work store's writes for branches (`WorkStore` extends this). Each settles once this device's
 * copy has it; writing to a branch this device does not hold, or one that is no longer open,
 * rejects. Writes that move a task's stage write the task's status in the same change.
 */
export interface BranchWrites {
  /** Makes a branch for a task and links it (`task.branch`). */
  createBranch(branch: NewBranch): Promise<Branch>
  updateBranch(id: BranchId, patch: BranchPatch): Promise<void>
  /** Adds the next review round (1, 2, …) and moves the task to In review. */
  requestReview(id: BranchId, round: NewRound): Promise<Round>
  /** Records a verdict; "changes" sends the task back to In progress. */
  addReview(id: BranchId, review: NewReview): Promise<Review>
  /** Opens a thread with its first comment. */
  addThread(id: BranchId, thread: NewThread): Promise<Thread>
  addComment(id: BranchId, thread: ThreadId, comment: NewComment): Promise<ThreadComment>
  resolveThread(id: BranchId, thread: ThreadId, resolved: boolean): Promise<void>
  /** Marks threads whose piece changed after their round, or clears the mark. */
  setThreadsOutdated(id: BranchId, threads: readonly ThreadId[], outdated: boolean): Promise<void>
  /** Records that a comment's suggestion was applied; the edit itself is made on the branch. */
  applySuggestion(id: BranchId, thread: ThreadId, comment: CommentId): Promise<void>
  /** Closes without merging; the task becomes Canceled and the branch document is kept. */
  closeBranch(id: BranchId): Promise<void>
  /** Records the merge into main; the task becomes Done. Rejects an agent as the merger. */
  markMerged(id: BranchId, merged: NewMerge): Promise<void>
}

/** A frame's id → the key of the render this device saw when it marked the frame Viewed. */
export type ViewedMarks = Readonly<Record<string, string>>

/**
 * Why a branch cannot merge now (`mergeBlocks` in `model.ts`):
 * - `not-open`: it is merged or closed already;
 * - `agent`: an agent asked to merge, which it never may;
 * - `no-approval`: no person approved the latest round;
 * - `changes-requested`: the latest round's newest verdict from someone asks for changes;
 * - `conflicts`: main and the branch changed the same property and not every one is resolved.
 */
export type MergeBlock = 'not-open' | 'agent' | 'no-approval' | 'changes-requested' | 'conflicts'
