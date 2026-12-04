/**
 * Forevector: Home's Rename and Duplicate for a file on this device and for a file in a git
 * folder, which no storage provider renames. The desktop app gives the editor the new name beside
 * the file (`allow_sibling`, `git_place` in `desktop/src`); the file moves or is copied there, and
 * Recents and a tab that has the file open follow it. A git folder's move or copy is one commit.
 * Names keep to what every desktop system takes, as a git folder's do (`gitFolderName`).
 */
import { invoke } from '@tauri-apps/api/core'
import { readFile, rename, writeFile } from '@tauri-apps/plugin-fs'
import { basename, extname } from 'pathe'
import * as v from 'valibot'

import type { DocumentKind } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'
import { messageStores } from '@open-pencil/vue/i18n'

import {
  gitBinding,
  gitFileName,
  gitFolderName,
  gitFolderOf,
  GIT_FOLDER_SUFFIX,
  GIT_STORAGE_PROVIDER_ID
} from '@/app/forevector/git/binding'
import { commitMessage } from '@/app/forevector/git/message'
import { gitPlace, gitRewatch, gitUnwatch } from '@/app/forevector/git/native'
import { useWorkStore } from '@/app/forevector/work/use'
import { storageKey } from '@/app/home/files/sources'
import {
  sameStorageDocument,
  storageLocationOf,
  type StorageDocumentBinding
} from '@/app/integrations/storage'
import {
  recentDocumentIdOf,
  recentDocuments,
  rememberRecentFile,
  rememberRecentStorageDocument,
  type RecentDocument
} from '@/app/recent-files'
import { nextUniqueStorageName } from '@/app/storage/unique-name'
import { getTabsSnapshot } from '@/app/tabs'

/** The native answer for a name another file has. */
const TAKEN = 'taken'
/** How many numbered names a copy tries before giving up. */
const COPY_TRIES = 50

/** "Checkout" from `/work/Checkout.fig`. */
export function deviceFileName(path: string): string {
  const name = basename(path)
  return name.slice(0, name.length - extname(name).length) || name
}

/** A file's name as every desktop system takes it, as a git folder's is named. */
export function plainFileName(name: string): string {
  return gitFolderName(name).slice(0, -GIT_FOLDER_SUFFIX.length)
}

/** The path the editor may now move `path` to or copy it into, or null when the name is taken. */
async function allowSibling(path: string, name: string): Promise<string | null> {
  try {
    return v.parse(v.string(), await invoke<unknown>('allow_sibling', { path, name }))
  } catch (error) {
    if (errorMessage(error) === TAKEN) return null
    throw error
  }
}

/** A recent file under its new place, where the old one stood in the list. */
function replaceRecent(id: string, next: RecentDocument): void {
  recentDocuments.value = recentDocuments.value.map((document) =>
    document.id === id ? { ...document, ...next, view: document.view } : document
  )
}

/** Gives a stored file listed in Recents its new name, where it stands in the list. */
export function renameRecentEntry(id: string, name: string): void {
  const listed = recentDocuments.value.find((document) => document.id === id)
  if (listed) replaceRecent(id, { ...listed, name })
}

/**
 * The file's work under its new key: its stage, archive mark and preview, and its tasks and
 * branches. A rename that is done stays done when this cannot be written.
 */
async function rekeyWork(from: string, to: string): Promise<void> {
  const work = useWorkStore()
  try {
    await work.ready
    await work.rekeyFile(from, to)
  } catch (error) {
    console.warn('[Home] Could not move a renamed file’s work to its new key', error)
  }
}

/** A git folder's work key, as its document's identity names it (`documentIdentity`). */
function gitKey(dir: string): string {
  return storageKey(GIT_STORAGE_PROVIDER_ID, dir)
}

function tabWithPath(path: string) {
  return getTabsSnapshot().find((tab) => tab.store.getDocumentFilePath() === path)
}

function tabWithBinding(binding: StorageDocumentBinding) {
  return getTabsSnapshot().find((tab) => {
    const bound = tab.store.getStorageBinding()
    return bound !== null && sameStorageDocument(bound, binding)
  })
}

function takenError(name: string): Error {
  return new Error(messageStores.files.get().cardNameTaken({ name }))
}

/**
 * Renames a file on this device in its folder, keeping its extension; the tab that has it open
 * saves to the new path from now on. Null when the name is unchanged.
 */
export async function renameDeviceFile(path: string, name: string): Promise<string | null> {
  const next = plainFileName(name.trim())
  if (!name.trim() || next === deviceFileName(path)) return null
  const target = await allowSibling(path, next)
  if (!target) throw takenError(next)
  const tab = tabWithPath(path)
  // The tab stops watching the old path before the file leaves it, so the move is no deletion.
  tab?.store.setPlannedFilePath(target)
  try {
    await rename(path, target)
  } catch (error) {
    tab?.store.setPlannedFilePath(path)
    throw error
  } finally {
    tab?.store.startWatchingCurrentFile()
  }
  const id = recentDocumentIdOf(path, null)
  const listed = recentDocuments.value.find((document) => document.id === id)
  if (id && listed?.kind === 'local') {
    replaceRecent(id, {
      ...listed,
      id: recentDocumentIdOf(target, null) ?? id,
      path: target,
      name: basename(target)
    })
  }
  await rekeyWork(`file:${path}`, `file:${target}`)
  return target
}

/** The first of `name`, `name (1)`, … that `place` takes, or null after `COPY_TRIES`. */
async function firstFree<T>(
  name: string,
  place: (name: string) => Promise<T | null>
): Promise<T | null> {
  const refused: string[] = []
  for (let n = 0; n < COPY_TRIES; n++) {
    const candidate = nextUniqueStorageName(name, refused)
    const placed = await place(candidate)
    if (placed !== null) return placed
    refused.push(candidate)
  }
  return null
}

/** Copies a file on this device beside it as `name`, numbered while taken, listed in Recents. */
export async function duplicateDeviceFile(
  path: string,
  name: string,
  kind: DocumentKind
): Promise<string> {
  const copy = plainFileName(name)
  const target = await firstFree(copy, (candidate) => allowSibling(path, candidate))
  if (!target) throw takenError(copy)
  await writeFile(target, await readFile(path))
  rememberRecentFile(target, kind)
  return target
}

/** Whether a git place refused a name another folder has. */
function isTaken(error: unknown): boolean {
  return errorMessage(error).includes('is taken')
}

/**
 * Renames a file in a git folder: its `<Name>.tomadora` folder moves and the move is committed
 * ("Rename Checkout to Payment"). An open tab saves first, then follows the folder.
 */
export async function renameGitFile(
  binding: StorageDocumentBinding,
  name: string
): Promise<StorageDocumentBinding | null> {
  const dir = gitFolderOf(binding)
  const from = gitFileName(dir)
  const to = name.trim()
  const folder = plainFileName(to)
  if (!to || folder === from) return null
  const tab = tabWithBinding(binding)
  if (tab?.store.hasUnsavedChanges()) await tab.store.saveFigFile()
  // The tab's watcher lets go first, so the move is not taken for a change from outside.
  if (tab) await gitUnwatch(dir).catch(() => undefined)
  const subject = messageStores['work/git'].get().renameCommit({ from, to })
  let placed
  try {
    placed = await gitPlace(dir, folder, false, commitMessage({ subject }))
  } catch (error) {
    if (tab) await gitRewatch(dir).catch(() => undefined)
    throw isTaken(error) ? takenError(folder) : error
  }
  const next = gitBinding(placed.dir, binding.containerId ?? '')
  tab?.store.setStorageDocumentSource(next, gitFileName(placed.dir))
  const id = recentDocumentIdOf(null, binding)
  const listed = recentDocuments.value.find((document) => document.id === id)
  if (id && listed?.kind === 'storage') {
    replaceRecent(id, {
      ...listed,
      ...storageLocationOf(next),
      id: recentDocumentIdOf(null, next) ?? id,
      documentId: next.documentId,
      name: gitFileName(placed.dir)
    })
  }
  await rekeyWork(gitKey(dir), gitKey(next.documentId))
  return next
}

/** Copies a file in a git folder beside it as `name`, numbered while taken, and commits the copy. */
export async function duplicateGitFile(
  binding: StorageDocumentBinding,
  name: string,
  kind: DocumentKind
): Promise<StorageDocumentBinding> {
  const dir = gitFolderOf(binding)
  const add = messageStores['work/git'].get().addCommit
  const copy = plainFileName(name)
  const placed = await firstFree(copy, async (candidate) => {
    try {
      return await gitPlace(
        dir,
        candidate,
        true,
        commitMessage({ subject: add({ name: candidate }) })
      )
    } catch (error) {
      if (isTaken(error)) return null
      throw error
    }
  })
  if (!placed) throw takenError(copy)
  const next = gitBinding(placed.dir, binding.containerId ?? '')
  rememberRecentStorageDocument(next, gitFileName(placed.dir), kind)
  return next
}
