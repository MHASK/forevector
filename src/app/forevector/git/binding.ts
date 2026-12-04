/**
 * Forevector: a file kept in a git folder is one more storage place (user, 2026-12-04: "git not
 * main storage, but one of the storage"). It is bound as any stored document is, by a
 * `StorageDocumentBinding` of the `git-folder` provider: the document is the absolute path of
 * its `<Name>.tomadora` folder, and the container the repository's root. Desktop only.
 */
import { basename } from 'pathe'

import type { StorageDocumentBinding, StorageLocation } from '@/app/integrations/storage/types'

export const GIT_STORAGE_PROVIDER_ID = 'git-folder'

/** The folder suffix of a file kept as text. */
export const GIT_FOLDER_SUFFIX = '.tomadora'

/** Whether a stored document or place is a git folder. */
export function isGitBinding(
  location: StorageLocation | null | undefined
): location is StorageDocumentBinding {
  return location?.providerId === GIT_STORAGE_PROVIDER_ID
}

/** The folder a git place names as its document, if it names one. */
export function gitDocumentIdOf(location: StorageLocation): string | null {
  if (!isGitBinding(location) || !('documentId' in location)) return null
  return typeof location.documentId === 'string' && location.documentId ? location.documentId : null
}

/** The binding of the file at `dir` in the repository at `root`. */
export function gitBinding(dir: string, root: string): StorageDocumentBinding {
  return { providerId: GIT_STORAGE_PROVIDER_ID, containerId: root, documentId: dir }
}

/** The file's folder, from its binding. */
export function gitFolderOf(binding: StorageDocumentBinding): string {
  return binding.documentId
}

/** "Checkout" from `/repo/designs/Checkout.tomadora`. */
export function gitFileName(dir: string): string {
  const name = basename(dir.replace(/[\\/]+$/u, ''))
  return name.endsWith(GIT_FOLDER_SUFFIX) ? name.slice(0, -GIT_FOLDER_SUFFIX.length) : name
}

/** Characters no folder name may hold on any desktop system. */
const UNSAFE_NAME = /[<>:"/\\|?*]/gu
const FIRST_PRINTABLE = 0x20

/** `name` with control characters, which no folder name holds, as dashes. */
function withoutControls(name: string): string {
  return Array.from(name, (char) => (char.charCodeAt(0) < FIRST_PRINTABLE ? '-' : char)).join('')
}
const MAX_NAME = 120

/** A folder name for a file called `name`: `Checkout.tomadora`, safe on every system. */
export function gitFolderName(name: string): string {
  const safe = withoutControls(name)
    .replace(UNSAFE_NAME, '-')
    // A leading dot hides the folder, which git storage leaves to the person.
    .replace(/^[. ]+|[. ]+$/gu, '')
    .trim()
    .slice(0, MAX_NAME)
  return `${safe || 'Untitled'}${GIT_FOLDER_SUFFIX}`
}

/** `folder/Name.tomadora`, or `Name 2.tomadora` and on while `taken` says the name is used. */
export async function freeGitFolder(
  folder: string,
  name: string,
  taken: (dir: string) => Promise<boolean>
): Promise<string> {
  const base = gitFolderName(name).slice(0, -GIT_FOLDER_SUFFIX.length)
  const parent = folder.replace(/[\\/]+$/u, '')
  for (let n = 1; n < 1000; n++) {
    const dir = `${parent}/${n === 1 ? base : `${base} ${n}`}${GIT_FOLDER_SUFFIX}`
    if (!(await taken(dir))) return dir
  }
  throw new Error('No free folder name')
}
