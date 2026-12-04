/**
 * Forevector: the work store's branch writes (`BranchWrites`), one set of rules for the memory
 * store and the synced store. Branch records live in each space's Yjs document (`space.ts`); a
 * write that moves its task's stage writes the task's status in the same change, through the
 * store's own task write, so the task's history records it as any status move.
 */
import type * as Y from 'yjs'

import type {
  SpaceId,
  Stamp,
  TaskEvent,
  TaskId,
  TaskRecord,
  TaskStatus,
  WorkActor
} from '@/app/forevector/work/types'

import { ROUND_PIECES_MAX } from './schema'
import {
  createBranchMap,
  patchBranch,
  pushComment,
  pushReview,
  pushRound,
  setApplied,
  setThreadField,
  writeThread,
  type BranchFields
} from './space'
import type {
  Branch,
  BranchAuthor,
  BranchId,
  BranchRecord,
  BranchWrites,
  Review,
  Round,
  Thread,
  ThreadComment
} from './types'

/** What a store gives its branch writes. */
export interface BranchHost {
  readonly actor: () => WorkActor
  readonly now: () => number
  /** The space a task is in, and its record; rejects a task this device does not know. */
  task(id: TaskId): { space: SpaceId; record: TaskRecord }
  /** The Yjs document a space's branches are in; rejects a space this device does not hold. */
  doc(space: SpaceId): Y.Doc
  /**
   * Runs `write` as one change of `space`, and tells subscribers what changed; rejects a space
   * this device cannot write. Writes to the document and through `writeTask` inside it land
   * together.
   */
  commit(space: SpaceId, change: { tasks: TaskId[]; branches: BranchId[] }, write: () => void): void
  /** Writes a task's fields and history inside `commit`. */
  writeTask(
    id: TaskId,
    fields: { status?: TaskStatus; branch?: BranchId | null },
    events: TaskEvent[]
  ): void
  /** The branch as the store's snapshot shows it, which follows every write at once. */
  read(id: BranchId): Branch | undefined
}

const PERSON: BranchAuthor = { kind: 'person' }

export function branchWrites(host: BranchHost): BranchWrites {
  const stamp = (): Stamp => ({ by: host.actor().user, at: host.now() })

  function find(id: BranchId): { space: SpaceId; doc: Y.Doc; record: BranchRecord } {
    const record = host.read(id)
    if (!record) throw new Error(`No branch ${id}`)
    return { space: record.space, doc: host.doc(record.space), record }
  }

  function open(id: BranchId) {
    const found = find(id)
    if (found.record.state !== 'open') throw new Error(`Branch ${id} is ${found.record.state}`)
    return found
  }

  /** Moves the branch's task to `status`, recording the move, unless it is there already. */
  function moveTask(record: BranchRecord, status: TaskStatus, at: Stamp) {
    const task = host.task(record.taskId).record
    if (task.status === status) return
    host.writeTask(record.taskId, { status }, [
      { kind: 'status', from: task.status, to: status, ...at }
    ])
  }

  function patch(id: BranchId, fields: BranchFields, taskStatus?: TaskStatus) {
    const { space, doc, record } = find(id)
    const at = stamp()
    host.commit(space, { tasks: taskStatus ? [record.taskId] : [], branches: [id] }, () => {
      patchBranch(doc, id, fields, at.at)
      if (taskStatus) moveTask(record, taskStatus, at)
    })
  }

  function latestRound(record: BranchRecord): number {
    return record.rounds.at(-1)?.n ?? 0
  }

  function made<T>(value: T | undefined, what: string): T {
    if (value === undefined) throw new Error(`No ${what}`)
    return value
  }

  return {
    async createBranch(created) {
      const { space, record: task } = host.task(created.taskId)
      const doc = host.doc(space)
      const current = task.branch ? host.read(task.branch) : undefined
      if (current?.state === 'open') {
        throw new Error(`Task ${created.taskId} already has branch ${task.branch}`)
      }
      const id = crypto.randomUUID()
      const at = stamp()
      const record: BranchRecord = {
        taskId: created.taskId,
        fileKey: created.fileKey,
        docKey: created.docKey ?? null,
        docPlace: null,
        name: created.name,
        createdBy: at.by,
        createdAt: at.at,
        updatedAt: at.at,
        author: created.author ?? PERSON,
        base: created.base ?? null,
        state: 'open',
        edited: null,
        churn: null,
        rounds: [],
        reviews: [],
        threads: [],
        merged: null,
        closed: null
      }
      host.commit(space, { tasks: [created.taskId], branches: [id] }, () => {
        createBranchMap(doc, id, record)
        host.writeTask(created.taskId, { branch: id }, [])
      })
      return made(host.read(id), `branch ${id}`)
    },

    async updateBranch(id, { edited, ...fields }) {
      open(id)
      patch(id, edited ? { ...fields, edited: stamp() } : fields)
    },

    async requestReview(id, created) {
      const { space, doc, record } = open(id)
      const at = stamp()
      const round: Round = {
        n: latestRound(record) + 1,
        ...at,
        author: created.author ?? PERSON,
        head: created.head,
        churn: created.churn,
        note: created.note ?? null,
        ...(created.pieceIds ? { pieceIds: created.pieceIds.slice(0, ROUND_PIECES_MAX) } : {})
      }
      host.commit(space, { tasks: [record.taskId], branches: [id] }, () => {
        pushRound(doc, id, round)
        patchBranch(doc, id, { churn: created.churn }, at.at)
        moveTask(record, 'in_review', at)
      })
      return round
    },

    async addReview(id, created) {
      const { space, doc, record } = open(id)
      const at = stamp()
      const review: Review = {
        id: crypto.randomUUID(),
        ...at,
        author: created.author ?? PERSON,
        round: created.round ?? latestRound(record),
        verdict: created.verdict,
        note: created.note ?? null
      }
      const sendBack = review.verdict === 'changes'
      host.commit(space, { tasks: sendBack ? [record.taskId] : [], branches: [id] }, () => {
        pushReview(doc, id, review)
        patchBranch(doc, id, {}, at.at)
        if (sendBack) moveTask(record, 'in_progress', at)
      })
      return review
    },

    async addThread(id, created) {
      const { space, doc, record } = find(id)
      const at = stamp()
      const thread: Thread = {
        id: crypto.randomUUID(),
        anchor: created.anchor,
        round: created.round ?? latestRound(record),
        comments: [
          {
            id: crypto.randomUUID(),
            ...at,
            author: created.author ?? PERSON,
            body: created.body,
            suggestion: created.suggestion ?? null,
            applied: null
          }
        ],
        resolved: null,
        outdated: false
      }
      host.commit(space, { tasks: [], branches: [id] }, () => {
        writeThread(doc, id, thread)
        patchBranch(doc, id, {}, at.at)
      })
      return thread
    },

    async addComment(id, threadId, created) {
      const { space, doc } = find(id)
      const comment: ThreadComment = {
        id: crypto.randomUUID(),
        ...stamp(),
        author: created.author ?? PERSON,
        body: created.body,
        suggestion: created.suggestion ?? null,
        applied: null
      }
      host.commit(space, { tasks: [], branches: [id] }, () => {
        pushComment(doc, id, threadId, comment)
        patchBranch(doc, id, {}, comment.at)
      })
      return comment
    },

    async resolveThread(id, threadId, resolved) {
      const { space, doc } = find(id)
      const at = stamp()
      host.commit(space, { tasks: [], branches: [id] }, () => {
        setThreadField(doc, id, threadId, 'resolved', resolved ? at : null)
        patchBranch(doc, id, {}, at.at)
      })
    },

    async setThreadsOutdated(id, threadIds, outdated) {
      const { space, doc } = find(id)
      host.commit(space, { tasks: [], branches: [id] }, () => {
        for (const threadId of threadIds) setThreadField(doc, id, threadId, 'outdated', outdated)
        patchBranch(doc, id, {}, host.now())
      })
    },

    async applySuggestion(id, threadId, commentId) {
      const { space, doc, record } = open(id)
      const comment = record.threads
        .find((thread) => thread.id === threadId)
        ?.comments.find((each) => each.id === commentId)
      if (!comment?.suggestion) throw new Error(`Comment ${commentId} suggests no change`)
      const at = stamp()
      host.commit(space, { tasks: [], branches: [id] }, () => {
        setApplied(doc, id, threadId, commentId, at)
        patchBranch(doc, id, { edited: at }, at.at)
      })
    },

    async closeBranch(id) {
      open(id)
      patch(id, { state: 'closed', closed: stamp() }, 'canceled')
    },

    async markMerged(id, merged) {
      open(id)
      if (merged.author?.kind === 'agent') throw new Error('An agent never merges')
      patch(
        id,
        {
          state: 'merged',
          merged: {
            ...stamp(),
            versionLabel: merged.versionLabel,
            versionId: merged.versionId ?? null,
            snapshot: merged.snapshot ?? null
          }
        },
        'done'
      )
    }
  }
}
