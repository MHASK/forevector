/**
 * Canvas projects in Home's Recents, as Figma lists the files you viewed: every project that can
 * be opened again (a folder on this computer, a folder picked in the browser, a project served
 * from an address), newest first. A project kept only in memory, such as a new canvas never
 * saved or the sample, is not listed: there is nothing to open again.
 *
 * A folder picked in the browser is kept in IndexedDB, which can hold its handle; the browser asks
 * again for access when it is opened from the list.
 */
import { useLocalStorage } from '@vueuse/core'
import type { DBSchema } from 'idb'
import { computed, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import { cloudCanvasURL } from '@/app/cloud/integration'
import { handleAccess } from '@/app/forevector/handle-access'
import { connectAppDatabase, defineAppDatabase } from '@/app/storage/idb'

import { cloudLinkOf, loadCloudCanvas } from './cloud'
import {
  openDirectoryProject,
  openNativeProject,
  openURLProject,
  type CanvasProject
} from './project'
import { openProject, project, projectError, revision } from './state'
import { openCanvasTab, SHOWS_TABS } from './tabs'

export type RecentCanvasPlace =
  | { kind: 'native'; folder: string }
  | { kind: 'directory' }
  | { kind: 'url'; base: string }
  | { kind: 'cloud'; server: string; documentId: string }

export interface RecentCanvas {
  id: string
  name: string
  /** When it was last in front, as an ISO time. */
  viewedAt: string
  place: RecentCanvasPlace
}

const LIMIT = 50

export const recentCanvases = useLocalStorage<RecentCanvas[]>('forevector:recent-canvases', [])

interface HandleDatabase extends DBSchema {
  handles: { key: string; value: FileSystemDirectoryHandle }
}

const handles = connectAppDatabase(
  defineAppDatabase<HandleDatabase>({
    name: 'forevector-canvas-folders',
    version: 1,
    callbacks: {
      upgrade(database) {
        if (!database.objectStoreNames.contains('handles')) database.createObjectStore('handles')
      }
    }
  })
)

/** The id a picked folder is kept under: the one it had before, or a new one. */
async function handleId(root: FileSystemDirectoryHandle): Promise<string> {
  const database = await handles.open()
  const keys = await database.getAllKeys('handles')
  for (const key of keys) {
    const kept = await database.get('handles', key)
    if (kept && (await kept.isSameEntry(root))) return key
  }
  const id = `directory:${crypto.randomUUID()}`
  await database.put('handles', root, id)
  return id
}

/** Where a project can be opened again from, and its id there; null for one kept in memory. */
async function placeOf(
  current: CanvasProject
): Promise<{ id: string; place: RecentCanvasPlace } | null> {
  const { source } = current
  if (source.kind === 'native')
    return { id: `native:${source.folder}`, place: { kind: 'native', folder: source.folder } }
  if (source.kind === 'url')
    return { id: `url:${source.base}`, place: { kind: 'url', base: source.base } }
  if (source.kind === 'directory')
    return { id: await handleId(source.root), place: { kind: 'directory' } }
  const link = cloudLinkOf(current)
  if (link) return { id: `cloud:${link.documentId}`, place: { kind: 'cloud', ...link } }
  return null
}

const titleOf = (current: CanvasProject) => current.manifest.title?.trim() || 'Untitled canvas'

/** Puts a project first in Recents, or keeps its place when only its name changed. */
export async function rememberCanvas(current: CanvasProject, viewed = true): Promise<void> {
  const found = await placeOf(current).catch(() => null)
  if (!found) return
  if (current === project.value) frontId = found.id
  const before = recentCanvases.value.find((entry) => entry.id === found.id)
  const entry: RecentCanvas = {
    ...found,
    name: titleOf(current),
    viewedAt: viewed || !before ? new Date().toISOString() : before.viewedAt
  }
  const others = recentCanvases.value.filter((kept) => kept.id !== found.id)
  recentCanvases.value = viewed
    ? [entry, ...others].slice(0, LIMIT)
    : recentCanvases.value.map((kept) => (kept.id === found.id ? entry : kept))
}

/** Takes a project off Recents; its folder stays where it is. */
export async function forgetCanvas(id: string): Promise<void> {
  recentCanvases.value = recentCanvases.value.filter((entry) => entry.id !== id)
  if (id.startsWith('directory:')) await (await handles.open()).delete('handles', id)
}

/**
 * The picked folder a listed project lives in, with access asked for again where the browser
 * wants it; must run from a click, as the browser asks only then.
 */
export async function recentFolderHandle(id: string): Promise<FileSystemDirectoryHandle> {
  const root = await (await handles.open()).get('handles', id)
  if (!root) throw new Error('This folder is no longer known here. Open it again.')
  if (!(await handleAccess(root)))
    throw new Error('Forevector needs access to this folder to open it.')
  return root
}

/** Reads a listed project from where it lives. */
async function loadRecent(entry: RecentCanvas): Promise<CanvasProject> {
  const { place } = entry
  if (place.kind === 'native') return openNativeProject(place.folder)
  if (place.kind === 'url') return openURLProject(place.base)
  if (place.kind === 'cloud') return loadCloudCanvas(place)
  return openDirectoryProject(await recentFolderHandle(entry.id))
}

/**
 * Opens a listed project: in a tab of its own on the desktop, on the canvas page on the web
 * (`goToCanvas` goes there, to the address given or the bare page). Run it from the click, as a
 * picked folder asks for access only then.
 */
export function openRecentCanvas(entry: RecentCanvas, goToCanvas: (path?: string) => void): void {
  if (SHOWS_TABS) {
    openCanvasTab(entry.name, () => loadRecent(entry))
    return
  }
  // A team canvas opens at its own address, so a reload or a copied address keeps it.
  if (entry.place.kind === 'cloud') {
    const address = new URL(cloudCanvasURL(entry.place))
    goToCanvas(address.pathname + address.search)
    return
  }
  projectError.value = null
  void (async () => {
    try {
      openProject(await loadRecent(entry))
    } catch (error) {
      projectError.value = errorMessage(error)
    }
    goToCanvas()
  })()
}

/** Canvas projects listed in Recents, newest first. */
export const recentCanvasList = computed(() =>
  recentCanvases.value.toSorted((a, b) => b.viewedAt.localeCompare(a.viewedAt))
)

/** The listed id of the project in front, once known, to follow its renames. */
let frontId: string | null = null

// Whenever a project comes in front it is viewed; a rename keeps its place.
watch(project, (current) => {
  frontId = null
  if (current) void rememberCanvas(current)
})
watch(revision, () => {
  const current = project.value
  const listed = recentCanvases.value.find((entry) => entry.id === frontId)
  if (current && listed && listed.name !== titleOf(current)) void rememberCanvas(current, false)
})
