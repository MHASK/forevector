/**
 * Forevector: Home's work model, the contract the Board, the Home list, Tasks and the agent pane
 * build on (plan: scratchpad/plans/home-board-tasks.md, sections 1, 2 and 6).
 *
 * Spaces. Work lives in spaces, one Yjs document each: one per server project
 * (`project:<serverId>:<projectId>`, shared with the project's members, peer to peer and through
 * the server's text copy) and one for this device (`device`, local files and drafts, no account
 * needed). Every member's device keeps the whole space, so it all works offline.
 *
 * Files. A space holds an entry for each file someone staged, archived or gave a preview, keyed by
 * its file key: a team file's server document id, else the key `documentIdentity` gives
 * (`file:<path>`, a handle's id, or `storage:[provider,id]`, `src/app/document/identity.ts`).
 * Unsaved copies have no key and never reach the Board. A file without an entry, or without a
 * stage, is in Backlog: read a file's stage with `stageOf`, never `entry.stage` alone.
 *
 * Tasks. A task belongs to the space of the project it was made in. It has people (`assignees`)
 * and may be handed to an agent (`agent`), which runs on its runner's device with that person's
 * agent and keys. The run's state, step, summary and changes travel in the task (`run`); the
 * conversation stays on the runner's device. A runner whose app goes quiet for 2 minutes, or who
 * passes the run on, frees it for the first teammate who takes it (`takeRun`).
 *
 * Nothing is deleted: files and tasks are archived, so a concurrent edit never brings one back.
 * Every write is stamped with who made it (`WorkActor`) and when, and kept in the file's moves or
 * the task's activity.
 *
 * The store. UI reads `useWorkStore().snapshot` (`use.ts`), a shallow ref replaced as a whole on
 * every change, local or remote, so a `computed` over it follows; it writes through the store's
 * async methods, which settle once the change is in this device's copy. `createMemoryWorkStore`
 * (`memory.ts`) is the stand-in until the synced store replaces it.
 */
import type * as v from 'valibot'
import type { ShallowRef } from 'vue'

import type { ReviewSummary } from '@/app/forevector/reviews/space'
import type { Branch, BranchId, BranchWrites } from '@/app/forevector/versions/types'

import type {
  agentRunSchema,
  fileRecordSchema,
  runChangeSchema,
  runClaimSchema,
  runStateSchema,
  stageMarkSchema,
  stageMoveSchema,
  stageSchema,
  stampSchema,
  taskAgentSchema,
  taskEventSchema,
  taskPrioritySchema,
  taskRecordSchema,
  taskStatusSchema,
  taskTargetSchema
} from './schema'

export type Stage = v.InferOutput<typeof stageSchema>
export type TaskStatus = v.InferOutput<typeof taskStatusSchema>
export type TaskPriority = v.InferOutput<typeof taskPrioritySchema>
export type Stamp = v.InferOutput<typeof stampSchema>
export type StageMark = v.InferOutput<typeof stageMarkSchema>
export type StageMove = v.InferOutput<typeof stageMoveSchema>
export type FileRecord = v.InferOutput<typeof fileRecordSchema>
export type TaskTarget = v.InferOutput<typeof taskTargetSchema>
export type TaskAgent = v.InferOutput<typeof taskAgentSchema>
export type RunClaim = v.InferOutput<typeof runClaimSchema>
export type RunState = v.InferOutput<typeof runStateSchema>
export type RunChange = v.InferOutput<typeof runChangeSchema>
export type AgentRun = v.InferOutput<typeof agentRunSchema>
export type TaskEvent = v.InferOutput<typeof taskEventSchema>
export type TaskRecord = v.InferOutput<typeof taskRecordSchema>

/** `device`, or `project:<serverId>:<projectId>` (`projectSpaceId`). */
export type SpaceId = string
/** A file's key: see the file key in the comment above. */
export type FileKey = string
export type TaskId = string

/** A space this device holds. */
export interface Space {
  readonly id: SpaceId
  readonly kind: 'device' | 'project'
  readonly serverId: string | null
  readonly projectId: string | null
  /** The 2 to 4 capitals before a task's number, `meta.key` in the document. */
  readonly key: string
  /**
   * The person's role over a project space, as the server last said; none for the device space.
   * A viewer reads it only: every write to it rejects.
   */
  readonly role?: 'viewer' | 'editor' | 'admin'
}

/** A file to write to, in the space of its project, or the device's. */
export interface FileRef {
  readonly key: FileKey
  readonly space: SpaceId
}

/** A file's entry, with where it is. */
export type FileEntry = FileRecord & FileRef

/** A task, with where it is and its handle. */
export interface Task extends TaskRecord {
  readonly id: TaskId
  readonly space: SpaceId
  /**
   * `<KEY>-<seq>`, as `TMD-12`, unique in its space: the store settles two offline copies that
   * gave the same number at read time, by (`seq`, `createdAt`, `id`), and never rewrites either.
   */
  readonly handle: string
}

/** Who a store writes as. */
export interface WorkActor {
  /** The account's user id, or `LOCAL_USER` with no account. */
  readonly user: string
  /** This device, so one person's two devices are told apart as runners. */
  readonly device: string
}

/** Everything the store holds, replaced as a whole on every change. */
export interface WorkSnapshot {
  readonly spaces: ReadonlyMap<SpaceId, Space>
  /**
   * Every file with an entry, by key, in the space it is in now: an entry left behind by a move
   * (`movedTo`) is not listed.
   */
  readonly files: ReadonlyMap<FileKey, FileEntry>
  /** Every task, archived ones included. */
  readonly tasks: ReadonlyMap<TaskId, Task>
  /**
   * Every branch, by id (`@/app/forevector/versions`). The stores always fill it; read it with
   * `branchesOf`, which also takes a snapshot made by hand without it.
   */
  readonly branches?: ReadonlyMap<BranchId, Branch>
  /**
   * Forevector reviews: every review summary the spaces hold, tombstones included, by
   * `reviewSummaryKey` (`@/app/forevector/reviews/space`), with the space it is in.
   */
  readonly reviews?: ReadonlyMap<string, ReviewSummary & { readonly space: SpaceId }>
}

/** What changed, for code outside Vue that reacts to it, such as a runner or a notification. */
export interface WorkChange {
  readonly files: readonly FileKey[]
  readonly tasks: readonly TaskId[]
  /** Branches whose records changed (`@/app/forevector/versions`). */
  readonly branches?: readonly BranchId[]
  /** Forevector reviews: a space's review summaries changed. */
  readonly reviews?: boolean
  /** A space was added or its meta changed. */
  readonly spaces: boolean
  /** It came from another device, through a peer or the server copy, not from this store. */
  readonly remote: boolean
}

export interface NewTask {
  readonly space: SpaceId
  readonly title: string
  readonly description?: string
  /** Backlog unless given. */
  readonly status?: TaskStatus
  /** 0, none, unless given. */
  readonly priority?: TaskPriority
  readonly assignees?: readonly string[]
  readonly target?: TaskTarget | null
  /** Forevector versions: the exploration task this one is a direction of. */
  readonly parent?: TaskId | null
}

/** The fields a person edits. Setting `agent` to null takes the task back from its agent. */
export type TaskPatch = Partial<
  Pick<TaskRecord, 'title' | 'description' | 'status' | 'priority' | 'assignees' | 'target'> & {
    agent: null
  }
>

/** The fields a runner writes as its run goes. */
export type RunPatch = Partial<
  Pick<
    AgentRun,
    // Forevector versions: `mode`, `approvals` and `packet`, written as the run starts, asks
    // and hands over.
    | 'state'
    | 'step'
    | 'summary'
    | 'changes'
    | 'endedAt'
    | 'versionId'
    | 'mode'
    | 'approvals'
    | 'packet'
  >
>

/** The agent to hand a task to: one of this person's model profiles. */
export type RunAgent = Pick<TaskAgent, 'profileId' | 'label'>

/**
 * Whether this device now runs the task: `taken`, or `lost` when its runner is still there or a
 * teammate took it first. Settles once the claim is decided (section 6 of the plan).
 */
export type TakeOutcome = 'taken' | 'lost'

/**
 * Home's work, read reactively and written asynchronously. Writes apply in the order they are
 * called and resolve once this device's copy has them; they reach other members by themselves.
 * Writing to a space this device does not hold, or a task it does not know, rejects. Branch writes
 * (`BranchWrites`) are described with branches, in `@/app/forevector/versions/types`.
 */
export interface WorkStore extends BranchWrites {
  readonly actor: WorkActor
  /** Everything, as one shallow ref: read it in a `computed` and the computed follows. */
  readonly snapshot: Readonly<ShallowRef<WorkSnapshot>>
  /** Settles once this device's copy has loaded, and the server copy where it was reachable. */
  readonly ready: Promise<void>
  /** Calls `listener` after every change, local or remote; returns the unsubscribe. */
  subscribe(listener: (change: WorkChange) => void): () => void

  /** Moves files to a stage, recording each move. */
  setStage(files: readonly FileRef[], stage: Stage): Promise<void>
  /** Archives files, which hides them until restored, or restores them. */
  setArchived(files: readonly FileRef[], archived: boolean): Promise<void>
  /**
   * Forevector reviews: a file's review summaries, as its comments hold them now, in the file's
   * space (`@/app/forevector/reviews/space`).
   */
  publishReviews(file: FileRef, summaries: readonly ReviewSummary[]): Promise<void>
  /** Moves files' entries to another space, when the files move to another project. */
  moveFiles(files: readonly FileRef[], to: SpaceId): Promise<void>
  /**
   * Forevector: a file's key changed, as a file on this device or in a git folder does when Home
   * renames it (its key names its path): its entry (stage, moves, archive mark, preview) moves to
   * `to`, and its tasks and branches point at `to`, in every space this device may write.
   */
  rekeyFile(from: FileKey, to: FileKey): Promise<void>
  /** Sets a file's preview, a WebP of at most 48 KB and 320 px wide. */
  setPreview(file: FileRef, webp: Uint8Array): Promise<void>
  /** A preview's bytes by the hash a file entry names. */
  preview(hash: string): Uint8Array | undefined

  createTask(task: NewTask): Promise<Task>
  updateTask(id: TaskId, patch: TaskPatch): Promise<void>
  setTasksArchived(ids: readonly TaskId[], archived: boolean): Promise<void>

  /**
   * Hands a task to an agent that runs on this device: the agent with this device as runner,
   * status In progress, and a queued run, starting from the reviewer's `note` when sent back.
   */
  startRun(id: TaskId, agent: RunAgent, note?: string): Promise<AgentRun>
  /** The runner's progress; a summary past 2,000 characters is cut. */
  updateRun(id: TaskId, patch: RunPatch): Promise<void>
  /** Says this runner is still there; call every `RUN_HEARTBEAT_MS` while the run is going. */
  heartbeat(id: TaskId): Promise<void>
  /** The runner's "Pass it on": anyone may take the run now. */
  passRun(id: TaskId): Promise<void>
  /** Takes a run its runner left (`runTakeable`), with this device's agent and keys. */
  takeRun(id: TaskId): Promise<TakeOutcome>
}
