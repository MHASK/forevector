import { count } from '@nanostores/i18n'

/**
 * Forevector: copy for the comments sidebar in Paper's words (spec `figma-comments-spec.md` §1.2):
 * its two control rows (Search, the sort menu, the author and page selects, the Show resolved
 * toggle), a row's buttons and its replies line, the thread menu shared by a row and a card, the
 * empty states, comments' long relative times, and the resolve toast with its Undo.
 */
export const commentsPanelMessageDefaults = {
  search: 'Search',
  clearSearch: 'Clear search',
  sort: 'Sort comments',
  newestFirst: 'Newest first',
  oldestFirst: 'Oldest first',
  byPage: 'By page',
  author: 'Author',
  anyone: 'Anyone',
  page: 'Page',
  anyPage: 'Any page',
  showResolved: 'Show resolved comments',
  markResolved: 'Mark as resolved',
  markUnresolved: 'Mark as unresolved',
  threadActions: 'Comment thread actions',
  markUnread: 'Mark as unread',
  copyLink: 'Copy link',
  deleteComment: 'Delete comment',
  askAgain: 'Ask again',
  closeReview: 'Close review',
  linkUnavailable: 'Save this file to a project to copy a link to its comments.',
  empty: 'Click anywhere on the canvas to place a new comment',
  noMatches: 'No comments match your filters',
  replies: count({ one: '{count} reply', many: '{count} replies' }),
  justNow: 'just now',
  commentResolved: 'Comment resolved',
  reviewClosed: 'Review closed',
  undo: 'Undo',
  /** A review's replies line once every reviewer approved. */
  approved: 'Approved'
}
