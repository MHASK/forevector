/**
 * Forevector: how much agent work one reviewer has open (the report's Capacity gate). A run holds
 * a place of the person who handed its task to the agent while it works (running, or waiting for
 * them to allow a step) and, in Own copy, while its branch is open, since that branch waits on
 * their review. Each person has at most `AGENT_RUNS_PER_REVIEWER` places; a run past that waits in
 * the queue, and its task says why. Runs waiting in the queue hold no place, so they never block
 * one another, and a run that already holds one goes on.
 */
import { branchOfTask } from '@/app/forevector/versions/model'
import type { Task, WorkSnapshot } from '@/app/forevector/work/types'

/** A reviewer's soft cap on agent runs at once. */
export const AGENT_RUNS_PER_REVIEWER = 4

/** The person who handed the task to its agent, and who reviews what it does. */
export function runReviewer(task: Pick<Task, 'activity' | 'agent'>): string | null {
  const handed = task.activity.findLast((event) => event.kind === 'agent' && event.agent !== null)
  return handed?.by ?? task.agent?.runnerUser ?? null
}

/** Whether the task's run holds a place of its reviewer's. */
export function holdsReviewPlace(
  snapshot: Pick<WorkSnapshot, 'branches'>,
  task: Pick<Task, 'branch' | 'archived' | 'agent' | 'run'>
): boolean {
  if (task.archived || !task.agent || !task.run) return false
  if (task.run.state === 'running' || task.run.state === 'needs-approval') return true
  const branch = branchOfTask(snapshot, task)
  return branch?.state === 'open' && branch.author.kind === 'agent'
}

/** How many places `reviewer` has taken. */
export function reviewerLoad(snapshot: WorkSnapshot, reviewer: string): number {
  let load = 0
  for (const task of snapshot.tasks.values()) {
    if (runReviewer(task) === reviewer && holdsReviewPlace(snapshot, task)) load++
  }
  return load
}

/**
 * Whether a run that holds no place yet waits for its reviewer: they already have `cap` agent
 * runs working or waiting on their review.
 */
export function waitsForReviewer(
  snapshot: WorkSnapshot,
  task: Task,
  cap = AGENT_RUNS_PER_REVIEWER
): boolean {
  if (holdsReviewPlace(snapshot, task)) return false
  const reviewer = runReviewer(task)
  return reviewer !== null && reviewerLoad(snapshot, reviewer) >= cap
}
