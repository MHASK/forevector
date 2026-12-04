/**
 * Forevector: the one key a file the browser opened from a handle goes by, `file:<uuid>`,
 * everywhere: Home's Recents (`file-recents.ts`), the editor's document identity
 * (`@/app/document/identity`), tasks, branches and the chat. The handle is kept in IndexedDB under
 * it, so the same file, picked or dropped again, finds its key again (`isSameEntry`). A desktop
 * file goes by its path instead (`file:<path>`), which never looks like one of these.
 *
 * A file in the origin's private storage, as the welcome file, is kept by its path there instead
 * of its handle: Chromium crashes reading such a handle back from IndexedDB in a private window.
 */
import type { DBSchema } from 'idb'

import { connectAppDatabase, defineAppDatabase } from '@/app/storage/idb'

/** A file in the origin's private storage, by the names of its folders and its own. */
interface PrivateFile {
  privatePath: string[]
}

interface HandleDatabase extends DBSchema {
  handles: { key: string; value: FileSystemFileHandle | PrivateFile }
}

export const fileHandleDatabase = connectAppDatabase(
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

const FILE_HANDLE_KEY = /^file:[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu

/** Whether a file key names a file kept by its handle, not by a path. */
export function isFileHandleKey(key: string): boolean {
  return FILE_HANDLE_KEY.test(key)
}

/** One at a time, so a file looked up twice at once gets one key. */
let finding: Promise<unknown> = Promise.resolve()

/** Where the file sits in the origin's private storage, or null for a file anywhere else. */
export async function privatePathOf(file: FileSystemFileHandle): Promise<string[] | null> {
  if (typeof navigator === 'undefined' || !('storage' in navigator)) return null
  if (!('getDirectory' in navigator.storage)) return null
  try {
    return await (await navigator.storage.getDirectory()).resolve(file)
  } catch {
    return null
  }
}

async function privateFile(path: readonly string[]): Promise<FileSystemFileHandle | null> {
  const name = path.at(-1)
  if (!name) return null
  try {
    let folder = await navigator.storage.getDirectory()
    for (const part of path.slice(0, -1)) folder = await folder.getDirectoryHandle(part)
    return await folder.getFileHandle(name)
  } catch {
    return null
  }
}

function samePath(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((part, index) => part === b[index])
}

async function findKey(file: FileSystemFileHandle): Promise<string> {
  const path = await privatePathOf(file)
  const database = await fileHandleDatabase.open()
  for (const key of await database.getAllKeys('handles')) {
    const kept = await database.get('handles', key)
    if (!kept) continue
    if ('privatePath' in kept) {
      if (path && samePath(kept.privatePath, path)) return key
      continue
    }
    // A file in private storage is never one picked or dropped from elsewhere.
    if (path) continue
    try {
      if (await kept.isSameEntry(file)) return key
    } catch {
      console.warn('[Files] Could not compare a kept file handle')
    }
  }
  const key = `file:${crypto.randomUUID()}`
  await database.put('handles', path ? { privatePath: path } : file, key)
  return key
}

/** The file's key: the one it had before, or a new one, keeping its handle under it. */
export function fileHandleKey(file: FileSystemFileHandle): Promise<string> {
  const run = finding.then(() => findKey(file))
  finding = run.catch(() => undefined)
  return run
}

/** The handle kept under a key, or null when this browser no longer has it. */
export async function fileHandleOf(key: string): Promise<FileSystemFileHandle | null> {
  if (!isFileHandleKey(key)) return null
  const kept = await (await fileHandleDatabase.open()).get('handles', key)
  if (!kept) return null
  return 'privatePath' in kept ? privateFile(kept.privatePath) : kept
}
