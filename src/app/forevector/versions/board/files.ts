/**
 * Forevector: files as the work on them sees them. A file has no stage of its own any more: its
 * tasks do, each owning a branch. So a file list says how much open work a file has and the most
 * urgent stage among it; the Board's "By file" lens lays each file's task cards out in a lane of
 * their own (Aura's "one store, many lenses"); and a branch's hidden copy never shows as a file.
 */
import type { FileKey, FileRef, Stage, WorkSnapshot } from '@/app/forevector/work/types'

import { branchOfTask, isBranchDocument, taskStage } from '../model'
import { cardFileKey, stageColumns, type TaskCard } from './card'

/** Open stages, the most urgent first: waiting on a reviewer, being worked on, not started. */
export const STAGE_URGENCY: readonly Stage[] = ['in-review', 'in-progress', 'backlog']

/** How much open work a file has, and its most urgent stage. */
export interface OpenWork {
  readonly count: number
  readonly stage: Stage
}

/**
 * Each file's open work: its tasks not archived, done or canceled, by the file their branch
 * branches, else the file they point at.
 */
export function openWorkByFile(snapshot: WorkSnapshot): Map<FileKey, OpenWork> {
  const work = new Map<FileKey, OpenWork>()
  for (const task of snapshot.tasks.values()) {
    if (task.archived) continue
    const branch = branchOfTask(snapshot, task)
    const stage = taskStage(task, branch)
    const urgency = STAGE_URGENCY.indexOf(stage)
    const key = cardFileKey(task, branch)
    if (urgency === -1 || key === null) continue
    const known = work.get(key)
    const worst = known && STAGE_URGENCY.indexOf(known.stage) < urgency ? known.stage : stage
    work.set(key, { count: (known?.count ?? 0) + 1, stage: worst })
  }
  return work
}

/** The rows that are not a branch's hidden copy, which Home, the Board and recents never show. */
export function withoutBranchDocuments<Row extends { readonly ref: FileRef | null }>(
  rows: readonly Row[],
  snapshot: Pick<WorkSnapshot, 'branches'>
): Row[] {
  return rows.filter((row) => !row.ref || !isBranchDocument(snapshot, row.ref.key))
}

/** One file's lane of the Board's "By file" lens: its cards in their stage columns. */
export interface FileLane<C> {
  /** The file, or null for tasks that point at no file. */
  readonly key: FileKey | null
  readonly cards: readonly C[]
  readonly columns: Record<Stage, C[]>
}

/**
 * The cards in a lane per file, each lane in the order of its most recently active card (the
 * cards come newest first), and tasks that point at no file in a last lane of their own.
 */
export function fileLanes<C extends Pick<TaskCard, 'fileKey' | 'stage'>>(
  cards: readonly C[]
): FileLane<C>[] {
  const lanes = new Map<FileKey | null, C[]>()
  for (const card of cards) {
    const lane = lanes.get(card.fileKey)
    if (lane) lane.push(card)
    else lanes.set(card.fileKey, [card])
  }
  const loose = lanes.get(null)
  lanes.delete(null)
  const ordered = [...lanes.entries()]
  if (loose) ordered.push([null, loose])
  return ordered.map(([key, laneCards]) => ({
    key,
    cards: laneCards,
    columns: stageColumns(laneCards)
  }))
}
