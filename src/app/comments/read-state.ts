/**
 * Forevector: which comment threads this device's person has read (lead decision 6; spec §4.2).
 * Paper and Figma keep unread per account on their servers; a file here is local or shared peer
 * to peer, so what someone read is kept on their device, never in the file, where one person
 * reading would mark the thread read for everyone. Per file, each thread holds the moment it was
 * read up to, or a mark that its person marked it unread by hand.
 *
 * A thread is unread when someone else wrote in it after that moment: another person, or an agent,
 * even one's own. Nothing one writes oneself makes it unread. A thread never opened here counts
 * everything others wrote, so a review someone asked of you is unread until you open it.
 */
import { createGlobalState, useLocalStorage } from '@vueuse/core'
import { omit } from 'es-toolkit'
import * as v from 'valibot'
import { computed, watch, type Ref } from 'vue'

import type { CommentReply, CommentThread } from '@open-pencil/scene-graph'
import { liveReplies } from '@open-pencil/scene-graph/comments'

import { roomForStore } from '@/app/collab/rooms'
import { documentIdentity, isSavedIdentity } from '@/app/document/identity'
import type { EditorStore } from '@/app/editor/active-store'

import type { KeptComments } from './document'

/** A thread's mark once its person marked it unread, whoever wrote in it; never a moment. */
export const MARKED_UNREAD = 'unread'

/** Files whose marks are kept; the ones read longest ago give way first. */
export const READ_MARK_FILES = 300

const STORAGE_KEY = 'forevector:comments:read'

/** One file's marks: when they last changed, and each thread's. */
interface FileReadMarks {
  at: number
  threads: Record<string, string>
}

/** Every file's marks, by the file's key. */
export type ReadMarks = Partial<Record<string, FileReadMarks>>

const readMarksSchema = v.record(
  v.string(),
  v.object({ at: v.number(), threads: v.record(v.string(), v.string()) })
)

/** A message: a thread's first one, or a reply. */
type CommentEntry = Pick<CommentReply, 'author' | 'agent' | 'createdAt'>

/**
 * The key a file's marks are kept under: its own identity once it has one (a saved file, a
 * handle's id, a server's document), else the room it is open in, so a room's file keeps its
 * marks between visits; an unsaved copy outside a room keeps them for its session.
 */
export function commentReadKey(identity: string, saved: boolean, roomId?: string): string {
  if (saved || !roomId) return identity
  return `room:${roomId}`
}

/** When a message was written, or edited after, whichever came last. */
function messageTime(entry: CommentEntry): string {
  const edited = 'editedAt' in entry && typeof entry.editedAt === 'string' ? entry.editedAt : ''
  return edited > entry.createdAt ? edited : entry.createdAt
}

/** Whether someone other than `me` wrote it: another person, or an agent, even one's own. */
function byOther(entry: CommentEntry, me: string): boolean {
  return entry.author !== me || entry.agent !== undefined
}

/** How far a thread goes: its last change, or its newest message, whichever is later. */
export function threadReadStamp(thread: CommentThread): string {
  const times = [thread.updatedAt, ...[thread, ...liveReplies(thread)].map(messageTime)]
  return times.reduce((latest, time) => (time > latest ? time : latest), '')
}

/** Whether `me` has something unread in the thread, given its mark here. */
export function isThreadUnread(
  thread: CommentThread,
  mark: string | undefined,
  me: string
): boolean {
  if (thread.deleted) return false
  if (mark === MARKED_UNREAD) return true
  return [thread, ...liveReplies(thread)].some(
    (entry) => byOther(entry, me) && (mark === undefined || messageTime(entry) > mark)
  )
}

/**
 * The marks with a thread's set to `mark`, or taken off for null; the same marks when nothing
 * changes. Past `READ_MARK_FILES` files, the ones read longest ago go.
 */
export function withThreadMark(
  marks: ReadMarks,
  fileKey: string,
  threadId: string,
  mark: string | null,
  now: number
): ReadMarks {
  const threads = marks[fileKey]?.threads ?? {}
  const current = Object.hasOwn(threads, threadId) ? threads[threadId] : undefined
  if (mark === null ? current === undefined : current === mark) return marks
  const changed = mark === null ? omit(threads, [threadId]) : { ...threads, [threadId]: mark }
  const next: ReadMarks = { ...marks, [fileKey]: { at: now, threads: changed } }
  const keys = Object.keys(next)
  if (keys.length <= READ_MARK_FILES) return next
  const at = (key: string) => next[key]?.at ?? 0
  const kept = keys.toSorted((a, b) => at(b) - at(a)).slice(0, READ_MARK_FILES)
  return Object.fromEntries(kept.map((key) => [key, next[key]]))
}

/** Marks as stored, with anything malformed read as no marks at all. */
export function parseReadMarks(raw: string): ReadMarks {
  const parsed = v.safeParse(v.pipe(v.string(), v.parseJson(), readMarksSchema), raw)
  return parsed.success ? parsed.output : {}
}

/** The device's marks for every file, kept in this browser profile. */
const useCommentReadMarks = createGlobalState(() => {
  const marks = useLocalStorage<ReadMarks>(
    STORAGE_KEY,
    {},
    { serializer: { read: parseReadMarks, write: (value) => JSON.stringify(value) } }
  )

  function set(fileKey: string, threadId: string, mark: string | null) {
    const next = withThreadMark(marks.value, fileKey, threadId, mark, Date.now())
    if (next !== marks.value) marks.value = next
  }

  return {
    /** A thread's mark in a file: read up to a moment, `MARKED_UNREAD`, or none. */
    mark: (fileKey: string, threadId: string): string | undefined =>
      marks.value[fileKey]?.threads[threadId],
    /** Read up to `stamp`: what the thread holds now (`threadReadStamp`). */
    markRead: (fileKey: string, threadId: string, stamp: string) => set(fileKey, threadId, stamp),
    markUnread: (fileKey: string, threadId: string) => set(fileKey, threadId, MARKED_UNREAD)
  }
})

/** What `followThreadReads` follows: the open document, its threads, and who reads them. */
interface ThreadReadSource {
  store: Ref<EditorStore | undefined>
  threads: Ref<CommentThread[]>
  /** The thread whose card is open, which is read while it is. */
  openThreadId: Ref<string | null>
  /** How a server keeps the document's comments, when one does. */
  kept: Ref<KeptComments | undefined>
  me: () => string
}

/**
 * Which threads of the open document are unread for this device's person: as a server keeps
 * them where one keeps the comments, else by this device's marks; a thread marked unread here is
 * unread either way. An open thread is read, including what arrives while it is open; marking it
 * unread closes it first.
 */
export function followThreadReads(source: ThreadReadSource) {
  const marks = useCommentReadMarks()
  const fileKey = computed(() => {
    const store = source.store.value
    if (!store) return null
    const identity = documentIdentity(store)
    return commentReadKey(identity, isSavedIdentity(identity), roomForStore(store)?.roomId)
  })

  function isUnread(threadId: string): boolean {
    const key = fileKey.value
    const mark = key ? marks.mark(key, threadId) : undefined
    const kept = source.kept.value
    if (kept) return kept.unread.has(threadId) || mark === MARKED_UNREAD
    const thread = source.threads.value.find((entry) => entry.id === threadId)
    return !!key && !!thread && isThreadUnread(thread, mark, source.me())
  }

  function markUnread(threadId: string) {
    const key = fileKey.value
    if (!key) return
    if (source.openThreadId.value === threadId) source.openThreadId.value = null
    marks.markUnread(key, threadId)
  }

  watch(
    () => [source.openThreadId.value, source.kept.value] as const,
    ([threadId, kept]) => {
      if (threadId && kept?.unread.has(threadId)) kept.markRead(threadId)
    }
  )
  watch(
    () => {
      const key = fileKey.value
      const id = source.openThreadId.value
      const thread = id ? source.threads.value.find((entry) => entry.id === id) : undefined
      return key && thread ? { key, id: thread.id, stamp: threadReadStamp(thread) } : null
    },
    (open) => {
      if (open) marks.markRead(open.key, open.id, open.stamp)
    }
  )

  return { isUnread, markUnread }
}
