import { computed, ref, type WritableComputedRef } from 'vue'

import { messageStores } from '@open-pencil/vue/i18n'

import {
  appPreferences,
  updateCommentPreferences,
  type CommentPreferences
} from '@/app/settings/preferences/store'
import { toast } from '@/app/shell/ui'

/** How long the resolve toast offers Undo, as Paper's stays about four seconds. */
const RESOLVED_TOAST_MS = 4000

/** A comment preference the list and menus read and change in place. */
function preference<K extends keyof CommentPreferences>(
  key: K
): WritableComputedRef<CommentPreferences[K]> {
  return computed({
    get: () => appPreferences.value.comments[key],
    set: (value) => updateCommentPreferences({ [key]: value })
  })
}

/**
 * The comments list's search, filters and order: Paper's sort menu, author and page selects
 * ('' is "Anyone" and "Any page") and Show resolved, which the app remembers, and the search,
 * which it does not.
 */
export function commentListState() {
  return {
    listQuery: ref(''),
    listShowResolved: preference('showResolved'),
    listAuthor: preference('author'),
    listPage: preference('page'),
    listSort: preference('sort')
  }
}

/**
 * Paper's toast for a resolved thread, "Comment resolved", or "Review closed" for a review its
 * requester closes, with Undo, which reopens it at once: comments are never undo steps.
 */
export function announceResolved(review: boolean, undo: () => void) {
  const text = messageStores['comments/panel'].get()
  toast.info(review ? text.reviewClosed : text.commentResolved, {
    label: text.undo,
    duration: RESOLVED_TOAST_MS,
    run: (toastId) => {
      toast.remove(toastId)
      undo()
    }
  })
}
