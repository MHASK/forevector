/**
 * Forevector: reviews as Home lists them, summed up in a work space's Yjs document beside its
 * files, so Home › Reviews needs no file opened. The review itself stays a comment thread in its
 * file (`./actions.ts`); whichever device has the file open writes its summary to the file's
 * space, the project's for a team file and the device's own for any other, and the space carries
 * it to the project's members as it carries file records.
 *
 * ```
 * reviews   Y.Map<"<fileKey>\n<threadId>", ReviewSummary>     plain values
 * ```
 */
import * as v from 'valibot'
import type * as Y from 'yjs'

/** The space's root for review summaries. */
export const REVIEWS_ROOT = 'reviews'

const reviewerSummarySchema = v.object({
  id: v.string(),
  kind: v.picklist(['person', 'agent']),
  name: v.string(),
  owner: v.optional(v.string()),
  logo: v.optional(v.string()),
  status: v.picklist(['waiting', 'approved', 'changes'])
})

/** One review as Home lists it. */
const reviewSummarySchema = v.object({
  fileKey: v.string(),
  /** The file's name when the summary was written, for Home before it lists the file. */
  fileName: v.optional(v.string()),
  threadId: v.string(),
  number: v.number(),
  title: v.string(),
  pageId: v.string(),
  /** How many frames it covers, for the row's picture of them. */
  frames: v.number(),
  requester: v.object({
    id: v.string(),
    kind: v.picklist(['person', 'agent']),
    name: v.string(),
    owner: v.optional(v.string()),
    logo: v.optional(v.string())
  }),
  reviewers: v.array(reviewerSummarySchema),
  phase: v.picklist(['open', 'approved', 'reopened']),
  /** The thread is deleted: the summary stays as a tombstone so an older copy cannot bring it back. */
  deleted: v.optional(v.boolean()),
  /** When the review last changed, ms since the epoch. */
  updatedAt: v.number()
})

export type ReviewSummary = v.InferOutput<typeof reviewSummarySchema>

const SEPARATOR = '\n'

/** The key a review's summary is kept under. */
export function reviewSummaryKey(fileKey: string, threadId: string): string {
  return `${fileKey}${SEPARATOR}${threadId}`
}

export function reviewsRoot(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(REVIEWS_ROOT)
}

/** Every review summary the space holds that reads, by key. */
export function readReviewSummaries(doc: Y.Doc): Map<string, ReviewSummary> {
  const summaries = new Map<string, ReviewSummary>()
  for (const [key, value] of reviewsRoot(doc)) {
    const parsed = v.safeParse(reviewSummarySchema, value)
    if (parsed.success) summaries.set(key, parsed.output)
  }
  return summaries
}

/**
 * Writes a file's review summaries: each that differs from what the space holds, and a tombstone
 * for one the file no longer has. Run inside the space's transaction.
 */
export function writeReviewSummaries(
  doc: Y.Doc,
  fileKey: string,
  summaries: readonly ReviewSummary[]
): boolean {
  const root = reviewsRoot(doc)
  const held = readReviewSummaries(doc)
  const next = new Map(
    summaries.map((summary) => [reviewSummaryKey(fileKey, summary.threadId), summary])
  )
  let changed = false
  for (const [key, summary] of next) {
    const current = held.get(key)
    if (current && JSON.stringify(current) === JSON.stringify(summary)) continue
    root.set(key, summary)
    changed = true
  }
  for (const [key, summary] of held) {
    if (summary.fileKey !== fileKey || next.has(key) || summary.deleted) continue
    root.set(key, { ...summary, deleted: true, updatedAt: Date.now() })
    changed = true
  }
  return changed
}

/** Whether a transaction changed the space's review summaries. */
export function changedReviews(doc: Y.Doc, transaction: Y.Transaction): boolean {
  const root: unknown = reviewsRoot(doc)
  for (const type of transaction.changed.keys()) {
    const changed: unknown = type
    if (changed === root) return true
  }
  return false
}
