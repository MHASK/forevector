/**
 * Forevector: which branch the Review screen shows (plans: `diff.md`, Simplified for design). The
 * screen lies over the whole window, as Aura's pull request view does, and anything that names a
 * branch opens it: the file header's branch menu, a task's detail, a Board card. Escape closes it
 * and leaves the window as it was, on the file.
 */
import { shallowRef } from 'vue'

import type { BranchId, ThreadId } from '@/app/forevector/versions/types'

/** What the screen shows: a branch, and optionally a screen or a comment to land on. */
export interface ReviewTarget {
  readonly branchId: BranchId
  /** A screen (top-level frame) to open in the centre. */
  readonly frameId: string | null
  /** A comment thread to open in the conversation. */
  readonly threadId: ThreadId | null
}

export interface OpenReviewOptions {
  readonly frameId?: string | null
  readonly threadId?: ThreadId | null
}

const target = shallowRef<ReviewTarget | null>(null)

/** The screen's target while it is open, null while closed. Read it in a computed. */
export const reviewTarget = target

/** Opens the Review screen on `branchId`. */
export function openReview(branchId: BranchId, options: OpenReviewOptions = {}): void {
  target.value = {
    branchId,
    frameId: options.frameId ?? null,
    threadId: options.threadId ?? null
  }
}

/** Closes the Review screen. */
export function closeReview(): void {
  target.value = null
}
