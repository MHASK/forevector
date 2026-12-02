/**
 * Forevector: files the browser opened from a handle (picked with Open or Import, or dropped) in
 * Home's Recents, as Figma lists every file viewed. The desktop lists files by path instead
 * (`@/app/recent-files`); a browser has no path, but IndexedDB can keep the handle, and the
 * browser asks again for access when the file is opened from the list.
 */
import { useLocalStorage } from '@vueuse/core'
import type { DBSchema } from 'idb'
import { computed, watch } from 'vue'

import type { DocumentKind } from '@open-pencil/scene-graph'

import { handleAccess } from '@/app/forevector/handle-access'
import { openDesignFile } from '@/app/shell/menu/files'
import { connectAppDatabase, defineAppDatabase } from '@/app/storage/idb'
import { activeTab } from '@/app/tabs'

export interface RecentFileHandle {
  id: string
  /** The document's name, as its tab shows it. */
  name: string
  /** When it was last in front, as an ISO time. */
  viewedAt: string
  /** A design, a board, or slides, once the file was read. */
  kind?: DocumentKind
}

const LIMIT = 50

export const recentFileHandles = useLocalStorage<RecentFileHandle[]>(
  'forevector:recent-file-handles',
  []
)

interface HandleDatabase extends DBSchema {
  handles: { key: string; value: FileSystemFileHandle }
}

const handles = connectAppDatabase(
  defineAppDatabase<HandleDatabase>({
    name: 'forevector-file-handles',
    version: 1,
    callbacks: {
      upgrade(database) {
        if (!database.objectStoreNames.contains('handles')) database.createObjectStore('handles')
      }
    }
  })
)

/** The id a file is kept under: the one it had before, or a new one. */
async function handleId(file: FileSystemFileHandle): Promise<string> {
  const database = await handles.open()
  for (const key of await database.getAllKeys('handles')) {
    const kept = await database.get('handles', key)
    if (kept && (await kept.isSameEntry(file))) return key
  }
  const id = `file:${crypto.randomUUID()}`
  await database.put('handles', file, id)
  return id
}

/** Lists one at a time, so a file listed twice at once is found the second time. */
let listing: Promise<unknown> = Promise.resolve()

/** Puts a file first in Recents; the oldest past the limit leave, handles and all. */
export function rememberFileHandle(
  file: FileSystemFileHandle,
  document: { name: string; kind?: DocumentKind }
): Promise<void> {
  const run = listing.then(() => listFile(file, document))
  listing = run.catch(() => undefined)
  return run
}

async function listFile(
  file: FileSystemFileHandle,
  document: { name: string; kind?: DocumentKind }
): Promise<void> {
  const id = await handleId(file)
  const entry: RecentFileHandle = { id, viewedAt: new Date().toISOString(), ...document }
  const listed = [entry, ...recentFileHandles.value.filter((kept) => kept.id !== id)]
  recentFileHandles.value = listed.slice(0, LIMIT)
  const database = await handles.open()
  for (const dropped of listed.slice(LIMIT)) await database.delete('handles', dropped.id)
}

/** Takes a file off Recents; the file stays where it is. */
export async function forgetFileHandle(id: string): Promise<void> {
  recentFileHandles.value = recentFileHandles.value.filter((entry) => entry.id !== id)
  await (await handles.open()).delete('handles', id)
}

/**
 * Opens a listed file in a tab that saves back to it, asking again for access where the browser
 * wants it; run it from the click, as the browser asks only then.
 */
export async function openRecentFileHandle(entry: RecentFileHandle): Promise<void> {
  const file = await (await handles.open()).get('handles', entry.id)
  if (!file) throw new Error('This file is no longer known here. Open it again.')
  if (!(await handleAccess(file)))
    throw new Error('Forevector needs access to this file to open it.')
  await openDesignFile(await file.getFile(), file)
}

/** Files listed in Recents, newest first. */
export const recentFileHandleList = computed(() =>
  recentFileHandles.value.toSorted((a, b) => b.viewedAt.localeCompare(a.viewedAt))
)

// Whenever a document read from a handle comes in front, it was viewed; a Save as that moves it
// to another file lists that one.
watch(
  () => {
    const tab = activeTab.value
    if (tab?.kind !== 'document' || tab.store.state.preparation) return null
    return { store: tab.store, name: tab.store.state.documentName }
  },
  (shown) => {
    if (!shown) return
    const { store, name } = shown
    const file = store.getDocumentFileHandle()
    if (!file || store.getDocumentFilePath()) return
    void rememberFileHandle(file, { name, kind: store.state.documentKind }).catch(
      (error: unknown) => console.warn('[Recents] Could not keep the file to open again:', error)
    )
  }
)
