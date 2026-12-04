/**
 * Forevector: what a person does with a finished agent run, by its mode (`versions/agents/mode.ts`):
 * an Own-copy run's branch opens in its review, where a person merges it; Send back asks for
 * changes there and the agent goes on on the same branch; Take over makes the branch theirs;
 * Revert run closes it. A Live run's edits go back from its log (`LiveRunLog.vue`). Directions
 * start several Own-copy runs of one task to compare.
 */
import { messageStores } from '@open-pencil/vue/i18n'

import { appAgentBranchHost } from '@/app/forevector/versions/agents/app/host'
import {
  startDirections,
  type DirectionAxis,
  type DirectionsAxis
} from '@/app/forevector/versions/agents/directions'
import {
  canRevert as canRevertBranchRun,
  revertRun as revertBranchRun,
  sendBack,
  takeOver
} from '@/app/forevector/versions/agents/flow'
import { liveRevision, liveSessionOf } from '@/app/forevector/versions/agents/live/session'
import { runMode, type AgentMode } from '@/app/forevector/versions/agents/mode'
import { branchOfTask } from '@/app/forevector/versions/model'
import { openReview } from '@/app/forevector/versions/review/open'

import type { Task, TaskId } from '../types'
import { useWorkStore } from '../use'
import { startAgentRun } from './runs'

function taskOf(id: TaskId): Task | undefined {
  return useWorkStore().snapshot.value.tasks.get(id)
}

/** The task's run worked on a branch of its own (Own copy), still open for review. */
function onOwnBranch(task: Task): boolean {
  return runMode(task.run) === 'copy' && canRevertBranchRun(useWorkStore(), task)
}

/**
 * "Review" of an Own-copy run: its branch's review opens, where a person merges it. A run from
 * before branches is accepted as done.
 */
export async function acceptRun(taskId: TaskId): Promise<void> {
  const task = taskOf(taskId)
  const branch = task && branchOfTask(useWorkStore().snapshot.value, task)
  if (task && branch?.state === 'open' && runMode(task.run) === 'copy') {
    openReview(branch.id)
    return
  }
  await useWorkStore().updateTask(taskId, { status: 'done' })
}

/**
 * "Send back": on its own branch, a "changes" review with the note, and the agent goes on there
 * from it and the review's open comments; otherwise a new run that starts from the note.
 */
export async function sendBackRun(taskId: TaskId, note: string): Promise<void> {
  const task = taskOf(taskId)
  if (task && onOwnBranch(task)) {
    await sendBack(useWorkStore(), taskId, note, (id, instruction) =>
      startAgentRun(id, { note: instruction, mode: 'copy' })
    )
    return
  }
  await startAgentRun(taskId, { note, mode: runMode(task?.run) })
}

/**
 * "Take over": the task goes back to a person, the one who takes it; an Own-copy run's branch
 * becomes theirs (its author a person) and opens in front for them.
 */
export async function takeOverRun(taskId: TaskId): Promise<void> {
  const task = taskOf(taskId)
  if (!task) return
  if (onOwnBranch(task)) {
    await takeOver(useWorkStore(), appAgentBranchHost, taskId)
    return
  }
  const me = useWorkStore().actor.user
  const assignees = task.assignees.includes(me) ? task.assignees : [...task.assignees, me]
  await useWorkStore().updateTask(taskId, { agent: null, assignees })
}

/** "Revert run" of an Own-copy run: its branch closes and the task is Canceled. */
export async function revertBranchRunOf(taskId: TaskId): Promise<void> {
  await revertBranchRun(useWorkStore(), appAgentBranchHost, taskId)
}

/** Whether the task's run left edits here that can go back: a Live run's log, or its branch. */
export function canUndoRun(taskId: TaskId): boolean {
  void liveRevision.value
  const task = taskOf(taskId)
  if (task && onOwnBranch(task)) return true
  return (liveSessionOf(taskId)?.log.pieces.size ?? 0) > 0
}

/**
 * Directions: `count` sub-tasks of the task, each run by this device's agent on a branch of its
 * own (Own copy), to compare side by side and keep one.
 */
export async function startAgentDirections(
  taskId: TaskId,
  count: number,
  axis: DirectionsAxis = 'mixed'
): Promise<void> {
  await startDirections(
    useWorkStore(),
    taskId,
    count,
    (id) => startAgentRun(id, { mode: 'copy' }),
    { axis, text: axisText }
  )
}

const AXIS_KEYS = {
  layout: ['axisLayout', 'axisLayoutBrief'],
  style: ['axisStyle', 'axisStyleBrief'],
  creative: ['axisCreative', 'axisCreativeBrief'],
  copy: ['axisCopy', 'axisCopyBrief']
} as const

/** What a direction of `axis` is called and told, in the person's language. */
function axisText(axis: DirectionAxis) {
  const t = messageStores['work/agent'].get()
  const [label, brief] = AXIS_KEYS[axis]
  return { label: t[label], brief: t[brief] }
}

/**
 * Wave 1, "Split across agents": the task's run plans parts, one per frame, and this device's
 * agent takes the first; teammates' agents take the rest (`split.ts`).
 */
export async function startAgentSplit(taskId: TaskId, mode?: AgentMode): Promise<void> {
  await startAgentRun(taskId, { mode, split: true })
}
