/**
 * Forevector: opening what a task points at. The file comes to the front, from its open tab or
 * from the recent files, then the page shows and the frame is selected and zoomed to, as a chat
 * reference opens (`src/app/ai/chat/references/resolve.ts`).
 */
import { until } from '@vueuse/core'

import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/integration'
import type { EditorStore } from '@/app/editor/active-store'
import { focusNodesOnTheirPage } from '@/app/editor/selection/focus'
import {
  openRecentFileHandle,
  recentFileHandles,
  type RecentFileHandle
} from '@/app/forevector/file-recents'
import type { FileKey, TaskTarget } from '@/app/forevector/work/types'
import { recentFiles, type RecentDocument } from '@/app/recent-files/store'
import { openRecentDocument } from '@/app/recent-files/workspace'
import { getActiveStore, getTabsSnapshot, switchTab } from '@/app/tabs/state'

import { taskFileKey, type TargetLevel } from './target'

/** How long a file just opened may take to be ready before its frame is looked for. */
const READY_WAIT_MS = 15_000

/** A recent file's key, as `taskFileKey` gives it once the file is open. */
export function recentFileKey(document: RecentDocument): FileKey {
  if (document.kind === 'local') return `file:${document.path}`
  if (document.providerId === CLOUD_STORAGE_PROVIDER_ID) return document.documentId
  return `storage:${JSON.stringify([document.providerId, document.documentId])}`
}

function openTabOf(fileKey: FileKey) {
  return getTabsSnapshot().find(
    (tab) => tab.kind === 'document' && taskFileKey(tab.store) === fileKey
  )
}

function recentOf(fileKey: FileKey): RecentDocument | undefined {
  return recentFiles.value.find((document) => recentFileKey(document) === fileKey)
}

/**
 * Forevector: a file the browser opened from a handle, listed in Home's Recents under its key
 * (`file:<uuid>`), which its tab goes by too (`@/app/document/identity`).
 */
function recentHandleOf(fileKey: FileKey): RecentFileHandle | undefined {
  return recentFileHandles.value.find((entry) => entry.id === fileKey)
}

/** The file's name, from its open tab or the recent files; null when neither knows it. */
export function fileLabelOf(fileKey: FileKey): string | null {
  return (
    openTabOf(fileKey)?.store.state.documentName ??
    recentOf(fileKey)?.name ??
    recentHandleOf(fileKey)?.name ??
    null
  )
}

/** Whether the file can be brought to the front: it is open, or listed among recent files. */
export function canOpenFile(fileKey: FileKey): boolean {
  return (
    openTabOf(fileKey) !== undefined ||
    recentOf(fileKey) !== undefined ||
    recentHandleOf(fileKey) !== undefined
  )
}

/** One level of where a task points, as its detail lists it. */
export interface TargetLink {
  readonly level: TargetLevel
  /** The target as far as this level. */
  readonly target: TaskTarget
  /** Its name: from the open file, or the task's label for the innermost level; null if unknown. */
  readonly label: string | null
}

function innermostLevel(target: TaskTarget): TargetLevel {
  if (target.nodeId) return 'node'
  return target.pageId ? 'page' : 'file'
}

/** The file, page and frame a task points at, outermost first, named as well as is known. */
export function targetLinks(target: TaskTarget): TargetLink[] {
  const graph = openTabOf(target.fileKey)?.store.graph
  const innermost = innermostLevel(target)
  const named = (level: TargetLevel, id: string | undefined) =>
    (id ? graph?.getNode(id)?.name : undefined) ?? (level === innermost ? target.label : null)
  const file = { fileKey: target.fileKey, label: target.label }
  const links: TargetLink[] = [
    {
      level: 'file',
      target: file,
      label: fileLabelOf(target.fileKey) ?? (innermost === 'file' ? target.label : null)
    }
  ]
  if (target.pageId) {
    links.push({
      level: 'page',
      target: { ...file, pageId: target.pageId },
      label: named('page', target.pageId)
    })
    if (target.nodeId)
      links.push({ level: 'node', target: { ...target }, label: named('node', target.nodeId) })
  }
  return links
}

/** The open file's store, from its tab or by opening it; null when it cannot be found. */
async function bringFileToFront(fileKey: FileKey): Promise<EditorStore | null> {
  const open = openTabOf(fileKey)
  if (open) {
    switchTab(open.id)
    return open.store
  }
  const recent = recentOf(fileKey)
  const handle = recent ? undefined : recentHandleOf(fileKey)
  if (recent) await openRecentDocument(recent)
  else if (handle) await openRecentFileHandle(handle)
  else return null
  const store = getActiveStore()
  await until(() => store.state.preparation).toBe(null, { timeout: READY_WAIT_MS })
  return taskFileKey(store) === fileKey ? store : null
}

/**
 * Brings the target's file to the front, then shows its page and selects and zooms to its frame.
 * False when the file could not be found.
 */
export async function openTaskTarget(target: TaskTarget): Promise<boolean> {
  const store = await bringFileToFront(target.fileKey)
  if (!store) return false
  if (target.nodeId && (await focusNodesOnTheirPage(store, [target.nodeId]))) return true
  if (target.pageId && store.graph.getNode(target.pageId)?.type === 'CANVAS')
    await store.switchPage(target.pageId)
  return true
}
