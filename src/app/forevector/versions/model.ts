/**
 * Forevector: the rules every part of versions reads the same way: a task's derived stage, when a
 * branch may merge, branch names, and which branches a file has. The model is described in
 * `types.ts`.
 */
import { MINUTE_MS } from '@open-pencil/std/timing'

import { STATUS_STAGE } from '@/app/forevector/work/model'
import type { FileKey, Stage, Task, WorkSnapshot } from '@/app/forevector/work/types'

import type { Branch, BranchAuthor, BranchId, MergeBlock, Review } from './types'

/** How often a branch's last edit is written to its record at most. */
export const EDIT_STAMP_INTERVAL_MS = MINUTE_MS

/** The longest branch name made from a title. */
export const BRANCH_NAME_MAX = 40

/** The name the branch menu gives main. */
export const MAIN_NAME = 'main'

const NO_BRANCHES: ReadonlyMap<BranchId, Branch> = new Map()

/** Every branch a snapshot holds; none from a snapshot made before branches. */
export function branchesOf(
  snapshot: Pick<WorkSnapshot, 'branches'>
): ReadonlyMap<BranchId, Branch> {
  return snapshot.branches ?? NO_BRANCHES
}

/** The branch a task owns, if any. */
export function branchOfTask(
  snapshot: Pick<WorkSnapshot, 'branches'>,
  task: Pick<Task, 'branch'>
): Branch | null {
  return task.branch ? (branchesOf(snapshot).get(task.branch) ?? null) : null
}

/** A file's branches that are still open, newest first. */
export function openBranchesOf(
  snapshot: Pick<WorkSnapshot, 'branches'>,
  fileKey: FileKey
): Branch[] {
  return [...branchesOf(snapshot).values()]
    .filter((branch) => branch.fileKey === fileKey && branch.state === 'open')
    .toSorted((a, b) => b.createdAt - a.createdAt)
}

/** The branch whose document `key` is, if it is one: what hides branch copies from file lists. */
export function branchOfDocument(
  snapshot: Pick<WorkSnapshot, 'branches'>,
  key: FileKey
): Branch | null {
  for (const branch of branchesOf(snapshot).values()) if (branch.docKey === key) return branch
  return null
}

/** Whether a file key names a branch's copy, which Home's list and the Board never show. */
export function isBranchDocument(snapshot: Pick<WorkSnapshot, 'branches'>, key: FileKey): boolean {
  return branchOfDocument(snapshot, key) !== null
}

/** What a branch says about its task's stage, and since when; null while it has no edits. */
export function branchStage(branch: Branch): { stage: Stage; at: number } | null {
  if (branch.closed || branch.state === 'closed') {
    return { stage: 'canceled', at: branch.closed?.at ?? branch.updatedAt }
  }
  if (branch.merged || branch.state === 'merged') {
    return { stage: 'done', at: branch.merged?.at ?? branch.updatedAt }
  }
  const edited = branch.edited?.at ?? 0
  const round = branch.rounds.at(-1)
  if (round) {
    const reviews = branch.reviews.filter((review) => review.round === round.n)
    const sentBack = reviews.findLast((review) => review.verdict === 'changes')
    const latest = Math.max(round.at, edited, reviews.at(-1)?.at ?? 0)
    if (sentBack && sentBack.at >= round.at) return { stage: 'in-progress', at: latest }
    return { stage: 'in-review', at: latest }
  }
  return branch.edited ? { stage: 'in-progress', at: edited } : null
}

/**
 * A task's Board stage. With no branch, or a branch with no edits, it is the task's own status;
 * otherwise it follows the branch: edits In progress, a review round In review (back to In progress
 * when changes are asked for), merged Done, closed Canceled. A person's manual move holds until the
 * branch next really changes.
 */
export function taskStage(task: Pick<Task, 'status' | 'activity'>, branch: Branch | null): Stage {
  const own = STATUS_STAGE[task.status]
  const derived = branch ? branchStage(branch) : null
  if (!derived) return own
  const moved = task.activity.findLast((event) => event.kind === 'status')
  if (moved && moved.at > derived.at) return own
  return derived.stage
}

/** The newest verdict each person gave, of the reviews given on `round`. */
function newestVerdicts(reviews: readonly Review[], round: number): Review[] {
  const newest = new Map<string, Review>()
  for (const review of reviews) {
    if (review.round !== round || review.verdict === 'comment') continue
    const who = review.author.kind === 'agent' ? `agent:${review.author.runId}` : review.by
    const seen = newest.get(who)
    if (!seen || seen.at <= review.at) newest.set(who, review)
  }
  return [...newest.values()]
}

/**
 * Why `branch` cannot be merged by `author` now; empty when it can. An approval covers the round it
 * was given on, so a new round needs a new one; an agent never merges and its approval never counts.
 * Forevector (user, 2026-12-04: "Reviews"): a person may merge their own branch, `merger` being who
 * they are: their merging is the approval, so an agent's work on it lands only when they merge it.
 * Someone asking for changes still stops it.
 */
export function mergeBlocks(
  branch: Pick<Branch, 'state' | 'rounds' | 'reviews'> & Partial<Pick<Branch, 'createdBy'>>,
  author: BranchAuthor,
  unresolvedConflicts = 0,
  merger: string | null = null
): MergeBlock[] {
  const blocks: MergeBlock[] = []
  if (branch.state !== 'open') blocks.push('not-open')
  if (author.kind === 'agent') blocks.push('agent')
  const round = branch.rounds.at(-1)?.n ?? 0
  const verdicts = newestVerdicts(branch.reviews, round)
  if (verdicts.some((review) => review.verdict === 'changes')) blocks.push('changes-requested')
  const approved = verdicts.some(
    (review) => review.verdict === 'approve' && review.author.kind === 'person'
  )
  if (!approved && !ownBranch(branch, author, merger)) blocks.push('no-approval')
  if (unresolvedConflicts > 0) blocks.push('conflicts')
  return blocks
}

/** Whether `author` is the person who made `branch`, whose merging needs no one else's approval. */
export function ownBranch(
  branch: Partial<Pick<Branch, 'createdBy'>>,
  author: BranchAuthor,
  merger: string | null
): boolean {
  return author.kind === 'person' && merger !== null && branch.createdBy === merger
}

/** A branch name from a title: lowercase words joined by dashes, unique among `taken`. */
export function branchName(title: string, taken: Iterable<string> = []): string {
  const used = new Set(taken)
  const base =
    title
      .normalize('NFKD')
      .toLowerCase()
      .replaceAll(/[̀-ͯ]/gu, '')
      .replaceAll(/[^\p{Letter}\p{Number}]+/gu, '-')
      .replaceAll(/^-+|-+$/gu, '')
      .slice(0, BRANCH_NAME_MAX)
      .replace(/-+$/u, '') || 'branch'
  if (!used.has(base) && base !== MAIN_NAME) return base
  for (let n = 2; ; n++) {
    const name = `${base}-${n}`
    if (!used.has(name)) return name
  }
}
