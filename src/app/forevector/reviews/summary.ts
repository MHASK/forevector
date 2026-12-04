/**
 * Forevector: a file's reviews summed up for Home › Reviews (`./space.ts`), written to the file's
 * work space by whichever device has the file open, as its comments change. A summary carries
 * what Home's row shows and groups by: title, number, who asked, where each reviewer stands, how
 * many frames, and when it last changed.
 */
import type { CommentReviewer, CommentThread } from '@open-pencil/scene-graph'
import {
  commentThreadNumbers,
  isReviewThread,
  reviewState
} from '@open-pencil/scene-graph/comments'

import type { EditorStore } from '@/app/editor/session'
import { taskFileKey, taskSpaceOf } from '@/app/forevector/work/tasks/view/target'
import { useWorkStore } from '@/app/forevector/work/use'

import type { ReviewSummary } from './space'

type Party = ReviewSummary['requester']

/** Who a reviewer or requester is, as Home shows them: no field the review left out. */
function party(who: CommentReviewer): Party {
  const found: Party = { id: who.id, kind: who.kind, name: who.name }
  if (who.owner) found.owner = who.owner
  if (who.logo) found.logo = who.logo
  return found
}

/** Each live review of `threads` as Home lists it. */
export function reviewSummaries(
  threads: readonly CommentThread[],
  file: { key: string; name?: string }
): ReviewSummary[] {
  const numbers = commentThreadNumbers(threads)
  return threads.flatMap((thread) => {
    if (!isReviewThread(thread)) return []
    const state = reviewState(thread)
    if (!state) return []
    const { review } = thread
    const at = Date.parse(state.updatedAt)
    return [
      {
        fileKey: file.key,
        ...(file.name ? { fileName: file.name } : {}),
        threadId: thread.id,
        number: numbers.get(thread.id) ?? review.number,
        title: review.title,
        pageId: review.pageId,
        frames: review.frameIds.length,
        requester: party(review.requester),
        reviewers: state.reviewers.map((reviewer) => ({
          ...party(reviewer),
          status: reviewer.status
        })),
        phase: state.phase,
        updatedAt: Number.isFinite(at) ? at : 0
      }
    ]
  })
}

/** The last summaries each document published, so an unchanged list is not written again. */
const published = new WeakMap<EditorStore, string>()

/**
 * Writes `store`'s reviews to its file's space; a file with no reviews, never summed up, writes
 * nothing. A space this person only views is left as it is.
 */
export function publishReviewSummaries(
  store: EditorStore,
  threads: readonly CommentThread[]
): void {
  const work = useWorkStore()
  const snapshot = work.snapshot.value
  const key = taskFileKey(store)
  const space = taskSpaceOf(store, snapshot)
  if (snapshot.spaces.get(space)?.role === 'viewer') return
  const summaries = reviewSummaries(threads, { key, name: store.state.documentName })
  const signature = JSON.stringify([key, space, summaries])
  if (published.get(store) === signature) return
  const before = published.get(store)
  published.set(store, signature)
  if (summaries.length === 0 && before === undefined) return
  void work.publishReviews({ key, space }, summaries).catch(() => {
    published.delete(store)
  })
}
