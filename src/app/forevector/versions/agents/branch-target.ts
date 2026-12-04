/**
 * Forevector: the line a tab is on, as agents read it, so they tell the person plainly where saved
 * work went (user, 2026-12-04). Editing a file's main starts a branch of it, the file on disk
 * too: saves go to the branch, and the file changes only when a person merges it. Every tool
 * result's document target carries `branch`, `list_documents` lists it, and `get_branch` and
 * `list_branches` read more; none of it merges, as agents never merge (`mergeBlocks`).
 */
import type { EditorStore } from '@/app/editor/session'
import { useWorkStore } from '@/app/forevector/work/use'

import { branchShownIn, mainKeyOf, mainSourceOf } from '../app/tabs'
import { branchesOf, branchStage, MAIN_NAME, mergeBlocks, openBranchesOf } from '../model'
import type { Branch, BranchAuthor } from '../types'
import type { AgentBranch } from './tab-line'

const MAIN: AgentBranch = { name: MAIN_NAME, id: null, main: true }
const PERSON: BranchAuthor = { kind: 'person' }

/** The branch `store`'s tab shows, if its record is known. */
function shownBranch(store: EditorStore): Branch | null {
  const id = branchShownIn(store)
  return id ? (branchesOf(useWorkStore().snapshot.value).get(id) ?? null) : null
}

/**
 * The path of the file on disk a file key names, or null for one that is not such a file. A
 * key that is a handle's id (`file:<uuid>`) goes by the path main was opened from, if it had one.
 */
export function diskPathOf(fileKey: string): string | null {
  const source = mainSourceOf(fileKey)
  if (source) return source.path
  if (!fileKey.startsWith('file:')) return null
  const path = fileKey.slice('file:'.length)
  return /[/\\]/.test(path) ? path : null
}

/** The line `store`'s tab is on. */
export function branchOfTab(store: EditorStore): AgentBranch {
  const id = branchShownIn(store)
  if (!id) return MAIN
  const branch = shownBranch(store)
  const file = branch ? diskPathOf(branch.fileKey) : null
  return { name: branch?.name ?? id, id, main: false, ...(file ? { main_file: file } : {}) }
}

/**
 * What a save on a branch tells the agent to tell the person: where the work went and that the
 * file is as it was. Null on main.
 */
export function savedToBranchNote(store: EditorStore): string | null {
  const branch = branchOfTab(store)
  if (branch.main) return null
  const file = branch.main_file ? `${branch.main_file} is unchanged` : 'The file is unchanged'
  return (
    `Saved to branch "${branch.name}"; ${file} until a person merges the branch. ` +
    'Tell the person so; do not say the file was saved. Agents cannot merge.'
  )
}

/** A branch as `get_branch` and `list_branches` show it. */
function branchSummary(branch: Branch) {
  const task = useWorkStore().snapshot.value.tasks.get(branch.taskId)
  return {
    id: branch.id,
    name: branch.name,
    state: branch.state,
    stage: branchStage(branch)?.stage ?? 'not-edited',
    task: task ? { id: task.id, title: task.title } : { id: branch.taskId },
    author: branch.author.kind === 'agent' ? `agent: ${branch.author.label}` : 'person',
    review_rounds: branch.rounds.length,
    created_at: new Date(branch.createdAt).toISOString(),
    updated_at: new Date(branch.updatedAt).toISOString()
  }
}

/** Main's key for the file `store`'s tab shows, the tab on main or on a branch. */
function fileKeyOf(store: EditorStore): string | null {
  return shownBranch(store)?.fileKey ?? mainKeyOf(store)
}

function fileOf(fileKey: string | null) {
  const path = fileKey ? diskPathOf(fileKey) : null
  return path ? { path } : {}
}

/** `get_branch`: the tab's line, and on a branch, its task, stage and what its merge waits for. */
export function describeBranchOf(store: EditorStore): Record<string, unknown> {
  const line = branchOfTab(store)
  const branch = shownBranch(store)
  const fileKey = fileKeyOf(store)
  if (!branch) {
    const open = fileKey ? openBranchesOf(useWorkStore().snapshot.value, fileKey).length : 0
    return {
      branch: line,
      file: fileOf(fileKey),
      open_branches: open,
      note:
        'This tab shows main. The first edit to a file starts a branch of it; saves then go to ' +
        'the branch, and the file changes only when a person merges it.'
    }
  }
  return {
    branch: line,
    file: fileOf(fileKey),
    ...branchSummary(branch),
    // What a person's merge waits for; an agent never merges.
    merge_waits_for: mergeBlocks(branch, PERSON),
    note: savedToBranchNote(store)
  }
}

/** `list_branches`: the open branches of the file the tab shows, newest first. */
export function listBranchesOf(store: EditorStore): Record<string, unknown> {
  const fileKey = fileKeyOf(store)
  const open = fileKey ? openBranchesOf(useWorkStore().snapshot.value, fileKey) : []
  return {
    file: fileOf(fileKey),
    shown: branchOfTab(store),
    branches: open.map(branchSummary),
    note: 'A person reviews and merges a branch; agents cannot merge.'
  }
}
