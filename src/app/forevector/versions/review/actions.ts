/**
 * Forevector: what the Review screen writes, in Aura's order of a pull request's life
 * (`pr/PrApprovalBar.tsx`, `PrReviewDialog`, `PrMergeDialog`, the comment box and the thread
 * cards): a verdict on the latest round, a comment, a comment pinned to a screen, a reply, a
 * comment resolved, a round asked for, the merge. Records go through the work store; what touches
 * a document goes through the screen's source.
 */
import type { MergeSelection } from '@/app/forevector/versions/engine/types'
import type { MergeOutcome } from '@/app/forevector/versions/lifecycle'
import type { ThreadAnchor } from '@/app/forevector/versions/types'

import type { ReviewSession } from './session'

function note(text: string | null | undefined): string | null {
  const trimmed = text?.trim() ?? ''
  return trimmed ? trimmed : null
}

export function reviewActions(session: Pick<ReviewSession, 'branch' | 'source' | 'work'>) {
  const { source, work } = session

  function branchId(): string {
    const branch = session.branch.value
    if (!branch) throw new Error('The branch isn’t on this device')
    return branch.id
  }

  return {
    approve: (text?: string | null) =>
      work.addReview(branchId(), { verdict: 'approve', note: note(text) }),

    requestChanges: (text: string) =>
      work.addReview(branchId(), { verdict: 'changes', note: note(text) }),

    /** A comment on the whole branch, from the conversation's comment box. */
    comment: (text: string) => work.addReview(branchId(), { verdict: 'comment', note: note(text) }),

    requestReview: (text?: string | null) => source.requestReview(branchId(), note(text)),

    startThread: (anchor: ThreadAnchor, body: string) =>
      work.addThread(branchId(), { anchor, body: body.trim() }),

    reply: (thread: string, body: string) =>
      work.addComment(branchId(), thread, { body: body.trim() }),

    resolve: (thread: string, resolved: boolean) =>
      work.resolveThread(branchId(), thread, resolved),

    merge: (pick: MergeSelection): Promise<MergeOutcome> => source.merge(branchId(), pick)
  }
}

export type ReviewActions = ReturnType<typeof reviewActions>
