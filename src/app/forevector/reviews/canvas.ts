/**
 * Forevector: what the editor holds open of reviews, per document (user, 2026-12-04: "Reviews"):
 * the request popover and the frames it asks about, the review pin under the pointer, whose frames
 * are outlined while it is, and the review whose See changes is open. Keyed by the document's
 * state, which the shell's active-tab store and a tab's own store share, so the canvas menu, the
 * comment pins and the canvas overlay meet (as `handoff/compare.ts` keys its dialog).
 */
import { shallowRef, type ShallowRef } from 'vue'

import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

import type { EditorStore } from '@/app/editor/session'

import { canReview } from './people'
import { reviewFrameIds, withReviewRequest } from './view'

export interface ReviewRequestTarget {
  readonly frameIds: readonly string[]
}

export interface ReviewCanvas {
  /** The frames the request popover asks a review of, while it is open. */
  readonly request: ShallowRef<ReviewRequestTarget | null>
  /** The review thread whose pin is under the pointer. */
  readonly hovered: ShallowRef<string | null>
  /** The review thread whose See changes is open. */
  readonly changes: ShallowRef<string | null>
}

const canvases = new WeakMap<object, ReviewCanvas>()

export function reviewCanvas(store: Pick<EditorStore, 'state'>): ReviewCanvas {
  let canvas = canvases.get(store.state)
  if (!canvas) {
    canvas = {
      request: shallowRef<ReviewRequestTarget | null>(null),
      hovered: shallowRef<string | null>(null),
      changes: shallowRef<string | null>(null)
    }
    canvases.set(store.state, canvas)
  }
  return canvas
}

/** Opens the request popover for the frames `ids` resolve to; false when none is a frame. */
export function openReviewRequest(store: EditorStore, ids: Iterable<string>): boolean {
  const frameIds = reviewFrameIds(store.graph, ids)
  if (frameIds.length === 0) return false
  reviewCanvas(store).request.value = { frameIds }
  return true
}

/**
 * The canvas or layer menu with Request review… after Select layer, for a selection: offered
 * while the selection is in a top-level frame and this person may comment.
 */
export function withRequestReviewEntry(
  store: EditorStore,
  entries: readonly MenuEntry[],
  selectedIds: Iterable<string>,
  label: string
): MenuEntry[] {
  const ids = [...selectedIds]
  if (ids.length === 0) return [...entries]
  const frames = reviewFrameIds(store.graph, ids)
  return withReviewRequest(entries, {
    label,
    testId: 'context-request-review',
    disabled: frames.length === 0 || !canReview(store),
    action: () => {
      // The menu hands focus back to the canvas as it closes; the popover opens after that.
      setTimeout(() => openReviewRequest(store, ids), 0)
    }
  })
}

/** Marks the review whose pin the pointer is over, so its frames are outlined; null on leaving. */
export function hoverReviewPin(
  store: Pick<EditorStore, 'state'>,
  thread: { id: string; review?: unknown } | null
): void {
  reviewCanvas(store).hovered.value = thread?.review ? thread.id : null
}
