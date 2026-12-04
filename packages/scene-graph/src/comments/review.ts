/**
 * Forevector: reviews, comment threads pinned to the frames they cover, with reviewers who approve
 * or ask for changes (user, 2026-12-04: "Reviews"). The thread's `review` part says what is
 * reviewed and by whom; each decision and each reopening is a reply carrying a `review` event, so
 * decisions made at once on two devices all stay when the copies merge (`merge.ts` keeps replies
 * from both). Where a review stands is read off those events:
 *
 * - a reviewer is waiting until they decide in the current round, then approved or changes;
 * - the review is approved once every reviewer approved in the current round;
 * - a reopening, when a covered frame changed after approval, starts a new round, so everyone is
 *   waiting again, and the review reads as reopened until it is approved again;
 * - the person who asked can ask again, after a reopening or a change before anyone approved: a
 *   new round too, and the review reads as in review again.
 *
 * A reopening's reply has an id of its own round, so two devices noticing the same change write
 * one reply between them.
 */
import type { SceneGraph } from '../graph'
import type {
  CommentReply,
  CommentReview,
  CommentReviewApproval,
  CommentReviewer,
  CommentReviewEvent,
  CommentReviewStatus,
  CommentThread,
  SceneNode
} from '../types'
import { commentThreadNumbers } from './list'
import { byCreatedAt, createCommentReply, createCommentThread, type CommentAuthor } from './threads'

/** Where a review stands. */
export type ReviewPhase = 'open' | 'approved' | 'reopened'

/** A reviewer with where they stand in the current round. */
export interface ReviewerState extends CommentReviewer {
  status: CommentReviewStatus
  /** When they decided in this round; null while waiting. */
  decidedAt: string | null
}

/** A reopening, as the thread records it. */
export interface ReviewReopening {
  at: string
  layers: number
  by: string
}

/** Where a review thread stands, read off its events. */
export interface ReviewState {
  phase: ReviewPhase
  /** How many times it reopened or was asked again: the current round. */
  round: number
  reviewers: ReviewerState[]
  approved: number
  total: number
  /** The last reopening, while the review has not been approved since. */
  reopened: ReviewReopening | null
  /** When it last changed: requested, decided or reopened. */
  updatedAt: string
}

/** A person's reviewer id: by account where known, else by name. */
export function personReviewerId(person: { name: string; userId?: string }): string {
  return `person:${person.userId ?? person.name}`
}

/** An agent's reviewer id: by its name and the person it works for. */
export function agentReviewerId(agent: { name: string; owner?: string }): string {
  return `agent:${agent.name}:${agent.owner ?? ''}`
}

/** Whether a thread is a review, not deleted. */
export function isReviewThread(
  thread: CommentThread
): thread is CommentThread & { review: CommentReview } {
  return thread.review !== undefined && !thread.deleted
}

/** The live replies that record review steps, oldest first. */
export function reviewEvents(
  thread: CommentThread
): (CommentReply & { review: CommentReviewEvent })[] {
  return thread.replies
    .filter((reply): reply is CommentReply & { review: CommentReviewEvent } => {
      return !reply.deleted && reply.review !== undefined
    })
    .toSorted(byCreatedAt)
}

function phaseOf(allApproved: boolean, reopened: ReviewReopening | null): ReviewPhase {
  if (allApproved) return 'approved'
  return reopened ? 'reopened' : 'open'
}

/** Where a review thread stands; null for a thread that is not a review. */
export function reviewState(thread: CommentThread): ReviewState | null {
  const review = thread.review
  if (!review) return null
  const events = reviewEvents(thread)
  let round = 0
  let reopened: ReviewReopening | null = null
  const decisions = new Map<string, { status: CommentReviewStatus; at: string }>()
  for (const event of events) {
    if (event.review.kind === 'asked') {
      round++
      decisions.clear()
      reopened = null
      continue
    }
    if (event.review.kind === 'reopened') {
      round++
      decisions.clear()
      reopened = {
        at: event.createdAt,
        layers: event.review.layers ?? 0,
        by: event.review.by ?? ''
      }
      continue
    }
    const reviewer = event.review.reviewer
    if (!reviewer) continue
    decisions.set(reviewer, { status: event.review.kind, at: event.createdAt })
  }
  const reviewers = review.reviewers.map((reviewer): ReviewerState => {
    const decision = decisions.get(reviewer.id)
    return { ...reviewer, status: decision?.status ?? 'waiting', decidedAt: decision?.at ?? null }
  })
  const approved = reviewers.filter((reviewer) => reviewer.status === 'approved').length
  const total = reviewers.length
  const allApproved = total > 0 && approved === total
  const last = events.at(-1)?.createdAt ?? ''
  const updatedAt = [review.requestedAt, last].reduce((a, b) => (b > a ? b : a), '')
  return {
    phase: phaseOf(allApproved, reopened),
    round,
    reviewers,
    approved,
    total,
    reopened: allApproved ? null : reopened,
    updatedAt
  }
}

/** A review's title by default: the covered frames' names, in the order they were chosen. */
export function reviewTitleOf(frames: readonly Pick<SceneNode, 'name'>[]): string {
  return frames.map((frame) => frame.name).join(', ')
}

/** The number the next thread of the document takes. */
export function nextThreadNumber(threads: readonly CommentThread[]): number {
  return commentThreadNumbers(threads).size + 1
}

/** The layer a review's pin sits on: the covered frame furthest right, at its top-right corner. */
function pinFrame(frames: readonly SceneNode[]): SceneNode | undefined {
  return frames.reduce<SceneNode | undefined>(
    (right, frame) => (!right || frame.x + frame.width > right.x + right.width ? frame : right),
    undefined
  )
}

/**
 * A new review of `frameIds` on `pageId`: a thread pinned at the top-right corner of the frame
 * furthest right, whose comment is the note.
 */
export function createReviewThread(
  graph: SceneGraph,
  threads: readonly CommentThread[],
  options: {
    pageId: string
    frameIds: readonly string[]
    title?: string
    note: string
    author: CommentAuthor
    requester: CommentReviewer
    reviewers: readonly CommentReviewer[]
    now: string
  }
): CommentThread {
  const frames = options.frameIds.flatMap((id) => graph.getNode(id) ?? [])
  const pin = pinFrame(frames)
  const at = pin ? graph.getAbsolutePosition(pin.id) : { x: 0, y: 0 }
  const thread = createCommentThread(graph, {
    pageId: options.pageId,
    at: { x: at.x + (pin?.width ?? 0), y: at.y },
    node: pin,
    author: options.author,
    text: options.note,
    now: options.now
  })
  const unique = new Map(options.reviewers.map((reviewer) => [reviewer.id, reviewer]))
  return {
    ...thread,
    review: {
      number: nextThreadNumber(threads),
      title: options.title?.trim() || reviewTitleOf(frames),
      pageId: options.pageId,
      frameIds: frames.map((frame) => frame.id),
      requester: options.requester,
      reviewers: [...unique.values()],
      requestedAt: options.now
    }
  }
}

/** A reviewer's decision: a reply recording it, with `text` as what they say, if anything. */
export function decideReview(
  thread: CommentThread,
  decision: { reviewer: string; kind: 'approved' | 'changes'; author: CommentAuthor; now: string }
): CommentThread {
  const reply = {
    ...createCommentReply(decision.author, '', decision.now),
    review: { kind: decision.kind, reviewer: decision.reviewer }
  }
  return { ...thread, updatedAt: decision.now, replies: [...thread.replies, reply] }
}

/** The id the reply reopening `thread` after round `round` takes, the same on every device. */
export function reopenReplyId(threadId: string, round: number): string {
  return `${threadId}:reopened:${round + 1}`
}

/**
 * Reopens an approved review because covered frames changed: a reply saying how many layers and
 * who, which starts the next round. The thread stops being resolved. A review not approved now
 * stays as it is.
 */
export function reopenReview(
  thread: CommentThread,
  change: { layers: number; by: string; author: CommentAuthor; now: string }
): CommentThread {
  const state = reviewState(thread)
  if (state?.phase !== 'approved') return thread
  const id = reopenReplyId(thread.id, state.round)
  if (thread.replies.some((reply) => reply.id === id)) return thread
  const reply: CommentReply = {
    ...createCommentReply(change.author, '', change.now),
    id,
    review: { kind: 'reopened', layers: change.layers, by: change.by }
  }
  return {
    ...thread,
    resolved: false,
    resolvedAt: null,
    updatedAt: change.now,
    replies: [...thread.replies, reply]
  }
}

/**
 * The person who asked asks again: a reply that starts a new round, everyone waiting, keeping
 * `opened` as what the frames are now. The thread stops being resolved.
 */
export function askReviewAgain(
  thread: CommentThread,
  ask: { author: CommentAuthor; now: string; opened?: CommentReviewApproval | null }
): CommentThread {
  if (!thread.review) return thread
  const reply: CommentReply = {
    ...createCommentReply(ask.author, '', ask.now),
    review: { kind: 'asked' }
  }
  const asked: CommentThread = {
    ...thread,
    resolved: false,
    resolvedAt: null,
    updatedAt: ask.now,
    replies: [...thread.replies, reply]
  }
  const round = reviewState(asked)?.round ?? 0
  return ask.opened && asked.review
    ? { ...asked, review: { ...asked.review, opened: { ...ask.opened, round } } }
    : asked
}

/** Keeps what the covered frames are as the review starts its round, for its Changes tab. */
export function openReview(thread: CommentThread, opened: CommentReviewApproval): CommentThread {
  if (!thread.review) return thread
  return { ...thread, review: { ...thread.review, opened } }
}

/** Whether the review's start is the one of its current round. */
export function openedIsCurrent(thread: CommentThread): boolean {
  const state = reviewState(thread)
  return !!state && thread.review?.opened?.round === state.round
}

/** Keeps what the covered frames were at approval, and resolves the thread. */
export function approveReview(
  thread: CommentThread,
  approval: CommentReviewApproval,
  now: string
): CommentThread {
  if (!thread.review) return thread
  return {
    ...thread,
    resolved: true,
    resolvedAt: now,
    updatedAt: now,
    review: { ...thread.review, approval }
  }
}

/** Renames a review. */
export function retitleReview(thread: CommentThread, title: string, now: string): CommentThread {
  if (!thread.review || !title.trim()) return thread
  return { ...thread, updatedAt: now, review: { ...thread.review, title: title.trim() } }
}

/** Whether the review's approval is the one for its current round. */
export function approvalIsCurrent(thread: CommentThread): boolean {
  const state = reviewState(thread)
  return !!state && thread.review?.approval?.round === state.round
}

/** The reviewer `who` is in a review, if they are one: a person by account or name. */
export function reviewerFor(
  review: CommentReview,
  who: { kind: 'person' | 'agent'; name: string; userId?: string; owner?: string }
): CommentReviewer | undefined {
  const id = who.kind === 'person' ? personReviewerId(who) : agentReviewerId(who)
  return (
    review.reviewers.find((reviewer) => reviewer.id === id) ??
    review.reviewers.find(
      (reviewer) =>
        reviewer.kind === who.kind &&
        reviewer.name === who.name &&
        (who.kind === 'person' || (reviewer.owner ?? '') === (who.owner ?? ''))
    )
  )
}
