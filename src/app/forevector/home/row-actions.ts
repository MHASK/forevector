/**
 * Forevector: what Home list's Open in new tab, Copy link, Rename and Duplicate do, by where a
 * row's file came from, as a file card's menu does (`card-actions.ts`):
 * - a file on this device: moved or copied beside itself (`device-files.ts`);
 * - a file in a git folder: its folder moved or copied there, as a commit;
 * - a stored file (the storage bucket, a Cloud workspace, either through Recents): through its
 *   provider; a Cloud canvas project saves again under the new name, or is copied on its server.
 * Greyed where it cannot be done: a file picked in the browser, whose handle neither moves nor
 * writes beside itself; an unsaved copy a closed tab left, which is restored before anything else;
 * a canvas project on this device or a host, which keeps its name in its folder; a Cloud file the
 * person may only view, or, for Duplicate, one shared from a workspace they are not in. Copy link
 * is for Cloud files only: no other place has an address to share.
 */
import { homeCloudLocation } from '@/app/cloud/integration'
import { GIT_STORAGE_PROVIDER_ID } from '@/app/forevector/git/binding'
import type { HomeListRow } from '@/app/home/files/sources'
import {
  storageLocationOf,
  type StorageDocument,
  type StorageLocation
} from '@/app/integrations/storage'
import { recentDocumentKind } from '@/app/recent-files'
import { openFileFromPath } from '@/app/shell/menu/files'
import { activeStorageLocation } from '@/app/storage/workspace/source'
import { openStorageDocumentInNewTab } from '@/app/tabs'

import {
  cloudFileLink,
  duplicateCloudCanvas,
  duplicateStoredDocument,
  renameCloudCanvas,
  renameStoredDocument
} from './card-actions'
import {
  deviceFileName,
  duplicateDeviceFile,
  duplicateGitFile,
  renameDeviceFile,
  renameGitFile,
  renameRecentEntry
} from './device-files'

/** The reference's items a row's menu may carry out, as a card's (`CardMenuAction`). */
export type HomeRowAction = 'open-in-new-tab' | 'copy-link' | 'rename' | 'duplicate'

export interface HomeRowPlace {
  serverId: string | null
  /** The desktop app, which has tabs and reaches this device's files. */
  desktop: boolean
}

/** A row's stored file and where it is, for the provider's own rename and copy. */
function storedOf(
  row: HomeListRow,
  serverId: string | null
): { document: Pick<StorageDocument, 'id' | 'name'>; location: StorageLocation } | null {
  const { source } = row
  if (source.kind === 'storage')
    return { document: source.document, location: activeStorageLocation() }
  if (source.kind === 'cloud' && serverId && source.file.document.kind !== 'canvas')
    return {
      document: source.file.document,
      location: homeCloudLocation(serverId, source.file.workspaceId)
    }
  if (source.kind === 'recent' && source.document.kind === 'storage') {
    if (source.document.providerId === GIT_STORAGE_PROVIDER_ID) return null
    return {
      document: { id: source.document.documentId, name: source.document.name },
      location: storageLocationOf(source.document)
    }
  }
  return null
}

function gitRecent(row: HomeListRow) {
  const { source } = row
  return source.kind === 'recent' &&
    source.document.kind === 'storage' &&
    source.document.providerId === GIT_STORAGE_PROVIDER_ID
    ? source.document
    : null
}

/** The Paper items a row's menu carries out; the others are greyed. */
export function homeRowActions(row: HomeListRow, place: HomeRowPlace): HomeRowAction[] {
  const { source } = row
  const actions: HomeRowAction[] = []
  const add = (...items: HomeRowAction[]) => {
    for (const item of items) actions.push(item)
  }
  if (source.kind === 'cloud') {
    const { file } = source
    if (place.serverId) add('copy-link')
    if (file.document.kind !== 'canvas') add('open-in-new-tab')
    if (file.editable) add('rename')
    if (file.editable && !file.shared) add('duplicate')
  } else if (source.kind === 'storage') {
    add('open-in-new-tab', 'rename', 'duplicate')
  } else if (source.kind === 'recent') {
    const onDevice = source.document.kind === 'local' || gitRecent(row) !== null
    add('open-in-new-tab')
    if (!onDevice || place.desktop) add('rename', 'duplicate')
  }
  return actions
}

/** The name Rename starts from: a file on this device's, without its extension. */
export function homeRowEditableName(row: HomeListRow): string {
  const { source } = row
  return source.kind === 'recent' && source.document.kind === 'local'
    ? deviceFileName(source.document.path)
    : row.name
}

/** Renames a row's file where it is kept. */
export async function renameHomeRow(
  row: HomeListRow,
  name: string,
  place: HomeRowPlace
): Promise<void> {
  const next = name.trim()
  if (!next || next === homeRowEditableName(row)) return
  const { source } = row
  if (source.kind === 'cloud' && source.file.document.kind === 'canvas') {
    if (place.serverId) await renameCloudCanvas(place.serverId, source.file.document.id, next)
    return
  }
  if (source.kind === 'recent' && source.document.kind === 'local') {
    await renameDeviceFile(source.document.path, next)
    return
  }
  const git = gitRecent(row)
  if (git) {
    await renameGitFile({ ...storageLocationOf(git), documentId: git.documentId }, next)
    return
  }
  const stored = storedOf(row, place.serverId)
  if (!stored) return
  await renameStoredDocument(stored.document, stored.location, next)
  if (source.kind === 'recent' && source.document.kind === 'storage') {
    renameRecentEntry(source.document.id, next)
  }
}

/** Copies a row's file beside it as `name`. */
export async function duplicateHomeRow(
  row: HomeListRow,
  name: string,
  place: HomeRowPlace
): Promise<void> {
  const { source } = row
  if (source.kind === 'cloud' && source.file.document.kind === 'canvas') {
    if (place.serverId) await duplicateCloudCanvas(place.serverId, source.file.document.id, name)
    return
  }
  if (source.kind === 'recent' && source.document.kind === 'local') {
    await duplicateDeviceFile(source.document.path, name, recentDocumentKind(source.document))
    return
  }
  const git = gitRecent(row)
  if (git) {
    const binding = { ...storageLocationOf(git), documentId: git.documentId }
    await duplicateGitFile(binding, name, recentDocumentKind(git))
    return
  }
  const stored = storedOf(row, place.serverId)
  if (stored) await duplicateStoredDocument(stored.document, stored.location, name)
}

/** A Cloud row's address to share; null for any other. */
export function homeRowLink(row: HomeListRow, serverId: string | null): string | null {
  const { source } = row
  if (source.kind !== 'cloud' || !serverId) return null
  return cloudFileLink(serverId, source.file.document.id, source.file.document.kind === 'canvas')
}

/** Opens a row's file in a desktop tab behind the one in front. */
export async function openHomeRowInNewTab(row: HomeListRow, place: HomeRowPlace): Promise<void> {
  const { source } = row
  const behind = { activate: false }
  if (source.kind === 'recent') {
    const recent = source.document
    if (recent.kind === 'local') {
      await openFileFromPath(recent.path, { askAgain: true, ...behind })
      return
    }
    await openStorageDocumentInNewTab(
      { id: recent.documentId, name: recent.name, updatedAt: recent.updatedAt },
      storageLocationOf(recent),
      behind
    )
    return
  }
  if (source.kind === 'storage') {
    await openStorageDocumentInNewTab(source.document, activeStorageLocation(), behind)
    return
  }
  if (source.kind !== 'cloud' || !place.serverId) return
  const { document } = source.file
  if (document.kind === 'canvas') return
  await openStorageDocumentInNewTab(
    {
      id: document.id,
      name: document.name,
      updatedAt: document.updatedAt,
      kind: document.kind,
      revision: document.currentRevisionId
    },
    homeCloudLocation(place.serverId, source.file.workspaceId),
    behind
  )
}
