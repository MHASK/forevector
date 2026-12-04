/**
 * Forevector: a work store kept in memory on this device alone, with no sync and nothing saved.
 * It stands in for the synced store until that replaces it (`setWorkStore`), and tests and stories
 * fill it with what they show. It keeps every rule of the `WorkStore` contract that needs no
 * second copy: stamps, history and its caps, handles, and runs and their claims. `as` writes the
 * same copy as a teammate, the way their perfectly synced store would.
 */
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { isEqual } from 'es-toolkit'
import { shallowRef } from 'vue'
import * as Y from 'yjs'

// Forevector versions: branch records, kept in a Yjs document per space as the synced store does.
import {
  readReviewSummaries,
  writeReviewSummaries,
  type ReviewSummary
} from '@/app/forevector/reviews/space'
import { patchBranch, readBranches } from '@/app/forevector/versions/space'
import type { Branch, BranchId } from '@/app/forevector/versions/types'
import { branchWrites } from '@/app/forevector/versions/writes'

import {
  DEVICE_SPACE,
  LOCAL_USER,
  RUN_SUMMARY_MAX,
  STAGE_MOVES_KEPT,
  TASK_EVENTS_KEPT,
  runTakeable,
  stageOf,
  taskHandle
} from './model'
import type {
  AgentRun,
  FileEntry,
  FileKey,
  FileRecord,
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

export interface MemoryWorkStoreOptions {
  /** Who writes; this device with no account unless given. */
  actor?: WorkActor
  /** The spaces it holds; the device's own unless given. */
  spaces?: readonly Space[]
  /** The clock, for tests. */
  now?: () => number
}

export interface MemoryWorkStore extends WorkStore {
  /** The same copy, written as `actor`: a teammate's device in a test or story. */
  as(actor: WorkActor): MemoryWorkStore
}

/** The device's own space, as a store without an account holds it. */
export const DEVICE_SPACE_INFO: Space = {
  id: DEVICE_SPACE,
  kind: 'device',
  serverId: null,
  projectId: null,
  key: 'ME'
}

const EMPTY_FILE: FileRecord = {
  stage: null,
  archived: null,
  previewHash: null,
  moves: [],
  movedTo: null
}

interface SpaceData {
  readonly space: Space
  readonly files: Map<FileKey, FileRecord>
  readonly tasks: Map<TaskId, TaskRecord>
  readonly previews: Map<string, Uint8Array>
  /** The space's branches (`@/app/forevector/versions/space`). */
  readonly doc: Y.Doc
}

interface Subscriber {
  readonly actor: WorkActor
  readonly listener: (change: WorkChange) => void
}

/** Keeps the newest `count` of `items`. */
function newest<T>(items: readonly T[], count: number): T[] {
  return items.slice(Math.max(0, items.length - count))
}

const sameActor = (a: WorkActor, b: WorkActor) => a.user === b.user && a.device === b.device

/** A work store in memory, holding `options.spaces`. */
export function createMemoryWorkStore(options: MemoryWorkStoreOptions = {}): MemoryWorkStore {
  const now = options.now ?? Date.now
  const data = new Map<SpaceId, SpaceData>()
  for (const space of options.spaces ?? [DEVICE_SPACE_INFO]) {
    data.set(space.id, {
      space,
      files: new Map(),
      tasks: new Map(),
      previews: new Map(),
      doc: new Y.Doc()
    })
  }
  const subscribers = new Set<Subscriber>()
  const snapshot = shallowRef<WorkSnapshot>(read())
  const ready = Promise.resolve()

  function read(): WorkSnapshot {
    const spaces = new Map<SpaceId, Space>()
    const files = new Map<FileKey, FileEntry>()
    const tasks = new Map<TaskId, Task>()
    const branches = new Map<BranchId, Branch>()
    const reviews = new Map<string, ReviewSummary & { space: SpaceId }>()
    for (const [id, { space, files: entries, tasks: records, doc }] of data) {
      spaces.set(id, space)
      for (const [key, record] of entries) {
        if (!record.movedTo) files.set(key, { ...record, key, space: id })
      }
      for (const [taskId, record] of records) {
        const handle = taskHandle(space.key, record.seq)
        tasks.set(taskId, { ...record, id: taskId, space: id, handle })
      }
      for (const [branchId, record] of readBranches(doc)) {
        branches.set(branchId, { ...record, id: branchId, space: id })
      }
      for (const [key, summary] of readReviewSummaries(doc))
        reviews.set(key, { ...summary, space: id })
    }
    return { spaces, files, tasks, branches, reviews }
  }

  /** Publishes a change `by` one writer; it is remote to every other writer's subscribers. */
  function changed(by: WorkActor, change: Partial<Omit<WorkChange, 'remote'>>) {
    snapshot.value = read()
    for (const { actor, listener } of subscribers) {
      listener({
        files: change.files ?? [],
        tasks: change.tasks ?? [],
        branches: change.branches ?? [],
        ...(change.reviews ? { reviews: true } : {}),
        spaces: change.spaces ?? false,
        remote: !sameActor(actor, by)
      })
    }
  }

  function spaceData(id: SpaceId): SpaceData {
    const found = data.get(id)
    if (!found) throw new Error(`This device holds no space ${id}`)
    return found
  }

  function taskData(id: TaskId): { space: SpaceData; record: TaskRecord } {
    for (const space of data.values()) {
      const record = space.tasks.get(id)
      if (record) return { space, record }
    }
    throw new Error(`No task ${id}`)
  }

  function runOf(id: TaskId): { space: SpaceData; record: TaskRecord; run: AgentRun } {
    const { space, record } = taskData(id)
    if (!record.run) throw new Error(`Task ${id} has no run`)
    return { space, record, run: record.run }
  }

  /** Writes a task with `events` added to its history and its update time moved. */
  function writeTask(
    space: SpaceData,
    id: TaskId,
    record: TaskRecord,
    events: readonly TaskEvent[] = []
  ) {
    space.tasks.set(id, {
      ...record,
      updatedAt: now(),
      activity: newest([...record.activity, ...events], TASK_EVENTS_KEPT)
    })
  }

  function storeFor(actor: WorkActor): MemoryWorkStore {
    const stamp = () => ({ by: actor.user, at: now() })
    const done = (change: Partial<Omit<WorkChange, 'remote'>>) => changed(actor, change)

    return {
      actor,
      snapshot,
      ready,
      as: storeFor,
      ...branchWrites({
        actor: () => actor,
        now,
        task(id) {
          const { space, record } = taskData(id)
          return { space: space.space.id, record }
        },
        doc: (space) => spaceData(space).doc,
        commit(_space, change, write) {
          write()
          done(change)
        },
        writeTask(id, fields, events) {
          const { space, record } = taskData(id)
          writeTask(space, id, { ...record, ...fields }, events)
        },
        read: (id) => snapshot.value.branches?.get(id)
      }),
      subscribe(listener) {
        const subscriber = { actor, listener }
        subscribers.add(subscriber)
        return () => {
          subscribers.delete(subscriber)
        }
      },

      async setStage(files, stage) {
        const at = stamp()
        const moved: FileKey[] = []
        for (const { key, space } of files) {
          const entries = spaceData(space).files
          const record = entries.get(key) ?? EMPTY_FILE
          const from = stageOf(record)
          if (from === stage) continue
          entries.set(key, {
            ...record,
            stage: { id: stage, ...at },
            moves: newest([...record.moves, { from, to: stage, ...at }], STAGE_MOVES_KEPT)
          })
          moved.push(key)
        }
        if (moved.length) done({ files: moved })
      },

      async publishReviews(file, summaries) {
        if (writeReviewSummaries(spaceData(file.space).doc, file.key, summaries)) {
          done({ reviews: true })
        }
      },

      async setArchived(files, archived) {
        for (const { key, space } of files) {
          const entries = spaceData(space).files
          const record = entries.get(key) ?? EMPTY_FILE
          entries.set(key, { ...record, archived: archived ? stamp() : null })
        }
        done({ files: files.map((file) => file.key) })
      },

      async moveFiles(files, to) {
        const target = spaceData(to).files
        for (const { key, space } of files) {
          if (space === to) continue
          const entries = spaceData(space).files
          const record = entries.get(key) ?? EMPTY_FILE
          target.set(key, { ...record, movedTo: null })
          entries.set(key, { ...record, movedTo: to })
        }
        done({ files: files.map((file) => file.key) })
      },

      async rekeyFile(from, to) {
        if (from === to) return
        const change = { files: [from, to], tasks: [] as TaskId[], branches: [] as BranchId[] }
        for (const space of data.values()) {
          if (space.space.role === 'viewer') continue
          const record = space.files.get(from)
          if (record && !record.movedTo) {
            space.files.set(to, record)
            space.files.delete(from)
          }
          for (const [id, task] of space.tasks) {
            if (task.target?.fileKey !== from) continue
            writeTask(space, id, { ...task, target: { ...task.target, fileKey: to } })
            change.tasks.push(id)
          }
          for (const [id, branch] of readBranches(space.doc)) {
            if (branch.fileKey !== from) continue
            patchBranch(space.doc, id, { fileKey: to }, now())
            change.branches.push(id)
          }
        }
        done(change)
      },

      async setPreview({ key, space }, webp) {
        const held = spaceData(space)
        const hash = bytesToHex(sha256(webp))
        const record = held.files.get(key) ?? EMPTY_FILE
        const previous = record.previewHash
        held.previews.set(hash, webp)
        held.files.set(key, { ...record, previewHash: hash })
        // A file keeps its newest preview: the one it replaces goes unless another file shows it.
        const shown = [...held.files.values()].some((entry) => entry.previewHash === previous)
        if (previous && !shown) held.previews.delete(previous)
        done({ files: [key] })
      },

      preview(hash) {
        for (const space of data.values()) {
          const bytes = space.previews.get(hash)
          if (bytes) return bytes
        }
        return undefined
      },

      async createTask(task) {
        const space = spaceData(task.space)
        let seq = 1
        for (const record of space.tasks.values()) seq = Math.max(seq, record.seq + 1)
        const id = crypto.randomUUID()
        const at = stamp()
        space.tasks.set(id, {
          seq,
          title: task.title,
          description: task.description ?? '',
          status: task.status ?? 'backlog',
          priority: task.priority ?? 0,
          assignees: [...(task.assignees ?? [])],
          agent: null,
          target: task.target ?? null,
          createdBy: at.by,
          createdAt: at.at,
          updatedAt: at.at,
          archived: null,
          run: null,
          activity: [{ kind: 'created', ...at }],
          branch: null,
          // Forevector versions: a direction's exploration task.
          parent: task.parent ?? null
        })
        done({ tasks: [id] })
        const created = snapshot.value.tasks.get(id)
        if (!created) throw new Error(`No task ${id}`)
        return created
      },

      async updateTask(id, patch) {
        const { space, record } = taskData(id)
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
        writeTask(space, id, { ...record, ...patch }, events)
        done({ tasks: [id] })
      },

      async setTasksArchived(ids, archived) {
        for (const id of ids) {
          const { space, record } = taskData(id)
          const at = stamp()
          writeTask(space, id, { ...record, archived: archived ? at : null }, [
            { kind: 'archived', archived, ...at }
          ])
        }
        done({ tasks: [...ids] })
      },

      async startRun(id, agent, note) {
        const { space, record } = taskData(id)
        const at = stamp()
        const run: AgentRun = {
          id: crypto.randomUUID(),
          state: 'queued',
          step: null,
          summary: null,
          note: note ?? null,
          changes: [],
          startedAt: at.at,
          endedAt: null,
          versionId: null,
          heartbeatAt: at.at,
          claim: null,
          passed: null
        }
        const events: TaskEvent[] = []
        if (record.status !== 'in_progress') {
          events.push({ kind: 'status', from: record.status, to: 'in_progress', ...at })
        }
        events.push({ kind: 'agent', agent: agent.label, ...at })
        const runner = { runnerUser: actor.user, runnerDevice: actor.device }
        writeTask(
          space,
          id,
          { ...record, status: 'in_progress', agent: { ...agent, ...runner }, run },
          events
        )
        done({ tasks: [id] })
        return run
      },

      async updateRun(id, patch) {
        const { space, record, run } = runOf(id)
        const events: TaskEvent[] = []
        if (patch.state && patch.state !== run.state) {
          events.push({ kind: 'run', state: patch.state, ...stamp() })
        }
        const next: AgentRun = { ...run, ...patch }
        if (patch.summary) next.summary = patch.summary.slice(0, RUN_SUMMARY_MAX)
        writeTask(space, id, { ...record, run: next }, events)
        done({ tasks: [id] })
      },

      async heartbeat(id) {
        const { space, record, run } = runOf(id)
        writeTask(space, id, { ...record, run: { ...run, heartbeatAt: now() } })
        done({ tasks: [id] })
      },

      async passRun(id) {
        const { space, record, run } = runOf(id)
        writeTask(space, id, { ...record, run: { ...run, passed: stamp() } })
        done({ tasks: [id] })
      },

      async takeRun(id) {
        const { space, record, run } = runOf(id)
        const agent = record.agent
        if (!agent) throw new Error(`Task ${id} has no agent`)
        if (agent.runnerUser === actor.user && agent.runnerDevice === actor.device) return 'taken'
        // One copy decides at once: the first take of a run its runner left stands, and leaves it
        // with a fresh heartbeat, so a second take finds it running again.
        if (!runTakeable(run, now())) return 'lost'
        const at = stamp()
        writeTask(
          space,
          id,
          {
            ...record,
            agent: { ...agent, runnerUser: actor.user, runnerDevice: actor.device },
            run: {
              ...run,
              claim: { user: actor.user, device: actor.device, at: at.at },
              passed: null,
              heartbeatAt: at.at
            }
          },
          [{ kind: 'taken', from: agent.runnerUser, ...at }]
        )
        done({ tasks: [id] })
        return 'taken'
      }
    }
  }

  return storeFor(options.actor ?? { user: LOCAL_USER, device: 'this-device' })
}
