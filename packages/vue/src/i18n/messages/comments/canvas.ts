import { count } from '@nanostores/i18n'

/**
 * Forevector: copy for comments on the canvas in the measured reference's wording
 * (plans/figma-comments-spec.md §1.1, §1.5, §1.6): the new comment's field, the thread card's
 * header buttons, a pin's preview, "Discard changes?", and the ⇧C toast.
 */
export const commentsCanvasMessageDefaults = {
  leaveComment: 'Leave a comment',
  markResolved: 'Mark as resolved',
  markUnresolved: 'Mark as unresolved',
  threadActions: 'Comment thread actions',
  closeComment: 'Close comment',
  replies: count({ one: '{count} reply', many: '{count} replies' }),
  discardTitle: 'Discard changes?',
  discardText: 'You have unsaved changes in this comment. Do you want to discard them?',
  keepEditing: 'Keep editing',
  discard: 'Discard',
  commentsHidden: 'Comments hidden',
  commentsShown: 'Comments shown'
} as const
