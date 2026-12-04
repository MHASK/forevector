/**
 * Forevector: branches of a document in a peer-to-peer room, where the room's members see them.
 * A room has no project space to keep branch records in, so the room's own shared document
 * carries them, beside the design:
 *
 * - main's room lists its branches (`fv:branches`, by id): name, task, stage, state, who, and the
 *   branch's own room, which anyone in main's room joins from the branch menu ("Join live");
 * - a branch's room says it is one (`fv:branch`), so a tab in it shows the branch's name, takes
 *   edits as the branch's (no auto-branch), and its main row goes back to main's room.
 *
 * The full record stays in the forking device's space (its rounds, reviews, snapshots); a room's
 * copy is what its members need to find and join it. A device not in main's room reaches it in a
 * tab behind the one in front (`holdRoom`), which never moves the person's view.
 */
import * as v from 'valibot'
import { shallowRef, watch, type ShallowRef } from 'vue'
import type * as Y from 'yjs'

import { isCloudBinding } from '@/app/cloud/integration'
import { useCollabIdentity } from '@/app/collab/identity'
import { joinRoom, leaveRoom, roomById, roomForStore } from '@/app/collab/rooms'
import type { RoomSession } from '@/app/collab/session'
import type { EditorStore } from '@/app/editor/session'
import { stageSchema } from '@/app/forevector/work/schema'
import type { Task, WorkStore } from '@/app/forevector/work/types'
import { closeTab, getActiveTabId, getTabForStore } from '@/app/tabs'

import { branchesOf, taskStage } from '../model'
import type { Branch, BranchId } from '../types'

const MAIN_BRANCHES = 'fv:branches'
const BRANCH_SELF = 'fv:branch'
const SELF_KEY = 'record'

/** How long a room joined behind may take to bring its document or a peer. */
const ROOM_JOIN_TIMEOUT_MS = 20_000
/** How long a write stays in a room before the tab leaves, for the room to send it on. */
const ROOM_SETTLE_MS = 1500
/**
 * How long a room joined behind stays after its last use: for the room to send its last write
 * on, and for the next step of the same merge to find it.
 */
const ROOM_LINGER_MS = 8000

const roomBranchSchema = v.object({
  id: v.string(),
  name: v.string(),
  /** The branch's own room, which joining opens; null until it is shared. */
  room: v.nullable(v.string()),
  mainRoom: v.string(),
  task: v.nullable(v.object({ handle: v.string(), title: v.string() })),
  stage: stageSchema,
  state: v.picklist(['open', 'merged', 'closed']),
  /** Who made it: their user id and their name in rooms. */
  by: v.string(),
  byName: v.string(),
  at: v.number()
})

export type RoomBranch = v.InferOutput<typeof roomBranchSchema>

function parse(value: unknown): RoomBranch | null {
  const parsed = v.safeParse(roomBranchSchema, value)
  return parsed.success ? parsed.output : null
}

const listed = new WeakMap<Y.Doc, ShallowRef<readonly RoomBranch[]>>()
const selves = new WeakMap<Y.Doc, ShallowRef<RoomBranch | null>>()

/** The branches main's room lists, newest first, kept up to date. */
export function roomBranchesIn(ydoc: Y.Doc): ShallowRef<readonly RoomBranch[]> {
  const known = listed.get(ydoc)
  if (known) return known
  const map = ydoc.getMap<unknown>(MAIN_BRANCHES)
  const read = () =>
    [...map.values()]
      .map(parse)
      .filter((branch): branch is RoomBranch => branch !== null)
      .toSorted((a, b) => b.at - a.at)
  const list = shallowRef(read())
  map.observe(() => {
    list.value = read()
  })
  listed.set(ydoc, list)
  return list
}

/** The branch a room is, when it is one, kept up to date. */
export function roomBranchSelf(ydoc: Y.Doc): ShallowRef<RoomBranch | null> {
  const known = selves.get(ydoc)
  if (known) return known
  const map = ydoc.getMap<unknown>(BRANCH_SELF)
  const self = shallowRef(parse(map.get(SELF_KEY)))
  map.observe(() => {
    self.value = parse(map.get(SELF_KEY))
  })
  selves.set(ydoc, self)
  return self
}

/** Lists a branch in main's room, or updates it there. */
export function listRoomBranch(ydoc: Y.Doc, branch: RoomBranch): void {
  ydoc.transact(() => ydoc.getMap<unknown>(MAIN_BRANCHES).set(branch.id, { ...branch }))
}

/** Marks a room as the branch's own. */
export function markBranchRoom(ydoc: Y.Doc, branch: RoomBranch): void {
  ydoc.transact(() => ydoc.getMap<unknown>(BRANCH_SELF).set(SELF_KEY, { ...branch }))
}

/** The peer-to-peer room a tab is in, if any. */
export function peerRoomOf(store: EditorStore): RoomSession | null {
  const session = roomForStore(store)
  return session && !isCloudBinding(store.getStorageBinding()) ? session : null
}

/** The branch a tab's room is, when the tab is in a branch's room. */
export function branchRoomOf(store: EditorStore): RoomBranch | null {
  const session = peerRoomOf(store)
  return session ? roomBranchSelf(session.ydoc).value : null
}

/** A room this device is in for a while: its session, and the release when done with it. */
export interface RoomLease {
  readonly session: RoomSession
  release(): Promise<void>
}

interface Behind {
  readonly session: RoomSession
  users: number
  linger: ReturnType<typeof setTimeout> | null
}

/** Rooms joined behind, by room id. */
const behind = new Map<string, Behind>()

function waitFor(ready: () => boolean, subscribe: (wake: () => void) => () => void) {
  return new Promise<boolean>((resolve) => {
    if (ready()) {
      resolve(true)
      return
    }
    const stop = subscribe(() => {
      if (!ready()) return
      finish(true)
    })
    const timer = setTimeout(() => finish(ready()), ROOM_JOIN_TIMEOUT_MS)
    function finish(done: boolean) {
      clearTimeout(timer)
      stop()
      resolve(done)
    }
  })
}

async function leaveBehind(roomId: string, entry: Behind) {
  if (behind.get(roomId) !== entry) return
  behind.delete(roomId)
  const tab = getTabForStore(entry.session.store)
  // A tab the person brought to the front is theirs now, and stays in the room.
  if (tab && tab.id === getActiveTabId()) return
  leaveRoom(entry.session)
  if (tab) await closeTab(tab.id, 'discard')
}

/**
 * The room `roomId`: a tab of this device already in it, else the room joined in a tab behind the
 * one in front, left a while after its last release. `needsDocument` waits for the room's
 * document to arrive; otherwise for a peer to answer, if one comes in time.
 */
export async function holdRoom(
  roomId: string,
  { name, needsDocument }: { name: string; needsDocument: boolean }
): Promise<RoomLease> {
  const open = roomById(roomId)
  const joined = behind.get(roomId)
  if (open && (!joined || joined.session !== open)) {
    return { session: open, release: () => Promise.resolve() }
  }
  let entry = joined
  if (!entry) {
    const session = joinRoom(roomId, { tabName: name, background: true })
    if (!session) throw new Error('This room cannot be joined')
    entry = { session, users: 0, linger: null }
    behind.set(roomId, entry)
  }
  const held = entry
  held.users++
  if (held.linger) clearTimeout(held.linger)
  held.linger = null
  const { session } = held
  const follow = (wake: () => void) => {
    const stopSynced = session.onSynced(wake)
    const stopWatch = watch([session.hasDocument, session.peers], wake)
    return () => {
      stopSynced()
      stopWatch()
    }
  }
  const ready = await waitFor(
    needsDocument
      ? () => session.hasDocument.value
      : () => session.peers.value.length > 0 || session.hasDocument.value,
    follow
  )
  let released = false
  const release = async () => {
    if (released) return
    released = true
    held.users--
    if (held.users > 0) return
    held.linger = setTimeout(() => void leaveBehind(roomId, held), ROOM_LINGER_MS)
  }
  if (needsDocument && !ready) {
    await release()
    throw new Error('No one in the room has its document now, and this device keeps no copy')
  }
  return { session, release }
}

/** Runs `use` with the room held, then lets go of it. */
export async function withRoom<T>(
  roomId: string,
  options: { name: string; needsDocument: boolean },
  use: (session: RoomSession) => T | Promise<T>
): Promise<T> {
  const lease = await holdRoom(roomId, options)
  try {
    return await use(lease.session)
  } finally {
    await lease.release()
  }
}

/** Waits for a write to reach the room's peers before its tab leaves. */
export function settleRoom(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ROOM_SETTLE_MS)
  })
}

/** What main's room lists for `branch`, or null for a branch of any other main. */
export function roomRecordOf(branch: Branch, task: Task | null, byName: string): RoomBranch | null {
  if (!branch.mainRoom) return null
  return {
    id: branch.id,
    name: branch.name,
    room: branch.room ?? null,
    mainRoom: branch.mainRoom,
    task: task ? { handle: task.handle, title: task.title } : null,
    stage: task ? taskStage(task, branch) : 'in-progress',
    state: branch.state,
    by: branch.createdBy,
    byName,
    at: branch.createdAt
  }
}

/** The person's name as rooms show it. */
export function roomPersonName(): string {
  return useCollabIdentity().name.value
}

/** Marks the branch's own room, when this device is in it, with how the branch is now. */
export function markOwnRoom(work: WorkStore, branch: Branch): void {
  const own = branch.room ? roomById(branch.room) : undefined
  if (!own) return
  const task = work.snapshot.value.tasks.get(branch.taskId) ?? null
  const listed = roomBranchSelf(own.ydoc).value
  const record = roomRecordOf(branch, task, listed?.byName ?? roomPersonName())
  if (record) markBranchRoom(own.ydoc, record)
}

/**
 * Tells main's room, and the branch's own room when this device is in it, how a branch of a
 * peer-to-peer room's document is now: its stage, and whether it was merged or closed.
 */
export async function announceBranch(work: WorkStore, id: BranchId): Promise<void> {
  const snapshot = work.snapshot.value
  const branch = branchesOf(snapshot).get(id)
  if (!branch?.mainRoom) return
  const task = snapshot.tasks.get(branch.taskId) ?? null
  await withRoom(
    branch.mainRoom,
    { name: task?.target?.label ?? branch.name, needsDocument: false },
    (session) => {
      const listed = roomBranchesIn(session.ydoc).value.find((known) => known.id === id)
      const record = roomRecordOf(branch, task, listed?.byName ?? roomPersonName())
      if (record) listRoomBranch(session.ydoc, record)
    }
  )
  markOwnRoom(work, branch)
}
