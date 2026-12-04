/**
 * Forevector: the note a top-level frame's name carries on the canvas, where Dev Mode's status
 * sits: the open task pointed at it, by its number and stage (`#4` and the stage's glyph). With
 * more than one, the most urgent shows (In review, then In progress, then Backlog), the newest
 * of equals. A task's frame is the same in main and in its branch's copy, so both show it.
 */
import type { FileKey, Stage, WorkSnapshot } from '@/app/forevector/work/types'

import { branchOfTask, taskStage } from '../model'
import { cardFileKey, taskNumber } from './card'
import { STAGE_URGENCY } from './files'

export interface FrameTask {
  readonly number: string
  readonly stage: Stage
}

/** Each frame of the file with an open task on it, by node id. */
export function frameTasks(snapshot: WorkSnapshot, fileKey: FileKey): Map<string, FrameTask> {
  const frames = new Map<string, FrameTask & { urgency: number; at: number }>()
  for (const task of snapshot.tasks.values()) {
    const nodeId = task.target?.nodeId
    if (task.archived || !nodeId) continue
    const branch = branchOfTask(snapshot, task)
    if (cardFileKey(task, branch) !== fileKey) continue
    const stage = taskStage(task, branch)
    const urgency = STAGE_URGENCY.indexOf(stage)
    if (urgency === -1) continue
    const known = frames.get(nodeId)
    const better =
      !known || urgency < known.urgency || (urgency === known.urgency && task.updatedAt > known.at)
    if (!better) continue
    frames.set(nodeId, { number: taskNumber(task), stage, urgency, at: task.updatedAt })
  }
  return new Map([...frames].map(([id, { number, stage }]) => [id, { number, stage }]))
}
