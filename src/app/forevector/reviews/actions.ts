/**
 * Forevector: asking for a review and deciding one, from the editor (user, 2026-12-04: "Reviews").
 * Both write the document's comments as the comments list does (`readComments` / `writeComments`),
 * so a review travels with the file and its room; deciding is a reply recording the decision, and
 * the last approval also keeps what the frames are now (`baseline.ts`).
 */
import type { CommentReviewer, CommentThread } from '@open-pencil/scene-graph'
import {
  approvalIsCurrent,
  approveReview,
  askReviewAgain,
  commentTimestamp,
  createCommentReply,
  createReviewThread,
  decideReview,
  openReview,
  readComments,
  retitleReview,
  reviewerFor,
  reviewState,
  writeComments,
  type CommentAuthor
} from '@open-pencil/scene-graph/comments'

import { roomForStore } from '@/app/collab/rooms'
import type { EditorStore } from '@/app/editor/session'

import { approvalOf } from './baseline'
import { canReview, meAsReviewer, myName } from './people'

/** Who writes on this tab: its person, in the colour the room shows them in. */
export function myAuthor(store: EditorStore): CommentAuthor {
  const color = roomForStore(store)?.identity.color
  return { name: myName(store), ...(color ? { color } : {}) }
}

/** Changes the document's comments, starting from what it holds now. */
export function changeComments(
  store: EditorStore,
  change: (threads: CommentThread[]) => CommentThread[]
): void {
  const current = readComments(store.graph)
  const next = change(current)
  if (next !== current) writeComments(store.graph, next)
}

/** Replaces one thread, by id. */
function changeThread(
  store: EditorStore,
  id: string,
  change: (thread: CommentThread) => CommentThread
): void {
  changeComments(store, (threads) =>
    mapThreads(threads, (thread) => (thread.id === id ? change(thread) : thread))
  )
}

/** `threads` with `change` made to each, the same list when it changed none. */
export function mapThreads(
  threads: CommentThread[],
  change: (thread: CommentThread) => CommentThread
): CommentThread[] {
  const next = threads.map(change)
  return next.some((thread, index) => thread !== threads[index]) ? next : threads
}

/**
 * A review with no start kept, as one an agent asked for through a tool, keeps what its frames
 * are now as its start, for its Changes tab and "New changes".
 */
export function withOpening(store: EditorStore, thread: CommentThread): CommentThread {
  if (!thread.review) return thread
  if (thread.review.opened) return thread
  const opened = approvalOf(store.graph, thread)
  return opened ? openReview(thread, opened) : thread
}

/**
 * Once every reviewer approved, keeps what the frames are now, for See changes; a review whose
 * approval is current already is left as it is.
 */
export function withCurrentApproval(store: EditorStore, thread: CommentThread): CommentThread {
  if (reviewState(thread)?.phase !== 'approved' || approvalIsCurrent(thread)) return thread
  const approval = approvalOf(store.graph, thread)
  return approval ? approveReview(thread, approval, approval.at) : thread
}

export interface ReviewRequest {
  readonly frameIds: readonly string[]
  readonly title?: string
  readonly note: string
  readonly reviewers: readonly CommentReviewer[]
  /** Who asks: this tab's person unless an agent asks. */
  readonly requester?: CommentReviewer
  readonly author?: CommentAuthor
}

/** Asks for a review of frames on the current page; returns the new thread's id. */
export function requestReview(store: EditorStore, request: ReviewRequest): string {
  const now = commentTimestamp()
  let id = ''
  changeComments(store, (threads) => {
    const thread = createReviewThread(store.graph, threads, {
      pageId: store.state.currentPageId,
      frameIds: request.frameIds,
      title: request.title,
      note: request.note.trim(),
      author: request.author ?? myAuthor(store),
      requester: request.requester ?? meAsReviewer(store),
      reviewers: request.reviewers,
      now
    })
    id = thread.id
    return [...threads, withOpening(store, thread)]
  })
  return id
}

/**
 * The person who asked asks again, after a change: a new round in which every reviewer looks
 * again, starting from the frames as they are now. Nothing happens for anyone else.
 */
export function askAgain(store: EditorStore, threadId: string): boolean {
  if (!canReview(store)) return false
  let asked = false
  changeThread(store, threadId, (thread) => {
    if (!thread.review || !isMine(store, thread.review.requester)) return thread
    asked = true
    return askReviewAgain(thread, {
      author: myAuthor(store),
      now: commentTimestamp(),
      opened: approvalOf(store.graph, thread)
    })
  })
  return asked
}

/** Whether `who` is this tab's person, or one of their agents. */
export function isMine(store: EditorStore, who: CommentReviewer): boolean {
  const me = myName(store)
  return who.kind === 'person' ? who.name === me : who.owner === me
}

/** The reviewer this tab's person is in a review, if they are one. */
export function myReviewerIn(store: EditorStore, thread: CommentThread): CommentReviewer | null {
  if (!thread.review) return null
  return reviewerFor(thread.review, { kind: 'person', name: myName(store) }) ?? null
}

/**
 * This tab's person approves or asks for changes, saying `text` first when they wrote something.
 * Nothing happens for someone who is not a reviewer or may only view.
 */
export function decide(
  store: EditorStore,
  threadId: string,
  kind: 'approved' | 'changes',
  text = ''
): boolean {
  if (!canReview(store)) return false
  let decided = false
  changeThread(store, threadId, (thread) => {
    const reviewer = myReviewerIn(store, thread)
    if (!reviewer) return thread
    decided = true
    const author = myAuthor(store)
    const said = text.trim()
    const replied = said
      ? {
          ...thread,
          replies: [...thread.replies, createCommentReply(author, said, commentTimestamp())]
        }
      : thread
    const next = decideReview(replied, {
      reviewer: reviewer.id,
      kind,
      author,
      now: commentTimestamp()
    })
    return withCurrentApproval(store, next)
  })
  return decided
}

/** Renames a review. */
export function retitle(store: EditorStore, threadId: string, title: string): void {
  changeThread(store, threadId, (thread) => retitleReview(thread, title, commentTimestamp()))
}
