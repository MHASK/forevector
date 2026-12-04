/**
 * Forevector: what a Board card does. Its one next step runs through the branch lifecycle
 * (`@/app/forevector/versions/app`): Start makes the task's branch from main and opens it, Request
 * review snapshots the head as the next round, Merge merges once its gates pass; Address feedback
 * opens the review's conversation, and Archive archives the task. Opening a card opens its branch,
 * else what the task points at. `openFile` opens the task's file the way Home does, for a file a
 * task cannot open by itself (a browser's file opened from a handle).
 */
import { sleep } from '@open-pencil/std/timing'

import { branches } from '@/app/forevector/versions/app'
import { mainSourceOf, tabShowingMain } from '@/app/forevector/versions/app/tabs'
import { openReview } from '@/app/forevector/versions/review/open'
import type { MergeBlock } from '@/app/forevector/versions/types'
import { openTaskTarget } from '@/app/forevector/work/tasks/view/open'
import type { FileKey, Task, WorkStore } from '@/app/forevector/work/types'

import type { NextAction, TaskCard } from './card'

/** What running a step came to: done, or the reasons a merge could not happen. */
export type StepOutcome =
  | { readonly done: true }
  | { readonly done: false; readonly blocks: readonly MergeBlock[] }

/** Opens a task's file as Home does. */
export type OpenFile = () => Promise<unknown>

const DONE: StepOutcome = { done: true }
const OPEN_WAIT_MS = 15_000
const OPEN_POLL_MS = 100

const readable = (fileKey: FileKey) =>
  tabShowingMain(fileKey) !== null || mainSourceOf(fileKey) !== null

/**
 * Opens the task's file first when this device cannot read main yet: a browser learns where a
 * file lives only once it opened it, and a branch starts as a copy of main.
 */
async function mainReadable(task: Task, openFile?: OpenFile): Promise<void> {
  const target = task.target
  if (!target || readable(target.fileKey)) return
  if (!openFile) {
    await openTaskTarget(target)
    return
  }
  await openFile()
  for (let waited = 0; !readable(target.fileKey) && waited < OPEN_WAIT_MS; waited += OPEN_POLL_MS)
    await sleep(OPEN_POLL_MS)
}

export async function runNextAction(
  card: Pick<TaskCard, 'task' | 'branch'>,
  action: NextAction,
  work: WorkStore,
  openFile?: OpenFile
): Promise<StepOutcome> {
  const { task, branch } = card
  if (action === 'archive') {
    await work.setTasksArchived([task.id], true)
    return DONE
  }
  if (action === 'start') {
    await mainReadable(task, openFile)
    await branches.startTaskBranch(task.id)
    return DONE
  }
  if (action === 'open') {
    await openCardWork(card, openFile)
    return DONE
  }
  if (!branch) return DONE
  if (action === 'request-review') await branches.requestBranchReview(branch.id)
  else if (action === 'address-feedback') openReview(branch.id)
  else {
    const outcome = await branches.mergeBranch(branch.id)
    if (!outcome.merged) return { done: false, blocks: outcome.blocks }
  }
  return DONE
}

/** Opens a card's work: its open branch, else what its task points at. False when nothing opened. */
export async function openCardWork(
  card: Pick<TaskCard, 'task' | 'branch'>,
  openFile?: OpenFile
): Promise<boolean> {
  if (card.branch?.state === 'open' && card.branch.docKey) {
    await branches.openBranch(card.branch.id)
    return true
  }
  const target = card.task.target
  if (!target) return false
  if (await openTaskTarget(target)) return true
  if (!openFile) return false
  await openFile()
  // The file's tab is open now: go on to the page or frame the task points at.
  await openTaskTarget(target)
  return true
}
