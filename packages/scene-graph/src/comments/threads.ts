import type { SceneGraph } from '../graph'
import type { Color, Vector } from '../primitives'
import type {
  CommentImage,
  CommentReaction,
  CommentReply,
  CommentThread,
  SceneNode
} from '../types'

/** Who writes a comment: their name and, in a collaboration room, their color. */
export interface CommentAuthor {
  name: string
  color?: Color
  /** The agent writing, when one writes rather than the person. */
  agent?: string
}

/**
 * A new thread's or reply's ID: a UUID, so a server that keeps comments, as Cloud does, takes the
 * ID the editor chose and a retried request finds the comment it already made. Files from older
 * versions keep their own IDs.
 */
function newCommentId(): string {
  return crypto.randomUUID()
}

/** When a comment is written or changed, as stored: an ISO timestamp. */
export function commentTimestamp(): string {
  return new Date().toISOString()
}

/** Oldest first, the order threads and replies are shown and numbered in. */
export function byCreatedAt(a: { createdAt: string }, b: { createdAt: string }): number {
  return a.createdAt.localeCompare(b.createdAt)
}

/** A thread's replies, without the deleted ones kept as tombstones. */
export function liveReplies(thread: CommentThread): CommentReply[] {
  return thread.replies.filter((entry) => !entry.deleted)
}

/** Whether `author` started the thread or replied to it, as Figma's "Only your threads" counts. */
export function takesPartInThread(thread: CommentThread, author: string): boolean {
  return thread.author === author || liveReplies(thread).some((entry) => entry.author === author)
}

/** The thread with `id`, unless it is missing or deleted. */
export function findLiveCommentThread(
  threads: readonly CommentThread[],
  id: string
): CommentThread | undefined {
  return threads.find((thread) => thread.id === id && !thread.deleted)
}

/**
 * The layer a comment on `node` is kept on: its top-level layer, as Figma attaches comments, or
 * within a section the section's own child, as frames move about inside it.
 */
function commentLayer(graph: SceneGraph, node: SceneNode, pageId: string): SceneNode {
  const isSection = (id: string | null) => !!id && graph.getNode(id)?.type === 'SECTION'
  return (
    graph.closest(node.id, (layer) => layer.parentId === pageId || isSection(layer.parentId)) ??
    node
  )
}

/**
 * Where a pin at a canvas point is kept: on the top-level layer under it, or on `node`'s when
 * given, so it follows that layer; on the canvas when nothing is there.
 */
export function commentAnchor(graph: SceneGraph, pageId: string, at: Vector, node?: SceneNode) {
  const target = node ?? graph.hitTest(at.x, at.y, pageId)
  const layer = target ? commentLayer(graph, target, pageId) : null
  const abs = layer ? graph.getAbsolutePosition(layer.id) : null
  return {
    nodeId: layer?.id ?? null,
    nodeName: layer?.name ?? null,
    offsetX: abs ? at.x - abs.x : 0,
    offsetY: abs ? at.y - abs.y : 0,
    x: at.x,
    y: at.y
  }
}

/** Where a thread's pin is now: on its layer while that layer exists, else where it was left. */
export function commentPosition(graph: SceneGraph, thread: CommentThread): Vector {
  const node = thread.nodeId ? graph.getNode(thread.nodeId) : undefined
  if (!node) return { x: thread.x, y: thread.y }
  const abs = graph.getAbsolutePosition(node.id)
  return { x: abs.x + (thread.offsetX ?? 0), y: abs.y + (thread.offsetY ?? 0) }
}

/** A new thread pinned at a canvas point of a page. */
export function createCommentThread(
  graph: SceneGraph,
  options: {
    pageId: string
    at: Vector
    /** Pin it on this layer's top-level layer rather than on whatever is at `at`. */
    node?: SceneNode
    author: CommentAuthor
    text: string
    now: string
    /** Forevector: pictures attached to the comment, their bytes already among the images. */
    images?: readonly CommentImage[]
  }
): CommentThread {
  const { pageId, at, node, author, text, now, images } = options
  return withImages(images, {
    id: newCommentId(),
    pageId,
    pageName: graph.getNode(pageId)?.name,
    ...commentAnchor(graph, pageId, at, node),
    author: author.name,
    authorColor: author.color,
    ...(author.agent ? { agent: author.agent } : {}),
    text,
    createdAt: now,
    updatedAt: now,
    resolved: false,
    replies: []
  })
}

export function createCommentReply(
  author: CommentAuthor,
  text: string,
  now: string,
  /** Forevector: pictures attached to the reply, their bytes already among the images. */
  images?: readonly CommentImage[]
): CommentReply {
  return withImages(images, {
    id: newCommentId(),
    author: author.name,
    authorColor: author.color,
    ...(author.agent ? { agent: author.agent } : {}),
    text,
    createdAt: now
  })
}

/** Forevector: a comment or reply with the pictures attached to it; one without has no field. */
function withImages<T extends CommentThread | CommentReply>(
  images: readonly CommentImage[] | undefined,
  entry: T
): T {
  if (!images?.length) return entry
  return { ...entry, images: [...images] }
}

/** Forevector: how many pictures one comment or reply carries at most. */
export const MAX_COMMENT_IMAGES = 4

/**
 * Forevector: the images the threads' comments and replies show, deleted ones left out, so the
 * document keeps their bytes and a room carries them as it carries paint images.
 */
export function commentImageHashes(threads: readonly CommentThread[]): string[] {
  const hashes = new Set<string>()
  for (const thread of threads) {
    if (thread.deleted) continue
    for (const image of thread.images ?? []) hashes.add(image.hash)
    for (const entry of liveReplies(thread)) {
      for (const image of entry.images ?? []) hashes.add(image.hash)
    }
  }
  return [...hashes]
}

/** Forevector: the picture `hash` in the thread, on its first comment or a reply, if any. */
export function findCommentImage(thread: CommentThread, hash: string): CommentImage | undefined {
  return [thread.images ?? [], ...liveReplies(thread).map((entry) => entry.images ?? [])]
    .flat()
    .find((image) => image.hash === hash)
}

/** The threads with one changed and marked as edited at `now`, for merging with other copies. */
export function editCommentThread(
  threads: readonly CommentThread[],
  id: string,
  now: string,
  edit: (thread: CommentThread) => CommentThread
): CommentThread[] {
  return threads.map((thread) => (thread.id === id ? { ...edit(thread), updatedAt: now } : thread))
}

/** A reply ends up in the thread and reopens it, as answering a resolved comment does. */
export function replyToCommentThread(thread: CommentThread, reply: CommentReply): CommentThread {
  return { ...thread, resolved: false, resolvedAt: null, replies: [...thread.replies, reply] }
}

export function resolveCommentThread(
  thread: CommentThread,
  resolved: boolean,
  now: string
): CommentThread {
  return { ...thread, resolved, resolvedAt: resolved ? now : null }
}

/** Deleted threads and replies stay as tombstones, so a stale copy cannot bring them back. */
export function deleteCommentThread(thread: CommentThread): CommentThread {
  return { ...thread, deleted: true }
}

export function deleteCommentReply(thread: CommentThread, replyId: string): CommentThread {
  return {
    ...thread,
    replies: thread.replies.map((entry) =>
      entry.id === replyId ? { ...entry, deleted: true } : entry
    )
  }
}

/** Forevector: what may change in one message of a thread, its first comment or a reply. */
type CommentMessageChange = Partial<Pick<CommentReply, 'text' | 'editedAt' | 'reactions'>>

/**
 * Forevector: one message of a thread: its first comment, by the thread's own id, or a reply;
 * undefined when it is missing or deleted.
 */
export function findCommentMessage(
  thread: CommentThread,
  messageId: string
): CommentThread | CommentReply | undefined {
  if (messageId === thread.id) return thread.deleted ? undefined : thread
  return thread.replies.find((entry) => entry.id === messageId && !entry.deleted)
}

/** Forevector: the thread with one live message changed; the same thread when there is none. */
function changeCommentMessage(
  thread: CommentThread,
  messageId: string,
  change: (entry: CommentThread | CommentReply) => CommentMessageChange
): CommentThread {
  if (messageId === thread.id) return thread.deleted ? thread : { ...thread, ...change(thread) }
  const index = thread.replies.findIndex((entry) => entry.id === messageId && !entry.deleted)
  if (index === -1) return thread
  const replies = thread.replies.map((entry, at) =>
    at === index ? { ...entry, ...change(entry) } : entry
  )
  return { ...thread, replies }
}

/**
 * Forevector: the message's text as its author rewrote it at `now`. The edit is not marked in what
 * people see; `editedAt` only lets the latest edit win when copies merge.
 */
export function editMessage(
  thread: CommentThread,
  messageId: string,
  text: string,
  now: string
): CommentThread {
  return changeCommentMessage(thread, messageId, () => ({ text, editedAt: now }))
}

/** Forevector: the reactions to show: each emoji someone still reacts with, in the order given. */
export function shownReactions(
  reactions: readonly CommentReaction[] | undefined
): CommentReaction[] {
  return (reactions ?? []).filter((reaction) => reaction.by.length > 0)
}

/**
 * Forevector: a person's new mark on an emoji: `now`, or just after their last one when the clock
 * says otherwise, so the change always wins over what this copy already knew.
 */
function nextMark(now: string, previous: string | undefined): string {
  if (!previous || now > previous) return now
  const after = Date.parse(previous)
  return Number.isNaN(after) ? now : new Date(after + 1).toISOString()
}

function toggled(
  reactions: readonly CommentReaction[],
  emoji: string,
  me: string,
  now: string
): CommentReaction[] {
  const index = reactions.findIndex((reaction) => reaction.emoji === emoji)
  if (index === -1) return [...reactions, { emoji, by: [me], at: { [me]: now } }]
  const current = reactions[index]
  const by = current.by.includes(me)
    ? current.by.filter((name) => name !== me)
    : [...current.by, me]
  const next = { ...current, by, at: { ...current.at, [me]: nextMark(now, current.at?.[me]) } }
  return reactions.map((reaction, at) => (at === index ? next : reaction))
}

/**
 * Forevector: `me` reacts to a message with `emoji`, or takes the reaction back when they already
 * had it. Each person's last change is timed, and one who took it back stays listed under `at`,
 * so merging copies keeps both additions and removals.
 */
export function toggleReaction(
  thread: CommentThread,
  messageId: string,
  emoji: string,
  me: string,
  now: string
): CommentThread {
  return changeCommentMessage(thread, messageId, (entry) => ({
    reactions: toggled(entry.reactions ?? [], emoji, me, now)
  }))
}
