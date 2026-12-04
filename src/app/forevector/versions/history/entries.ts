/**
 * Forevector: what a file's version history lists (plans: `diff.md`, SIMPLIFIED FOR DESIGN,
 * History): its versions on a team server, each merge into main ("Merged: Make onboarding dark")
 * with main just before it ("Before merging: Make onboarding dark"), and each finished Live agent
 * run ("Claude · 14 layers"), newest first. A merge and a run show the document as they left it,
 * from a copy kept on the device that made them (`merged.ts`, `runs.ts`); on another device they
 * are listed and cannot be opened. Main before a merge is listed only where its copy is kept
 * (`use.ts`).
 */
import type { DocumentVersion } from '@open-pencil/cloud/contract'

import { mergeBeforeSnapshotKey, mergedSnapshotKey } from '@/app/forevector/versions/snapshots'
import type { Branch, BranchId } from '@/app/forevector/versions/types'
import type { Task, TaskId } from '@/app/forevector/work/types'

import { runSnapshotKey } from './runs'

interface EntryBase {
  readonly id: string
  readonly at: number
  /** Who made it: a user id, or null when unknown. */
  readonly by: string | null
}

/** A version on the file's team server: named, or an autosave. */
export interface VersionEntry extends EntryBase {
  readonly kind: 'version'
  readonly version: DocumentVersion
  readonly byName: string | null
}

/**
 * A branch merged into main: its copy is main as the merge left it, or, at `before`, main just
 * before the merge, the way back past it.
 */
export interface MergeEntry extends EntryBase {
  readonly kind: 'merge'
  readonly stage: 'merged' | 'before'
  readonly branchId: BranchId
  /** The task the branch was for, "Make onboarding dark". */
  readonly title: string
  readonly key: string
}

/** A finished Live agent run in the open document; its copy is the document as the run left it. */
export interface RunEntry extends EntryBase {
  readonly kind: 'run'
  readonly taskId: TaskId
  readonly runId: string
  /** The agent's name, "Claude". */
  readonly agent: string
  readonly title: string
  /** Layers the run changed. */
  readonly layers: number
  readonly key: string
}

export type HistoryEntry = VersionEntry | MergeEntry | RunEntry

/** An entry kept as a copy on the device that made it. */
export type DeviceEntry = MergeEntry | RunEntry

export interface HistorySources {
  readonly fileKey: string
  readonly branches: Iterable<Branch>
  readonly tasks: ReadonlyMap<TaskId, Task>
  /** A team file's versions on its server, newest first. */
  readonly versions?: readonly DocumentVersion[]
}

function mergeEntries(sources: HistorySources): MergeEntry[] {
  return [...sources.branches].flatMap((branch) => {
    if (branch.fileKey !== sources.fileKey || branch.state !== 'merged' || !branch.merged) return []
    const merge = {
      kind: 'merge' as const,
      by: branch.merged.by,
      branchId: branch.id,
      title: sources.tasks.get(branch.taskId)?.title ?? branch.name
    }
    return [
      {
        ...merge,
        stage: 'merged' as const,
        id: `merge:${branch.id}`,
        at: branch.merged.at,
        key: mergedSnapshotKey(branch.id)
      },
      // Just older than the merge, so it lists right below it.
      {
        ...merge,
        stage: 'before' as const,
        id: `before:${branch.id}`,
        at: branch.merged.at - 1,
        key: mergeBeforeSnapshotKey(branch.id)
      }
    ]
  })
}

function runEntries(sources: HistorySources): RunEntry[] {
  return [...sources.tasks.values()].flatMap((task) => {
    const run = task.run
    if (task.target?.fileKey !== sources.fileKey || run?.state !== 'finished') return []
    // A run on its own copy reaches main by a merge, which the history lists.
    if (run.endedAt === null || (run.mode ?? 'live') !== 'live') return []
    const layers = run.changes.filter((change) => change.kind === 'node').length
    if (layers === 0) return []
    return [
      {
        kind: 'run' as const,
        id: `run:${run.id}`,
        at: run.endedAt,
        by: task.agent?.runnerUser ?? null,
        taskId: task.id,
        runId: run.id,
        agent: task.agent?.label ?? '',
        title: task.title,
        layers,
        key: runSnapshotKey(run.id)
      }
    ]
  })
}

function versionEntries(
  versions: readonly DocumentVersion[],
  merged: ReadonlySet<string>
): VersionEntry[] {
  return versions.flatMap((version) => {
    const at = Date.parse(version.createdAt)
    // A merge names its version on a team file; the merge stands for it.
    if (!Number.isFinite(at) || merged.has(version.id)) return []
    return [
      {
        kind: 'version' as const,
        id: `version:${version.id}`,
        at,
        by: version.createdBy.id,
        version,
        byName: version.createdBy.name
      }
    ]
  })
}

/** Every entry of `fileKey`'s history, newest first. */
export function fileHistory(sources: HistorySources): HistoryEntry[] {
  const merges = mergeEntries(sources)
  const mergedVersions = new Set(
    [...sources.branches].flatMap((branch) =>
      branch.fileKey === sources.fileKey ? (branch.merged?.versionId ?? []) : []
    )
  )
  return [
    ...merges,
    ...runEntries(sources),
    ...versionEntries(sources.versions ?? [], mergedVersions)
  ].toSorted((a, b) => b.at - a.at)
}

/** A day of entries: its local date as `YYYY-MM-DD`, and its entries newest first. */
export interface HistoryDay {
  readonly day: string
  readonly at: number
  readonly entries: readonly HistoryEntry[]
}

function localDay(at: number): string {
  const date = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Entries by local day, newest day first; each day keeps the entries' order. */
export function historyByDay(entries: readonly HistoryEntry[]): HistoryDay[] {
  const days = new Map<string, HistoryEntry[]>()
  for (const entry of entries) {
    const day = localDay(entry.at)
    const list = days.get(day) ?? []
    list.push(entry)
    days.set(day, list)
  }
  return [...days].map(([day, list]) => ({ day, at: list[0]?.at ?? 0, entries: list }))
}

/** "today" or "yesterday" for `at` seen at `now`, else null for its date. */
export function dayName(at: number, now: number): 'today' | 'yesterday' | null {
  const day = localDay(at)
  if (day === localDay(now)) return 'today'
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  return day === localDay(yesterday.getTime()) ? 'yesterday' : null
}
