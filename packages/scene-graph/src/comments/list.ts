import { uniq } from 'es-toolkit'

import type { CommentThread } from '../types'
import { byCreatedAt, liveReplies, takesPartInThread } from './threads'

// Forevector: Paper's sort menu, Newest first, Oldest first and By page (page order, then
// oldest first, with no group headers).
export const COMMENT_SORTS = ['newest', 'oldest', 'page'] as const
export type CommentSort = (typeof COMMENT_SORTS)[number]

/**
 * Forevector: the comments list's search and Paper's two control rows: the sort, the author
 * select ("Anyone"), the page select ("Any page") and the Show resolved toggle.
 */
export interface CommentListOptions {
  query: string
  showResolved: boolean
  /** Only threads this person started or replied to; null for anyone. */
  author: string | null
  /** Only threads on this page; null for any page. */
  pageId: string | null
  sort: CommentSort
  /** The document's pages in their order, which the `page` sort follows. */
  pageOrder?: readonly string[]
}

function matches(thread: CommentThread, query: string): boolean {
  const words = [thread.text, thread.author, thread.nodeName ?? '', thread.pageName ?? '']
  // Forevector: a review is found by its title too.
  if (thread.review) words.push(thread.review.title)
  for (const entry of liveReplies(thread)) words.push(entry.text, entry.author)
  return words.some((word) => word.toLocaleLowerCase().includes(query))
}

/**
 * Each thread's number, counted in the order threads were started, as Figma numbers them in its
 * list. Deleted threads keep their place so the numbers people refer to do not shift.
 */
export function commentThreadNumbers(threads: readonly CommentThread[]): Map<string, number> {
  const started = threads.toSorted(byCreatedAt)
  return new Map(started.map((thread, index) => [thread.id, index + 1]))
}

/**
 * Forevector: everyone who wrote in the document's threads, by name, for the author select: the
 * people its filter can pick, since it keeps the threads a person started or replied to.
 */
export function commentListAuthors(threads: readonly CommentThread[]): string[] {
  const names = threads.flatMap((thread) =>
    thread.deleted ? [] : [thread.author, ...liveReplies(thread).map((entry) => entry.author)]
  )
  return uniq(names.filter((name) => name !== '')).toSorted((a, b) => a.localeCompare(b))
}

/**
 * Forevector: a comment's text for its row in the list, without its Markdown, keeping its line
 * breaks, as Paper's rows show a message (a run of blank lines reads as one break).
 */
export function commentListText(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/gu, '$1')
    .replace(/(\*\*|~~|\*|~)(\S(?:.*?\S)?)\1/gu, '$2')
    .replace(/^[ \t]*(?:\d+\.|[-*])[ \t]+/gmu, '')
    .replace(/[ \t]*\n\s*\n[ \t]*/gu, '\n')
    .replace(/[ \t]*\n[ \t]*/gu, '\n')
    .trim()
}

/** The threads the comments list shows for its search, filters and order. */
export function listCommentThreads(
  threads: readonly CommentThread[],
  options: CommentListOptions
): CommentThread[] {
  const query = options.query.trim().toLocaleLowerCase()
  const author = options.author?.trim() || null
  const listed = threads.filter(
    (thread) =>
      !thread.deleted &&
      (options.showResolved || !thread.resolved) &&
      (options.pageId === null || thread.pageId === options.pageId) &&
      (author === null || takesPartInThread(thread, author)) &&
      (query === '' || matches(thread, query))
  )
  // Ordered by when each thread was started, as Figma's "Sort by date" is.
  if (options.sort !== 'page') {
    const direction = options.sort === 'newest' ? -1 : 1
    return listed.sort((a, b) => direction * byCreatedAt(a, b))
  }
  // Forevector: Paper's By page: the pages in their order, a page's threads oldest first; a
  // thread whose page is gone comes last.
  const order = new Map((options.pageOrder ?? []).map((id, index) => [id, index]))
  const place = (thread: CommentThread) => order.get(thread.pageId) ?? order.size
  return listed.sort((a, b) => place(a) - place(b) || byCreatedAt(a, b))
}
