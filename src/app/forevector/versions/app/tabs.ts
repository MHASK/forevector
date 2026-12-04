/**
 * Forevector: which tabs show a branch, and where each main file was opened from this session, so
 * the branch menu knows what the tab in front is and can open main again. A tab not listed shows
 * a file's main line.
 */
import { shallowRef } from 'vue'

import type { EditorStore } from '@/app/editor/session'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import type { FileKey } from '@/app/forevector/work/types'
import type { StorageDocumentBinding } from '@/app/integrations/storage/types'
import { getTabsSnapshot } from '@/app/tabs'

import type { BranchId } from '../types'

/** Each tab showing a branch, by its editor. */
export const branchTabs = shallowRef<ReadonlyMap<EditorStore, BranchId>>(new Map())

/** Marks a tab as showing a branch. */
export function showBranchIn(store: EditorStore, branch: BranchId): void {
  branchTabs.value = new Map(branchTabs.value).set(store, branch)
}

/** Lets go of a tab that closed or took another document. */
export function forgetTab(store: EditorStore): void {
  if (!branchTabs.value.has(store)) return
  const next = new Map(branchTabs.value)
  next.delete(store)
  branchTabs.value = next
}

/** The branch a tab shows, or null on a main line. */
export function branchShownIn(store: EditorStore): BranchId | null {
  return branchTabs.value.get(store) ?? null
}

/** The tab showing `branch`, if one is open. */
export function tabShowingBranch(branch: BranchId): EditorStore | null {
  const open = new Set(getTabsSnapshot().map((tab) => tab.store))
  for (const [store, shown] of branchTabs.value) {
    if (shown === branch && open.has(store)) return store
  }
  return null
}

/**
 * A main file's key, as the work store keys files and tasks point at them (`taskFileKey`): a Cloud
 * document's id, a file's path or handle, a stored document, or a draft's recovery id. Null for a
 * tab that shows a branch.
 */
export function mainKeyOf(store: EditorStore): FileKey | null {
  return branchShownIn(store) ? null : taskFileKey(store)
}

/** The open tab showing main of `fileKey`, if one is. */
export function tabShowingMain(fileKey: FileKey): EditorStore | null {
  for (const tab of getTabsSnapshot()) {
    if (tab.kind === 'document' && mainKeyOf(tab.store) === fileKey) return tab.store
  }
  return null
}

/**
 * Where a main was opened from, so it can be opened again once its tab became a branch: a device
 * file's path or handle, a stored document's binding, or a draft's recovery copy.
 */
export interface MainSource {
  readonly path: string | null
  readonly handle: FileSystemFileHandle | null
  readonly name: string
  readonly binding?: StorageDocumentBinding | null
  readonly recoveryId?: string | null
  /** The peer-to-peer room the tab was in, which is main. */
  readonly room?: string | null
}

const mainSources = new Map<FileKey, MainSource>()

export function rememberMainSource(fileKey: FileKey, source: MainSource): void {
  mainSources.set(fileKey, source)
}

export function mainSourceOf(fileKey: FileKey): MainSource | null {
  return mainSources.get(fileKey) ?? null
}
