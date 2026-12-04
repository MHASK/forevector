/**
 * Forevector: the spaces the work store holds, and how each syncs. The device space is always
 * there; a project space comes and goes with the person's projects on the server Home shows
 * (`WorkLink.session`), opens from the device copy at once, then pulls from the server and joins
 * its editors' room once the server names it.
 */
import { useIntervalFn } from '@vueuse/core'
import { effectScope, shallowRef, watch, type ShallowRef } from 'vue'
import type * as Y from 'yjs'

import { MINUTE_MS } from '@open-pencil/std/timing'

import {
  changedReviews,
  readReviewSummaries,
  reviewsRoot,
  type ReviewSummary
} from '@/app/forevector/reviews/space'
import { branchesRoot, changedBranches, readBranches } from '@/app/forevector/versions/space'
import type { BranchId, BranchRecord } from '@/app/forevector/versions/types'
import { IS_BROWSER } from '@/constants'

import { DEVICE_SPACE, projectSpaceId } from './model'
import { changedIn, ensureMeta, readFiles, readMeta, readTasks, type SpaceMeta } from './space/doc'
import { projectKey, taskNumbers } from './space/handles'
import { openSpaceDocs, type HeldSpaceDocs } from './space/open'
import { changedPreviews } from './space/previews'
import type { WorkLink, WorkProject, WorkRoom } from './sync/link'
import { joinSpacePeers, type SpacePeers, type SpacePresence } from './sync/peers'
import { createServerSync, type ServerSync, type ServerSyncState } from './sync/server'
import type { JoinSpaceRoom } from './sync/transport'
import type {
  FileKey,
  FileRecord,
  Space,
  SpaceId,
  TaskId,
  TaskRecord,
  WorkActor,
  WorkChange
} from './types'

/** How one space syncs now: with the server (`off` for the device space), and how many peers. */
export interface WorkSpaceSync {
  readonly space: SpaceId
  readonly server: ServerSyncState | 'off'
  readonly peers: number
}

export interface WorkSyncState {
  readonly spaces: readonly WorkSpaceSync[]
}

type HeldProject = WorkProject & { readonly serverId: string }

/** A space this store holds, its documents and what was last read of them. */
export interface Held {
  info: Space
  readonly docs: HeldSpaceDocs
  files: Map<FileKey, FileRecord>
  tasks: Map<TaskId, TaskRecord>
  /** Forevector versions: the space's branch records (`@/app/forevector/versions/space`). */
  branches: Map<BranchId, BranchRecord>
  /** Forevector reviews: the space's review summaries (`@/app/forevector/reviews/space`). */
  reviews: Map<string, ReviewSummary>
  numbers: Map<TaskId, number>
  readonly project: HeldProject | null
  server: ServerSync | null
  peers: SpacePeers | null
  roomId: string | null
  closed: boolean
}

export interface HeldSpacesOptions {
  /** Where the spaces are kept, which the store reads. */
  readonly held: Map<SpaceId, Held>
  readonly persist: boolean
  readonly link: WorkLink | null
  readonly joinRoom: JoinSpaceRoom | null
  readonly admits: ((projectId: string, presence: SpacePresence | null) => boolean) | null
  readonly pushDebounceMs: number | undefined
  readonly actor: () => WorkActor
  /** The origin of the store's own writes. */
  readonly local: symbol
  /** Something in a space changed; the store reads it again and tells its subscribers. */
  readonly changed: (change: WorkChange) => void
}

type ChangeHint = Omit<WorkChange, 'remote'> & { remote?: boolean }

export function holdSpaces(options: HeldSpacesOptions) {
  const { link, local, held } = options
  const sync = shallowRef<WorkSyncState>({ spaces: [] })
  const loading: Promise<void>[] = []
  const scope = effectScope(true)

  const changed = (hint: ChangeHint) => options.changed({ ...hint, remote: hint.remote ?? false })

  function publishSync() {
    sync.value = {
      spaces: [...held.values()].map((space) => ({
        space: space.info.id,
        server: space.server?.state() ?? 'off',
        peers: space.peers?.peers().length ?? 0
      }))
    }
  }

  function follow(space: Held) {
    const { roots, previews } = space.docs
    roots.doc.on('afterTransaction', (transaction: Y.Transaction) => {
      const { files, tasks, meta } = changedIn(roots, transaction)
      const branches = changedBranches(roots.doc, transaction)
      const reviews = changedReviews(roots.doc, transaction)
      if (!files.size && !tasks.size && !meta && !branches.size && !reviews) return
      if (branches.size) space.branches = readBranches(roots.doc)
      if (reviews) space.reviews = readReviewSummaries(roots.doc)
      if (files.size) space.files = readFiles(roots)
      if (tasks.size) {
        space.tasks = readTasks(roots)
        space.numbers = taskNumbers(space.tasks)
      }
      const key = readMeta(roots)?.key
      if (meta && key && key !== space.info.key) space.info = { ...space.info, key }
      changed({
        files: [...files],
        tasks: [...tasks],
        branches: [...branches],
        ...(reviews ? { reviews } : {}),
        spaces: meta,
        remote: transaction.origin !== local
      })
    })
    // A preview arriving from a peer redraws the files that show it.
    previews.on('afterTransaction', (transaction: Y.Transaction) => {
      if (transaction.origin === local) return
      const hashes = new Set(changedPreviews(previews, transaction))
      if (!hashes.size) return
      const files = [...space.files]
        .filter(([, record]) => record.previewHash !== null && hashes.has(record.previewHash))
        .map(([key]) => key)
      if (files.length) changed({ files, tasks: [], spaces: false, remote: true })
    })
  }

  function hold(info: Space, project: HeldProject | null, meta: SpaceMeta): Held {
    const space: Held = {
      info,
      docs: openSpaceDocs(info.id, options.persist),
      files: new Map(),
      tasks: new Map(),
      branches: new Map(),
      reviews: new Map(),
      numbers: new Map(),
      project,
      server: null,
      peers: null,
      roomId: null,
      closed: false
    }
    // Forevector versions: the branches root is named before the space's copy loads, so the load's
    // changes to it are seen as its own (a root first named later is another object).
    branchesRoot(space.docs.roots.doc)
    reviewsRoot(space.docs.roots.doc)
    follow(space)
    held.set(info.id, space)
    const loaded = (async () => {
      await space.docs.loaded
      if (space.closed) return
      ensureMeta(space.docs.roots, meta)
      const key = readMeta(space.docs.roots)?.key
      if (key && key !== space.info.key) {
        space.info = { ...space.info, key }
        changed({ files: [], tasks: [], spaces: true })
      }
      if (project) startServerSync(space, project)
    })()
    loading.push(loaded)
    return space
  }

  async function release(space: Held) {
    space.closed = true
    held.delete(space.info.id)
    space.server?.close()
    await space.peers?.close()
    await space.docs.close()
  }

  function leaveRoom(space: Held) {
    void space.peers?.close()
    space.peers = null
    space.roomId = null
  }

  function joinRoom(space: Held, room: WorkRoom) {
    const { project } = space
    const { joinRoom: join, admits } = options
    if (!join || !project || space.closed || space.roomId === room.id) return
    leaveRoom(space)
    space.roomId = room.id
    space.peers = joinSpacePeers({
      roomId: room.id,
      room: join(room.id, room.key),
      space: space.docs.roots.doc,
      previews: space.docs.previews,
      actor: options.actor(),
      admits: (_peerId, presence) => admits?.(project.projectId, presence) ?? true,
      onPeers: publishSync
    })
    publishSync()
  }

  function startServerSync(space: Held, project: HeldProject) {
    if (!link) return
    space.server = createServerSync({
      link,
      serverId: project.serverId,
      projectId: project.projectId,
      doc: space.docs.roots.doc,
      debounceMs: options.pushDebounceMs,
      onPulled(pulled) {
        if (pulled.role !== space.info.role) {
          space.info = { ...space.info, role: pulled.role }
          changed({ files: [], tasks: [], spaces: true })
        }
        // Viewers get no room: they read the server's copy alone.
        if (pulled.room) joinRoom(space, pulled.room)
        else leaveRoom(space)
      },
      onState: publishSync
    })
    publishSync()
    void space.server.pull()
  }

  function holdProject(project: HeldProject) {
    const id = projectSpaceId(project.serverId, project.projectId)
    const key = projectKey(project.name)
    const info: Space = {
      id,
      kind: 'project',
      serverId: project.serverId,
      projectId: project.projectId,
      key,
      role: project.role
    }
    hold(info, project, { schema: 1, kind: 'project', projectId: project.projectId, key })
  }

  /** Holds a space for each of the session's projects, and lets go of the rest. */
  function followSession() {
    const session = link?.session.value ?? null
    const wanted = new Map<SpaceId, HeldProject>()
    if (session) {
      for (const project of session.projects) {
        const id = projectSpaceId(session.serverId, project.projectId)
        wanted.set(id, { ...project, serverId: session.serverId })
      }
    }
    let spaces = false
    for (const [id, space] of held) {
      if (id === DEVICE_SPACE || wanted.has(id)) continue
      void release(space)
      spaces = true
    }
    for (const [id, project] of wanted) {
      const space = held.get(id)
      if (!space) holdProject(project)
      // Until the space's own pull says, the project list's role stands.
      else if (space.info.role === project.role || space.server?.role()) continue
      else space.info = { ...space.info, role: project.role }
      spaces = true
    }
    if (spaces) {
      changed({ files: [], tasks: [], spaces: true })
      publishSync()
    }
  }

  async function refresh() {
    await Promise.all([...held.values()].flatMap((space) => space.server?.pull() ?? []))
  }

  hold({ id: DEVICE_SPACE, kind: 'device', serverId: null, projectId: null, key: 'ME' }, null, {
    schema: 1,
    kind: 'device',
    key: 'ME'
  })
  let watchers = 0
  const onOnline = () => void refresh()
  const pulls = scope.run(() => {
    if (link) watch(() => link.session.value, followSession, { immediate: true })
    return useIntervalFn(() => void refresh(), MINUTE_MS, { immediate: false })
  })
  if (IS_BROWSER) window.addEventListener('online', onOnline)
  publishSync()

  return {
    sync: sync as Readonly<ShallowRef<WorkSyncState>>,
    ready: Promise.all(loading).then(() => undefined),
    refresh,
    /** Pulls every minute while something watches; returns the stop. */
    watch() {
      watchers++
      if (watchers === 1) {
        void refresh()
        pulls?.resume()
      }
      let stopped = false
      return () => {
        if (stopped) return
        stopped = true
        watchers--
        if (watchers === 0) pulls?.pause()
      }
    },
    peersIn: (id: SpaceId) => held.get(id)?.peers?.peers() ?? [],
    async close() {
      scope.stop()
      if (IS_BROWSER) window.removeEventListener('online', onOnline)
      await Promise.all([...held.values()].map((space) => release(space)))
    }
  }
}
