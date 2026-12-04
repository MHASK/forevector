/**
 * Forevector: what the file header's branch menu shows for a tab (`BranchMenu.vue`): the line the
 * tab is on, main or a branch; the file's open branches, the person's own first, each with its
 * task and stage; the file's tasks that could start a branch; and why the branch in front cannot
 * merge yet, if it cannot, its clashes with main counted, and whether this person may edit it, for
 * the actions at the menu's top (`branchActions` in `reviews/header.ts`). In a peer-to-peer room,
 * also the branches the room lists that this device does not hold, to join live, and the branch a
 * branch's room is (`room-branches.ts`). Whether the tab is in any room, where main is edited live
 * by everyone there (`auto.ts`).
 */
import { computed, type ComputedRef } from 'vue'

import { roomForStore } from '@/app/collab/rooms'
import type { EditorStore } from '@/app/editor/session'
import { agentRole } from '@/app/forevector/teammates/role'
import { STATUS_STAGE } from '@/app/forevector/work/model'
import type { FileKey, Stage, Task, WorkStore } from '@/app/forevector/work/types'

import { branchesOf, mergeBlocks, openBranchesOf, taskStage } from '../model'
import type { Branch, MergeBlock } from '../types'
import { peerRoomOf, roomBranchesIn, roomBranchSelf, type RoomBranch } from './room-branches'
import { branchShownIn, mainKeyOf } from './tabs'

export interface BranchRow {
  readonly branch: Branch
  readonly task: Task | null
  readonly stage: Stage
  readonly mine: boolean
  readonly current: boolean
}

export interface BranchMenuState {
  /** Main's file key, or null for a document that is no saved file. */
  readonly fileKey: FileKey | null
  /** The branch the tab shows, or null on main. */
  readonly current: Branch | null
  readonly rows: readonly BranchRow[]
  /** The file's tasks with no open branch and not ended, which Start would branch. */
  readonly startable: readonly Task[]
  /** Why the branch in front cannot be merged by this person now, its clashes with main counted. */
  readonly blocks: readonly MergeBlock[]
  /** Whether this person may edit the tab's document, so resolve and merge. */
  readonly canEdit: boolean
  /** Open branches main's room lists that this device does not hold, each joined live. */
  readonly roomRows: readonly RoomBranch[]
  /** The branch the tab's room is, when the tab joined a branch's room this device does not hold. */
  readonly roomCurrent: RoomBranch | null
  /** The tab is in a room: a shared file, whose main everyone there edits live. */
  readonly shared: boolean
}

/** Tasks no branch is open for that have not ended, newest first. */
function startableTasks(work: WorkStore, fileKey: FileKey): Task[] {
  const snapshot = work.snapshot.value
  const branches = branchesOf(snapshot)
  return [...snapshot.tasks.values()]
    .filter((task) => task.target?.fileKey === fileKey && !task.archived)
    .filter((task) => ['backlog', 'in-progress'].includes(STATUS_STAGE[task.status]))
    .filter((task) => !task.branch || branches.get(task.branch)?.state !== 'open')
    .toSorted((a, b) => b.createdAt - a.createdAt)
}

/** The branch menu's state for `store`; `clashes` is how many layers its branch clashes on. */
export function useBranchMenu(
  store: EditorStore,
  work: WorkStore,
  clashes: () => number = () => 0
): ComputedRef<BranchMenuState> {
  return computed(() => {
    // The tab's identity is read from its source, which the name changes with.
    void store.state.documentName
    const snapshot = work.snapshot.value
    const shown = branchShownIn(store)
    const current = shown ? (branchesOf(snapshot).get(shown) ?? null) : null
    const fileKey = current?.fileKey ?? mainKeyOf(store)
    if (!fileKey) {
      return {
        fileKey: null,
        current: null,
        rows: [],
        startable: [],
        blocks: [],
        canEdit: agentRole(store) === 'edit',
        roomRows: [],
        roomCurrent: null,
        shared: roomForStore(store) !== undefined
      }
    }
    const room = peerRoomOf(store)
    const roomCurrent = !current && room ? roomBranchSelf(room.ydoc).value : null
    const me = work.actor.user
    const rows = openBranchesOf(snapshot, fileKey)
      .map((branch): BranchRow => {
        const task = snapshot.tasks.get(branch.taskId) ?? null
        return {
          branch,
          task,
          stage: task ? taskStage(task, branch) : 'in-progress',
          mine: branch.createdBy === me,
          current: branch.id === current?.id
        }
      })
      .toSorted((a, b) => Number(b.mine) - Number(a.mine))
    const held = new Set(rows.map((row) => row.branch.id))
    const roomRows = room
      ? roomBranchesIn(room.ydoc).value.filter(
          (branch) =>
            branch.state === 'open' &&
            branch.room !== null &&
            !held.has(branch.id) &&
            branch.id !== roomCurrent?.id
        )
      : []
    return {
      fileKey,
      current,
      rows,
      startable: roomCurrent ? [] : startableTasks(work, fileKey),
      blocks: current ? mergeBlocks(current, { kind: 'person' }, clashes(), me) : [],
      canEdit: agentRole(store) === 'edit',
      roomRows,
      roomCurrent,
      shared: roomForStore(store) !== undefined
    }
  })
}
