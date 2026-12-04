/**
 * Forevector: the work store the app runs on (`setWorkStore` at start). It holds this device's
 * space always, and a space per team-server project the person belongs to, each a Yjs document
 * kept in IndexedDB (`./held.ts`). Project spaces sync with the project's editors peer to peer
 * and with the server's text copy (`./sync/`); the device space stays on the device. Signed out,
 * it holds the device space alone and needs nothing else.
 *
 * It keeps every rule of the `WorkStore` contract as the memory store does (`./memory.ts`); what
 * the second copies add: changes from peers and the server arrive as `remote` changes, task
 * numbers that clash are settled at read (`./space/handles.ts`), and taking a run is decided by
 * the server when it answers and by a short contest between peers when it does not.
 */
import { isEqual, uniq } from 'es-toolkit'
import { shallowRef, type ShallowRef } from 'vue'
import type * as Y from 'yjs'

import { writeReviewSummaries, type ReviewSummary } from '@/app/forevector/reviews/space'
import { patchBranch } from '@/app/forevector/versions/space'
import type { Branch, BranchId } from '@/app/forevector/versions/types'
import { branchWrites } from '@/app/forevector/versions/writes'

import { holdSpaces, type Held, type WorkSyncState } from './held'
import { LOCAL_USER, stageOf, taskHandle } from './model'
import { runWrites } from './runs'
import {
  clearFile,
  createTaskMap,
  patchTask,
  writeArchived,
  writeFile,
  writeMovedTo,
  writePreviewHash,
  writeStage,
  type TaskFields
} from './space/doc'
import { nextTaskNumber } from './space/handles'
import {
  isPreviewImage,
  PREVIEW_MAX_BYTES,
  previewHash,
  previewsOf,
  readPreview
} from './space/previews'
import type { WorkLink } from './sync/link'
import type { SpacePresence } from './sync/peers'
import type { JoinSpaceRoom } from './sync/transport'
import type {
  FileEntry,
  FileKey,
  FileRecord,
  FileRef,
  Space,
  SpaceId,
  Task,
  TaskEvent,
  TaskId,
  TaskRecord,
  WorkActor,
  WorkChange,
  WorkSnapshot,
  WorkStore
} from './types'

export type { WorkSpaceSync, WorkSyncState } from './held'

export interface SyncedWorkStoreOptions {
  /** Who writes: the signed-in account, or `LOCAL_USER`. */
  readonly user?: () => string
  /** This device, as runs and claims name it. */
  readonly device: string
  /** Keeps each space's copy in IndexedDB; on wherever IndexedDB is. */
  readonly persist?: boolean
  /** The team server: who is signed in, their projects, and its copy of each space. */
  readonly link?: WorkLink | null
  /** How a project space joins its editors' room; none keeps spaces off peer to peer. */
  readonly joinRoom?: JoinSpaceRoom | null
  /**
   * The admission seam, until Phase 2c.1's tickets: whether a peer's sync data counts, from the
   * project and what the peer says about itself. Peers count unless it says no.
   */
  readonly admits?: (projectId: string, presence: SpacePresence | null) => boolean
  readonly now?: () => number
  readonly claimSettleMs?: number
  /** How long a change waits before it is pushed to the server. */
  readonly pushDebounceMs?: number
}

export interface SyncedWorkStore extends WorkStore {
  /** How each space syncs, for Home's status line. */
  readonly sync: Readonly<ShallowRef<WorkSyncState>>
  /** Pulls every project space from the server now. */
  refresh(): Promise<void>
  /** Pulls every minute while something watches, as Home does while it shows; returns the stop. */
  watch(): () => void
  /** The other members' devices in a space's room now, for its faces. */
  peersIn(space: SpaceId): SpacePresence[]
  /**
   * Forevector skills: a space's document, for the team's skills kept beside its tasks
   * (`src/app/forevector/skills/team.ts`); null when this device holds no such space.
   */
  spaceDoc(space: SpaceId): Y.Doc | null
  close(): Promise<void>
}

/** Whether `store` is the synced store, which says how it syncs. */
export function isSyncedWorkStore(store: WorkStore): store is SyncedWorkStore {
  return 'sync' in store && 'watch' in store
}

const EMPTY_FILE: FileRecord = {
  stage: null,
  archived: null,
  previewHash: null,
  moves: [],
  movedTo: null
}

/** The origin of this store's own writes; anything else arrives as a remote change. */
const LOCAL = Symbol('work-store')

export function createSyncedWorkStore(options: SyncedWorkStoreOptions): SyncedWorkStore {
  const now = options.now ?? Date.now
  const link = options.link ?? null
  const actor = (): WorkActor => ({ user: options.user?.() ?? LOCAL_USER, device: options.device })
  const stamp = () => ({ by: actor().user, at: now() })
  const subscribers = new Set<(change: WorkChange) => void>()
  const held = new Map<SpaceId, Held>()
  const snapshot = shallowRef<WorkSnapshot>({
    spaces: new Map(),
    files: new Map(),
    tasks: new Map(),
    branches: new Map(),
    reviews: new Map()
  })

  function read(): WorkSnapshot {
    const spaces = new Map<SpaceId, Space>()
    const files = new Map<FileKey, FileEntry>()
    const tasks = new Map<TaskId, Task>()
    const branches = new Map<BranchId, Branch>()
    const reviews = new Map<string, ReviewSummary & { space: SpaceId }>()
    for (const [id, space] of held) {
      spaces.set(id, space.info)
      for (const [key, record] of space.files) {
        if (!record.movedTo) files.set(key, { ...record, key, space: id })
      }
      for (const [taskId, record] of space.tasks) {
        const handle = taskHandle(space.info.key, space.numbers.get(taskId) ?? record.seq)
        tasks.set(taskId, { ...record, id: taskId, space: id, handle })
      }
      for (const [branchId, record] of space.branches) {
        branches.set(branchId, { ...record, id: branchId, space: id })
      }
      for (const [key, summary] of space.reviews) reviews.set(key, { ...summary, space: id })
    }
    return { spaces, files, tasks, branches, reviews }
  }

  const spaces = holdSpaces({
    held,
    persist: options.persist ?? typeof indexedDB !== 'undefined',
    link,
    joinRoom: options.joinRoom ?? null,
    admits: options.admits ?? null,
    pushDebounceMs: options.pushDebounceMs,
    actor,
    local: LOCAL,
    changed(change) {
      snapshot.value = read()
      for (const listener of subscribers) listener(change)
    }
  })
  snapshot.value = read()

  function writable(id: SpaceId): Held {
    const space = held.get(id)
    if (!space) throw new Error(`This device holds no space ${id}`)
    if (space.info.role === 'viewer') throw new Error(`A viewer cannot change space ${id}`)
    return space
  }

  function transact(space: Held, write: () => void) {
    space.docs.roots.doc.transact(write, LOCAL)
  }

  function task(id: TaskId): { space: Held; record: TaskRecord } {
    for (const space of held.values()) {
      const record = space.tasks.get(id)
      if (record) return { space: writable(space.info.id), record }
    }
    throw new Error(`No task ${id}`)
  }

  function writeTask(space: Held, id: TaskId, fields: TaskFields, events: TaskEvent[] = []) {
    transact(space, () => patchTask(space.docs.roots, id, fields, events, now()))
  }

  function bySpace(files: readonly FileRef[]): Map<Held, FileKey[]> {
    const grouped = new Map<Held, FileKey[]>()
    for (const { key, space } of files) {
      const found = writable(space)
      grouped.set(found, uniq([...(grouped.get(found) ?? []), key]))
    }
    return grouped
  }

  return {
    get actor() {
      return actor()
    },
    snapshot,
    sync: spaces.sync,
    ready: spaces.ready,
    subscribe(listener) {
      subscribers.add(listener)
      return () => {
        subscribers.delete(listener)
      }
    },

    async setStage(files, stage) {
      const at = stamp()
      for (const [space, keys] of bySpace(files)) {
        transact(space, () => {
          for (const key of keys) {
            const from = stageOf(space.files.get(key) ?? EMPTY_FILE)
            if (from !== stage) writeStage(space.docs.roots, key, { id: stage, ...at }, from)
          }
        })
      }
    },

    async publishReviews(file, summaries) {
      const space = writable(file.space)
      transact(space, () => {
        writeReviewSummaries(space.docs.roots.doc, file.key, summaries)
      })
    },

    async setArchived(files, archived) {
      for (const [space, keys] of bySpace(files)) {
        transact(space, () => {
          for (const key of keys) writeArchived(space.docs.roots, key, archived ? stamp() : null)
        })
      }
    },

    async moveFiles(files, to) {
      const target = writable(to)
      for (const { key, space: from } of files) {
        if (from === to) continue
        const source = writable(from)
        const record = source.files.get(key) ?? EMPTY_FILE
        const hash = record.previewHash
        const bytes = hash ? readPreview(source.docs.previews, hash) : undefined
        if (hash && bytes) {
          target.docs.previews.transact(
            () => previewsOf(target.docs.previews).set(hash, bytes),
            LOCAL
          )
        }
        transact(target, () => writeFile(target.docs.roots, key, record))
        transact(source, () => writeMovedTo(source.docs.roots, key, to))
      }
    },

    async rekeyFile(from, to) {
      if (from === to) return
      for (const space of held.values()) {
        if (space.info.role === 'viewer') continue
        const record = space.files.get(from)
        const entry = record && !record.movedTo ? record : null
        const tasks = [...space.tasks].filter(([, task]) => task.target?.fileKey === from)
        const branches = [...space.branches].filter(([, branch]) => branch.fileKey === from)
        if (!entry && !tasks.length && !branches.length) continue
        const at = now()
        transact(space, () => {
          if (entry) {
            writeFile(space.docs.roots, to, entry)
            clearFile(space.docs.roots, from)
          }
          for (const [id, task] of tasks) {
            if (task.target) {
              patchTask(space.docs.roots, id, { target: { ...task.target, fileKey: to } }, [], at)
            }
          }
          for (const [id] of branches) patchBranch(space.docs.roots.doc, id, { fileKey: to }, at)
        })
      }
    },

    async setPreview({ key, space: id }, webp) {
      if (!isPreviewImage(webp)) {
        throw new Error(`A preview is a WebP image of at most ${PREVIEW_MAX_BYTES} bytes`)
      }
      const space = writable(id)
      const hash = previewHash(webp)
      const previous = space.files.get(key)?.previewHash ?? null
      const previews = previewsOf(space.docs.previews)
      space.docs.previews.transact(() => previews.set(hash, webp), LOCAL)
      transact(space, () => writePreviewHash(space.docs.roots, key, hash))
      // A file keeps its newest preview: the one it replaces goes unless another file shows it.
      const shown = [...space.files.values()].some((record) => record.previewHash === previous)
      if (previous && previous !== hash && !shown) {
        space.docs.previews.transact(() => previews.delete(previous), LOCAL)
      }
    },

    preview(hash) {
      for (const space of held.values()) {
        const bytes = readPreview(space.docs.previews, hash)
        if (bytes) return bytes
      }
      return undefined
    },

    async createTask(created) {
      const space = writable(created.space)
      const id = crypto.randomUUID()
      const at = stamp()
      transact(space, () =>
        createTaskMap(space.docs.roots, id, {
          seq: nextTaskNumber(space.numbers),
          title: created.title,
          description: created.description ?? '',
          status: created.status ?? 'backlog',
          priority: created.priority ?? 0,
          assignees: uniq(created.assignees ?? []),
          agent: null,
          target: created.target ?? null,
          createdBy: at.by,
          createdAt: at.at,
          updatedAt: at.at,
          archived: null,
          run: null,
          activity: [{ kind: 'created', ...at }],
          branch: null,
          // Forevector versions: a direction's exploration task.
          parent: created.parent ?? null
        })
      )
      const made = snapshot.value.tasks.get(id)
      if (!made) throw new Error(`No task ${id}`)
      return made
    },

    async updateTask(id, patch) {
      const { space, record } = task(id)
      const at = stamp()
      const events: TaskEvent[] = []
      if (patch.status !== undefined && patch.status !== record.status) {
        events.push({ kind: 'status', from: record.status, to: patch.status, ...at })
      }
      if (patch.priority !== undefined && patch.priority !== record.priority) {
        events.push({ kind: 'priority', from: record.priority, to: patch.priority, ...at })
      }
      if (patch.assignees) {
        const next = patch.assignees
        const added = next.filter((user) => !record.assignees.includes(user))
        const removed = record.assignees.filter((user) => !next.includes(user))
        if (added.length || removed.length) {
          events.push({ kind: 'assignees', added, removed, ...at })
        }
      }
      if (patch.target !== undefined && !isEqual(patch.target, record.target)) {
        events.push({ kind: 'target', label: patch.target?.label ?? null, ...at })
      }
      if (patch.agent === null && record.agent) events.push({ kind: 'agent', agent: null, ...at })
      writeTask(space, id, { ...patch }, events)
    },

    async setTasksArchived(ids, archived) {
      for (const id of ids) {
        const { space } = task(id)
        const at = stamp()
        writeTask(space, id, { archived: archived ? at : null }, [
          { kind: 'archived', archived, ...at }
        ])
      }
    },

    // Forevector versions: branch records live in the space's document beside its tasks.
    ...branchWrites({
      actor,
      now,
      task(id) {
        const { space, record } = task(id)
        return { space: space.info.id, record }
      },
      doc(id) {
        const space = held.get(id)
        if (!space) throw new Error(`This device holds no space ${id}`)
        return space.docs.roots.doc
      },
      commit(id, _change, write) {
        transact(writable(id), write)
      },
      writeTask(id, fields, events) {
        const { space } = task(id)
        patchTask(space.docs.roots, id, fields, events, now())
      },
      read: (id) => snapshot.value.branches?.get(id)
    }),

    ...runWrites({
      now,
      actor,
      stamp,
      link,
      claimSettleMs: options.claimSettleMs,
      task,
      writeTask,
      writeClaim: transact
    }),

    refresh: () => spaces.refresh(),
    watch: () => spaces.watch(),
    peersIn: (id) => spaces.peersIn(id),
    spaceDoc: (id) => held.get(id)?.docs.roots.doc ?? null,
    close: () => spaces.close()
  }
}
