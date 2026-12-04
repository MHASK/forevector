/**
 * Forevector: what a person may do with one message of a comment thread, its first comment or a
 * reply (user, 2026-12-04: comment-mode parity): react to it with an emoji, rewrite their own,
 * and delete it. The thread must be one of the document the comment UI follows (`useComments`),
 * so a card showing comments from elsewhere offers none of it.
 *
 * - Reacting and editing write the document's comments as the comments list does, so they travel
 *   with the file and its room and merge person by person (`scene-graph/comments/merge.ts`).
 *   Where a server keeps the comments, as Cloud does, reactions are not offered: its copy has none.
 * - Only a message's author edits it: someone the room shows by the same name, and never an
 *   agent's words. Deleting stays as it was: anyone where the file keeps comments, as the server
 *   allows elsewhere; a thread's first comment asks first, as deleting the thread does.
 * - An edit bumps the thread, as any change of what it says does; a reaction leaves it as it is,
 *   so reacting never makes a thread new to anyone.
 */
import { createGlobalState } from '@vueuse/core'
import { computed } from 'vue'

import type { CommentReaction, CommentThread } from '@open-pencil/scene-graph'
import {
  commentTimestamp,
  editCommentThread,
  editMessage,
  findCommentMessage,
  readComments,
  shownReactions,
  toggleReaction,
  writeComments
} from '@open-pencil/scene-graph/comments'

import { commentsKeptElsewhere } from '@/app/comments/document'
import { useComments } from '@/app/comments/use'
import { useActiveEditorStoreRef } from '@/app/editor/active-store'
import { myName } from '@/app/forevector/reviews/people'

export const useCommentMessages = createGlobalState(() => {
  const comments = useComments()
  const storeRef = useActiveEditorStoreRef()

  /** Who reacts and edits here: this tab's person, by the name their room shows them by. */
  const me = computed(() => {
    const store = storeRef.value
    return store ? myName(store) : ''
  })
  const keptElsewhere = computed(() => {
    const store = storeRef.value
    return !!store && commentsKeptElsewhere.value.has(store)
  })

  function messageOf(threadId: string, messageId: string) {
    const thread = comments.threads.value.find((each) => each.id === threadId && !each.deleted)
    return thread ? findCommentMessage(thread, messageId) : undefined
  }

  /** The server's own rule where one keeps the comments: a reply by its id, a first comment by none. */
  function serverAllows(threadId: string, messageId: string): boolean {
    return comments.canDelete(threadId, messageId === threadId ? undefined : messageId)
  }

  /** Whether the message belongs to the document the comment UI follows. */
  function isLive(threadId: string, messageId: string): boolean {
    return !!messageOf(threadId, messageId)
  }

  function reactions(threadId: string, messageId: string): CommentReaction[] {
    return shownReactions(messageOf(threadId, messageId)?.reactions)
  }

  function canReact(threadId: string, messageId: string): boolean {
    return (
      comments.canComment.value &&
      !keptElsewhere.value &&
      me.value !== '' &&
      isLive(threadId, messageId)
    )
  }

  function canEdit(threadId: string, messageId: string): boolean {
    const entry = messageOf(threadId, messageId)
    if (!entry || entry.agent || !comments.canComment.value) return false
    return me.value !== '' && entry.author === me.value && serverAllows(threadId, messageId)
  }

  function canDelete(threadId: string, messageId: string): boolean {
    if (!isLive(threadId, messageId) || !comments.canComment.value) return false
    return serverAllows(threadId, messageId)
  }

  function writeThread(threadId: string, change: (threads: CommentThread[]) => CommentThread[]) {
    const store = storeRef.value
    if (!store || !comments.threads.value.some((each) => each.id === threadId)) return
    writeComments(store.graph, change(readComments(store.graph)))
  }

  /** Rewrites the message; false when it may not be, or nothing would be left of it. */
  function edit(threadId: string, messageId: string, text: string): boolean {
    const body = text.trim()
    const entry = messageOf(threadId, messageId)
    if (!entry || !canEdit(threadId, messageId)) return false
    if (!body && !entry.images?.length) return false
    if (body === entry.text) return true
    const now = commentTimestamp()
    writeThread(threadId, (threads) =>
      editCommentThread(threads, threadId, now, (thread) =>
        editMessage(thread, messageId, body, now)
      )
    )
    return true
  }

  /** Adds this person's reaction, or takes it back when they had it. */
  function react(threadId: string, messageId: string, emoji: string): void {
    if (!emoji || !canReact(threadId, messageId)) return
    const now = commentTimestamp()
    const who = me.value
    writeThread(threadId, (threads) =>
      threads.map((thread) =>
        thread.id === threadId ? toggleReaction(thread, messageId, emoji, who, now) : thread
      )
    )
  }

  /** A reply goes at once, as it always has; a thread's first comment asks, as the thread does. */
  function remove(threadId: string, messageId: string): void {
    if (!canDelete(threadId, messageId)) return
    if (messageId === threadId) comments.requestDelete(threadId)
    else comments.deleteReply(threadId, messageId)
  }

  return { me, isLive, reactions, canReact, canEdit, canDelete, edit, react, remove }
})
