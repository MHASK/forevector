import * as v from 'valibot'

import type { CommentImage, CommentReaction, CommentThread } from '../types'

// Lenient on purpose: other tools may write comments, so missing fields get defaults and one
// malformed thread is skipped instead of hiding every comment.
const commentAuthorColorSchema = v.fallback(
  v.optional(v.object({ r: v.number(), g: v.number(), b: v.number(), a: v.number() })),
  undefined
)

const commentImageSchema = v.object({
  hash: v.pipe(v.string(), v.minLength(1)),
  width: v.number(),
  height: v.number(),
  name: v.fallback(v.optional(v.string()), undefined)
})

/**
 * Forevector: the pictures of a comment; one that cannot be read is left out, and a list that
 * cannot be read reads as none.
 */
const commentImagesSchema = v.fallback(
  v.optional(
    v.pipe(
      v.array(v.unknown()),
      v.transform((items): CommentImage[] =>
        items.flatMap((item) => {
          const parsed = v.safeParse(commentImageSchema, item)
          return parsed.success ? [parsed.output] : []
        })
      )
    )
  ),
  undefined
)

const reviewerSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  kind: v.picklist(['person', 'agent']),
  name: v.string(),
  owner: v.fallback(v.optional(v.string()), undefined),
  userId: v.fallback(v.optional(v.string()), undefined),
  logo: v.fallback(v.optional(v.string()), undefined)
})

/** Forevector: a reply's review step; one that cannot be read reads as a plain reply. */
const reviewEventSchema = v.fallback(
  v.optional(
    v.object({
      kind: v.picklist(['approved', 'changes', 'reopened', 'asked']),
      reviewer: v.fallback(v.optional(v.string()), undefined),
      layers: v.fallback(v.optional(v.number()), undefined),
      by: v.fallback(v.optional(v.string()), undefined)
    })
  ),
  undefined
)

const reviewApprovalSchema = v.object({
  round: v.number(),
  at: v.string(),
  frames: v.array(v.object({ id: v.string(), key: v.string(), name: v.fallback(v.string(), '') })),
  snapshot: v.fallback(v.optional(v.string()), undefined)
})

/**
 * Forevector: what a review thread reviews; a part that cannot be read leaves a plain comment,
 * and reviewers that cannot be read are left out.
 */
const reviewSchema = v.fallback(
  v.optional(
    v.object({
      number: v.fallback(v.number(), 0),
      title: v.fallback(v.string(), ''),
      pageId: v.string(),
      frameIds: v.fallback(v.array(v.string()), []),
      requester: reviewerSchema,
      reviewers: v.fallback(
        v.pipe(
          v.array(v.unknown()),
          v.transform((items) =>
            items.flatMap((item) => {
              const parsed = v.safeParse(reviewerSchema, item)
              return parsed.success ? [parsed.output] : []
            })
          )
        ),
        []
      ),
      requestedAt: v.fallback(v.string(), ''),
      approval: v.fallback(v.optional(v.nullable(reviewApprovalSchema)), undefined),
      opened: v.fallback(v.optional(v.nullable(reviewApprovalSchema)), undefined)
    })
  ),
  undefined
)

const commentReactionSchema = v.object({
  emoji: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
  by: v.fallback(v.array(v.string()), []),
  at: v.fallback(v.optional(v.record(v.string(), v.string())), undefined)
})

/**
 * Forevector: the emoji people reacted to a comment or reply with; one that cannot be read is left
 * out, and a list that cannot be read reads as none.
 */
const commentReactionsSchema = v.fallback(
  v.optional(
    v.pipe(
      v.array(v.unknown()),
      v.transform((items): CommentReaction[] =>
        items.flatMap((item) => {
          const parsed = v.safeParse(commentReactionSchema, item)
          return parsed.success ? [parsed.output] : []
        })
      )
    )
  ),
  undefined
)

/** What a comment and each reply say, who wrote them and when, and whether they were deleted. */
const commentEntry = {
  author: v.fallback(v.string(), ''),
  authorColor: commentAuthorColorSchema,
  agent: v.fallback(v.optional(v.string()), undefined),
  text: v.fallback(v.string(), ''),
  images: commentImagesSchema,
  // Forevector: when the text was last edited, and the reactions to it.
  editedAt: v.fallback(v.optional(v.string()), undefined),
  reactions: commentReactionsSchema,
  createdAt: v.fallback(v.string(), ''),
  deleted: v.optional(v.boolean())
}

const commentReplySchema = v.object({ id: v.string(), ...commentEntry, review: reviewEventSchema })

const commentThreadSchema = v.object({
  id: v.string(),
  pageId: v.string(),
  pageName: v.optional(v.string()),
  nodeId: v.optional(v.nullable(v.string())),
  nodeName: v.optional(v.nullable(v.string())),
  offsetX: v.optional(v.number()),
  offsetY: v.optional(v.number()),
  x: v.fallback(v.number(), 0),
  y: v.fallback(v.number(), 0),
  ...commentEntry,
  updatedAt: v.fallback(v.string(), ''),
  resolved: v.fallback(v.boolean(), false),
  resolvedAt: v.optional(v.nullable(v.string())),
  review: reviewSchema,
  replies: v.fallback(v.array(commentReplySchema), [])
})

/** A list of comment threads as files and rooms hold them; threads that cannot be read are left out. */
export const commentThreadsSchema: v.GenericSchema<unknown, CommentThread[]> = v.pipe(
  v.array(v.unknown()),
  v.transform((items) =>
    items.flatMap((item) => {
      const parsed = v.safeParse(commentThreadSchema, item)
      if (!parsed.success) return []
      const thread = parsed.output
      return [{ ...thread, updatedAt: thread.updatedAt || thread.createdAt }]
    })
  )
)
