/**
 * Forevector: where a branch's review stands and what the Review screen's header offers next
 * (plans: `diff.md`, Simplified for design), after Aura's `prWorkflow`; and the conversation the
 * right column reads: comments, reviews and round markers in the order they came.
 */
import type { Branch, Review, Round, Thread } from '@/app/forevector/versions/types'

/**
 * Where the branch stands, in the order a reader fixes things: a finished branch only reads, one
 * never sent for review is sent first, a conflict blocks before a review does, and changes made
 * since the last round are sent again before anyone merges.
 */
export type ReviewFlowState =
  | 'merged'
  | 'closed'
  | 'draft'
  | 'conflicts'
  | 'changes-requested'
  | 'changed-since-review'
  | 'review-required'
  | 'ready'

/** The header's next step, the one button drawn primary. */
export type ReviewAction = 'request-review' | 're-request' | 'approve' | 'merge'

export interface ReviewFlow {
  readonly state: ReviewFlowState
  readonly action: ReviewAction | null
}

export interface ReviewFlowInput {
  readonly branch: Pick<Branch, 'state' | 'rounds' | 'reviews' | 'edited' | 'createdBy' | 'author'>
  /** Who is looking: the work store's user. */
  readonly viewer: string
  /** Conflicts with main nobody resolved. */
  readonly conflicts: number
}

/** Whether the branch was edited after its latest round was asked for. */
export function changedSinceRound(branch: Pick<Branch, 'rounds' | 'edited'>): boolean {
  const round = branch.rounds.at(-1)
  return Boolean(round && branch.edited && branch.edited.at > round.at)
}

/**
 * Whether `viewer` reviews this branch: someone other than its author, or anyone when an agent
 * made it, since a person reviews every agent change.
 */
export function viewerMayApprove(
  branch: Pick<Branch, 'createdBy' | 'author'>,
  viewer: string
): boolean {
  if (!viewer) return false
  return branch.author.kind === 'agent' || viewer !== branch.createdBy
}

/** One key per reviewer: a person by their id, an agent run by its run. */
export function reviewerKey(review: Pick<Review, 'by' | 'author'>): string {
  return review.author.kind === 'agent' ? `agent:${review.author.runId}` : review.by
}

/** The newest approval or change request each reviewer gave on `round`. */
export function newestVerdicts(reviews: readonly Review[], round: number): Review[] {
  const newest = new Map<string, Review>()
  for (const review of reviews) {
    if (review.verdict === 'comment' || review.round !== round) continue
    const who = reviewerKey(review)
    const seen = newest.get(who)
    if (!seen || seen.at <= review.at) newest.set(who, review)
  }
  return [...newest.values()]
}

export function reviewFlow(input: ReviewFlowInput): ReviewFlow {
  const { branch } = input
  if (branch.state === 'merged') return { state: 'merged', action: null }
  if (branch.state === 'closed') return { state: 'closed', action: null }
  const round = branch.rounds.at(-1)
  if (!round) return { state: 'draft', action: 'request-review' }
  if (input.conflicts > 0) return { state: 'conflicts', action: null }
  if (changedSinceRound(branch)) return { state: 'changed-since-review', action: 're-request' }
  const verdicts = newestVerdicts(branch.reviews, round.n)
  if (verdicts.some((review) => review.verdict === 'changes')) {
    return { state: 'changes-requested', action: null }
  }
  const approved = verdicts.some(
    (review) => review.verdict === 'approve' && review.author.kind === 'person'
  )
  if (!approved) {
    return {
      state: 'review-required',
      action: viewerMayApprove(branch, input.viewer) ? 'approve' : null
    }
  }
  return { state: 'ready', action: 'merge' }
}

/** How a branch ended: merged into main, or closed. */
export interface BranchEnd {
  readonly state: 'merged' | 'closed'
  readonly by: string
  readonly at: number
}

/** One item of the conversation: a comment thread, a review, a round asked for, or the end. */
export type ConversationItem =
  | { readonly kind: 'thread'; readonly id: string; readonly at: number; readonly thread: Thread }
  | { readonly kind: 'review'; readonly id: string; readonly at: number; readonly review: Review }
  | { readonly kind: 'round'; readonly id: string; readonly at: number; readonly round: Round }
  | { readonly kind: 'end'; readonly id: string; readonly at: number; readonly end: BranchEnd }

/** How the branch ended, once it was merged or closed. */
export function branchEnd(branch: Pick<Branch, 'state' | 'merged' | 'closed'>): BranchEnd | null {
  if (branch.state === 'merged' && branch.merged) {
    return { state: 'merged', by: branch.merged.by, at: branch.merged.at }
  }
  if (branch.state === 'closed' && branch.closed) {
    return { state: 'closed', by: branch.closed.by, at: branch.closed.at }
  }
  return null
}

/** Every comment, review and round in the order they came, oldest first; how it ended last. */
export function conversation(
  branch: Pick<Branch, 'rounds' | 'reviews' | 'threads' | 'state' | 'merged' | 'closed'>
): ConversationItem[] {
  const items: ConversationItem[] = [
    ...branch.rounds.map((round) => ({
      kind: 'round' as const,
      id: `round:${round.n}`,
      at: round.at,
      round
    })),
    ...branch.reviews.map((review) => ({
      kind: 'review' as const,
      id: `review:${review.id}`,
      at: review.at,
      review
    })),
    ...branch.threads.map((thread) => ({
      kind: 'thread' as const,
      id: `thread:${thread.id}`,
      at: thread.comments[0]?.at ?? 0,
      thread
    }))
  ]
  const end = branchEnd(branch)
  const ordered = items.toSorted((a, b) => a.at - b.at)
  return end ? [...ordered, { kind: 'end', id: `end:${end.state}`, at: end.at, end }] : ordered
}
