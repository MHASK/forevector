/**
 * Comments on the canvas, as the editor keeps them (`CommentThread`) and shows them: a pin
 * at a point of the page, opened into its thread, replied to and resolved. They live in the
 * project's manifest, so they travel with the project to everyone who opens it. Each change is a
 * step to undo.
 */
import { shallowRef } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { useCollabIdentity } from '@/app/collab/identity'
import { dropUnsent } from '@/app/forevector/comments/discard'

import { currentPage, editManifest, pageId, project } from './state'

/** Where a new comment is being written, on the canvas; null when none is. */
export const commentDraft = shallowRef<Vector | null>(null)
/** The thread that is open. */
export const openThread = shallowRef<string | null>(null)

let nextId = 0

function newId(prefix: string): string {
  nextId += 1
  return `${prefix}-${Date.now().toString(36)}-${nextId}`
}

function author() {
  const identity = useCollabIdentity()
  return { author: identity.name.value, authorColor: identity.color }
}

/** The page's comments that still stand, oldest first. */
export function pageComments(): CommentThread[] {
  const page = currentPage.value?.id ?? pageId.value
  return (project.value?.manifest.comments ?? []).filter(
    (thread) => !thread.deleted && thread.pageId === page
  )
}

function findThread(id: string): CommentThread | undefined {
  return project.value?.manifest.comments?.find((thread) => thread.id === id)
}

/**
 * Starts a comment at a point of the canvas; a click elsewhere while one is open only closes it,
 * after asking when that would drop unsent text.
 */
export function placeComment(at: Vector): void {
  if (commentDraft.value || openThread.value) {
    dropUnsent(closeComment)
    return
  }
  commentDraft.value = { x: Math.round(at.x), y: Math.round(at.y) }
}

export function closeComment(): void {
  commentDraft.value = null
  openThread.value = null
}

/** Posts the comment being written, then opens its thread. */
export function postComment(text: string): void {
  const at = commentDraft.value
  const words = text.trim()
  if (!at || !words) return
  const now = new Date().toISOString()
  const thread: CommentThread = {
    id: newId('comment'),
    pageId: currentPage.value?.id ?? pageId.value,
    pageName: currentPage.value?.title,
    x: at.x,
    y: at.y,
    ...author(),
    text: words,
    createdAt: now,
    updatedAt: now,
    resolved: false,
    replies: []
  }
  editManifest((current) => {
    current.manifest.comments = [...(current.manifest.comments ?? []), thread]
  })
  commentDraft.value = null
  openThread.value = thread.id
}

function changeThread(id: string, change: (thread: CommentThread) => void): void {
  if (!findThread(id)) return
  editManifest(() => {
    const thread = findThread(id)
    if (!thread) return
    change(thread)
    thread.updatedAt = new Date().toISOString()
  })
}

export function replyToComment(id: string, text: string): void {
  const words = text.trim()
  if (!words) return
  changeThread(id, (thread) => {
    thread.replies = [
      ...thread.replies,
      { id: newId('reply'), ...author(), text: words, createdAt: new Date().toISOString() }
    ]
  })
}

export function resolveComment(id: string, resolved: boolean): void {
  changeThread(id, (thread) => {
    thread.resolved = resolved
    thread.resolvedAt = resolved ? new Date().toISOString() : null
  })
}

export function deleteReply(id: string, replyId: string): void {
  changeThread(id, (thread) => {
    thread.replies = thread.replies.map((reply) =>
      reply.id === replyId ? { ...reply, deleted: true } : reply
    )
  })
}

/** Deletes a thread, kept as a tombstone, as the editor keeps one. */
export function deleteComment(id: string): void {
  changeThread(id, (thread) => {
    thread.deleted = true
  })
  if (openThread.value === id) openThread.value = null
}
