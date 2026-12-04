import { uniq } from 'es-toolkit'

import type { CommentReaction, CommentReply, CommentThread } from '../types'
import { byCreatedAt } from './threads'

/** Forevector: where one person stands on one emoji in one copy: reacting or not, and since when. */
type ReactionMark = { on: boolean; at: string }

/** Forevector: each person one copy knows about for an emoji, with where they stand. */
function reactionMarks(reaction: CommentReaction | undefined): Map<string, ReactionMark> {
  const marks = new Map<string, ReactionMark>()
  if (!reaction) return marks
  for (const [name, at] of Object.entries(reaction.at ?? {})) marks.set(name, { on: false, at })
  for (const name of reaction.by) marks.set(name, { on: true, at: reaction.at?.[name] ?? '' })
  return marks
}

/** Forevector: the later of two marks; at the same time, reacting wins, as joining copies does. */
function laterMark(
  first: ReactionMark | undefined,
  second: ReactionMark | undefined
): ReactionMark | undefined {
  if (!first) return second
  if (!second) return first
  if (first.at !== second.at) return first.at > second.at ? first : second
  return first.on || !second.on ? first : second
}

/**
 * Forevector: two copies of a message's reactions as one. Each person's last change to each emoji
 * wins, so a reaction added in one copy and another taken back in the other both hold; emoji keep
 * the first copy's order, then the second's new ones.
 */
export function mergeReactions(
  first: readonly CommentReaction[] | undefined,
  second: readonly CommentReaction[] | undefined
): CommentReaction[] | undefined {
  if (!first && !second) return undefined
  const all = [...(first ?? []), ...(second ?? [])]
  const emoji = uniq(all.map((reaction) => reaction.emoji))
  return emoji.map((each) => {
    const mine = reactionMarks(first?.find((reaction) => reaction.emoji === each))
    const theirs = reactionMarks(second?.find((reaction) => reaction.emoji === each))
    const by: string[] = []
    const at: Record<string, string> = {}
    for (const name of new Set([...mine.keys(), ...theirs.keys()])) {
      const mark = laterMark(mine.get(name), theirs.get(name))
      if (mark?.on) by.push(name)
      if (mark?.at) at[name] = mark.at
    }
    return Object.keys(at).length > 0 ? { emoji: each, by, at } : { emoji: each, by }
  })
}

/** Forevector: whether `local` holds a reaction change `remote` has not seen. */
function hasNewerReactions(
  local: readonly CommentReaction[] | undefined,
  remote: readonly CommentReaction[] | undefined
): boolean {
  return (local ?? []).some((reaction) => {
    const theirs = reactionMarks(remote?.find((other) => other.emoji === reaction.emoji))
    return [...reactionMarks(reaction)].some(([name, mark]) => {
      const other = theirs.get(name)
      if (!other) return true
      return laterMark(mark, other) === mark && (mark.on !== other.on || mark.at !== other.at)
    })
  })
}

type CommentMessage = Pick<CommentReply, 'text' | 'editedAt' | 'reactions'>

/**
 * Forevector: `base` with the text of whichever copy was edited last (`preferred`'s when neither
 * was edited later) and the reactions of both.
 */
function withMergedMessage<T extends CommentMessage>(
  base: T,
  preferred: CommentMessage,
  other: CommentMessage
): T {
  const edited = (other.editedAt ?? '') > (preferred.editedAt ?? '') ? other : preferred
  const next: T = { ...base, text: edited.text }
  if (edited.editedAt) next.editedAt = edited.editedAt
  else delete next.editedAt
  const reactions = mergeReactions(preferred.reactions, other.reactions)
  if (reactions) next.reactions = reactions
  else delete next.reactions
  return next
}

/** Forevector: whether `local` holds a later edit of a message, or a reaction change, than `remote`. */
function hasNewerMessage(local: CommentMessage, remote: CommentMessage): boolean {
  return (
    (local.editedAt ?? '') > (remote.editedAt ?? '') ||
    hasNewerReactions(local.reactions, remote.reactions)
  )
}

function mergeReplies(first: CommentReply[], second: CommentReply[]): CommentReply[] {
  const byId = new Map<string, CommentReply>()
  for (const reply of [...first, ...second]) {
    const existing = byId.get(reply.id)
    // A deletion is never undone by an older copy of the same reply.
    byId.set(
      reply.id,
      existing
        ? withMergedMessage(
            { ...existing, ...reply, deleted: existing.deleted || reply.deleted },
            reply,
            existing
          )
        : reply
    )
  }
  return [...byId.values()].sort(byCreatedAt)
}

/**
 * Two copies of a document's comments become one. Nothing is lost: threads and replies are
 * joined by id, and for a thread both copies changed, the newer edit wins while replies from
 * both are kept. Deleted threads and replies stay deleted. Forevector: a message's text is the
 * one edited last, and reactions merge person by person.
 */
export function mergeCommentThreads(
  local: readonly CommentThread[],
  remote: readonly CommentThread[]
): CommentThread[] {
  const byId = new Map<string, CommentThread>()
  for (const thread of remote) byId.set(thread.id, thread)
  for (const thread of local) {
    const other = byId.get(thread.id)
    if (!other) {
      byId.set(thread.id, thread)
      continue
    }
    const newer = thread.updatedAt >= other.updatedAt ? thread : other
    const older = newer === thread ? other : thread
    byId.set(
      thread.id,
      withMergedMessage(
        {
          ...newer,
          deleted: thread.deleted || other.deleted,
          replies: mergeReplies(other.replies, thread.replies)
        },
        newer,
        older
      )
    )
  }
  return [...byId.values()].sort(byCreatedAt)
}

/**
 * Whether `local` holds anything `remote` lacks: a thread or reply it does not have, a newer edit,
 * or a deletion. Merging is then needed; otherwise `remote` already says everything. Forevector:
 * also a later edit of a message's text, or a reaction change, which do not need a newer thread.
 */
export function hasNewerComments(
  local: readonly CommentThread[],
  remote: readonly CommentThread[]
): boolean {
  const remoteById = new Map(remote.map((thread) => [thread.id, thread]))
  return local.some((thread) => {
    const other = remoteById.get(thread.id)
    if (!other) return true
    if (thread.updatedAt > other.updatedAt || (thread.deleted && !other.deleted)) return true
    if (hasNewerMessage(thread, other)) return true
    const replies = new Map(other.replies.map((entry) => [entry.id, entry]))
    return thread.replies.some((entry) => {
      const known = replies.get(entry.id)
      return !known || (!!entry.deleted && !known.deleted) || hasNewerMessage(entry, known)
    })
  })
}
