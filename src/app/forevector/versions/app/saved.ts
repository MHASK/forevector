/**
 * Forevector: the tabs whose last save went to a branch, so the file header says so plainly (user,
 * 2026-12-04): "Saved to <branch> · the file on disk updates when you merge", with Review & merge.
 * No toast and no dialog: the line stays in the header until the tab's next edit.
 */
import { shallowRef } from 'vue'

import type { EditorStore } from '@/app/editor/session'

import type { BranchId } from '../types'
import { branchShownIn } from './tabs'

const savedOnBranch = shallowRef<ReadonlyMap<EditorStore, BranchId>>(new Map())

/** Notes where a save of `store` that succeeded went: its branch, or nowhere to tell on main. */
export function noteSave(store: EditorStore): void {
  const branch = branchShownIn(store)
  if ((savedOnBranch.value.get(store) ?? null) === branch) return
  const next = new Map(savedOnBranch.value)
  if (branch) next.set(store, branch)
  else next.delete(store)
  savedOnBranch.value = next
}

/** Lets go of a tab's save line, once it is edited again or leaves the branch. */
export function forgetSave(store: EditorStore): void {
  if (!savedOnBranch.value.has(store)) return
  const next = new Map(savedOnBranch.value)
  next.delete(store)
  savedOnBranch.value = next
}

/** The branch the tab's last save went to, while the header says so. */
export function branchSavedIn(store: EditorStore): BranchId | null {
  return savedOnBranch.value.get(store) ?? null
}
