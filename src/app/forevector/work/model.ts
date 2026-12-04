/**
 * Forevector: the work model's fixed values and the rules every part reads the same way: the
 * stage lists, space ids, task handles, a file's stage, and when a run is free to take. The model
 * itself is described in `types.ts`.
 */
import { MINUTE_MS, SECOND_MS } from '@open-pencil/std/timing'

import { stageSchema, taskStatusSchema } from './schema'
import type {
  AgentRun,
  FileEntry,
  RunState,
  SpaceId,
  Stage,
  TaskPriority,
  TaskStatus
} from './types'

/** The five stages in the Board's column order. */
export const STAGES: readonly Stage[] = stageSchema.options

/** The task statuses in lane order. */
export const TASK_STATUSES: readonly TaskStatus[] = taskStatusSchema.options

/** The priorities from none to urgent. */
export const TASK_PRIORITIES: readonly TaskPriority[] = [0, 1, 2, 3, 4]

/** The stage glyph each task status wears (aura-shell `components/tasks/taskGlyphs.tsx`). */
export const STATUS_STAGE: Readonly<Record<TaskStatus, Stage>> = {
  backlog: 'backlog',
  in_progress: 'in-progress',
  in_review: 'in-review',
  done: 'done',
  canceled: 'canceled'
}

/** The device's own space. */
export const DEVICE_SPACE: SpaceId = 'device'

/** Who writes with no account: work done on this device alone. */
export const LOCAL_USER = 'local'

/** A server project's space. */
export function projectSpaceId(serverId: string, projectId: string): SpaceId {
  return `project:${serverId}:${projectId}`
}

/** The stage a file is in: Backlog until someone moves it. */
export function stageOf(entry: Pick<FileEntry, 'stage'> | undefined): Stage {
  return entry?.stage?.id ?? 'backlog'
}

/** A task's handle from its space's key and its number, as `TMD-12`. */
export function taskHandle(key: string, seq: number): string {
  return `${key}-${seq}`
}

/** How many stage moves a file keeps. */
export const STAGE_MOVES_KEPT = 20
/** How many history events a task keeps. */
export const TASK_EVENTS_KEPT = 200
/** The longest run summary kept, in characters. */
export const RUN_SUMMARY_MAX = 2000

/** How often a runner says it is still there. */
export const RUN_HEARTBEAT_MS = 30 * SECOND_MS
/** How long a run goes without a heartbeat before a teammate may take it. */
export const RUNNER_GONE_MS = 2 * MINUTE_MS
/** How long claims written while the server is unreachable wait before the earliest one stands. */
export const CLAIM_SETTLE_MS = 5 * SECOND_MS
/** How often the current step is written at most. */
export const RUN_STEP_INTERVAL_MS = 5 * SECOND_MS

const OPEN_RUN_STATES: ReadonlySet<RunState> = new Set([
  'queued',
  'waiting-file',
  'running',
  'needs-approval'
])

/** Whether a run is still to finish: queued, waiting, running or waiting for approval. */
export function runOpen(run: Pick<AgentRun, 'state'>): boolean {
  return OPEN_RUN_STATES.has(run.state)
}

/**
 * Whether a teammate may take a run: it is still open, and its runner passed it on or has not
 * been heard from for `RUNNER_GONE_MS`.
 */
export function runTakeable(
  run: Pick<AgentRun, 'state' | 'passed' | 'heartbeatAt' | 'startedAt'>,
  now: number
): boolean {
  if (!runOpen(run)) return false
  if (run.passed) return true
  return now - (run.heartbeatAt ?? run.startedAt) >= RUNNER_GONE_MS
}
