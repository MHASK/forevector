/**
 * Forevector: what a row of Home's list and Board does, by where its file came from: open it, take
 * it off this device's recents, say what Delete would remove, or file it under another project.
 */
import { homeCloudLocation, moveHomeCloudFile, openHomeCloudFile } from '@/app/cloud/integration'
import { forgetCanvas, openRecentCanvas } from '@/app/forevector/canvas/recents'
import { forgetFileHandle, openRecentFileHandle } from '@/app/forevector/file-recents'
import type { StorageDocument, StorageLocation } from '@/app/integrations/storage'
import { forgetRecentDocument } from '@/app/recent-files'
import { openRecentDocument } from '@/app/recent-files/workspace'
import { activeStorageLocation } from '@/app/storage/workspace/source'
import { openStorageDocumentInNewTab } from '@/app/tabs'
import { discardRecoverable, restoreRecoverable } from '@/app/tabs/recovery'

import type { HomeListRow } from './sources'

export interface HomeRowContext {
  serverId: string | null
  /** The bucket's listing once it has loaded, so a recent file opens at its listed revision. */
  listed: readonly StorageDocument[] | undefined
  /** Goes to a path in the app, as a canvas project opens. */
  goTo: (path?: string) => void
}

/** Opens a row's file in a tab, or its canvas project in the canvas. */
export async function openHomeRow(row: HomeListRow, context: HomeRowContext): Promise<void> {
  const { source } = row
  if (source.kind === 'recent') await openRecentDocument(source.document, context.listed)
  else if (source.kind === 'handle') await openRecentFileHandle(source.file)
  else if (source.kind === 'unsaved') await restoreRecoverable(source.snapshot.id)
  else if (source.kind === 'canvas') openRecentCanvas(source.canvas, context.goTo)
  else if (source.kind === 'storage') await openStorageDocumentInNewTab(source.document)
  else if (context.serverId)
    await openHomeCloudFile(context.serverId, source.file, (path) => context.goTo(path))
}

/** Whether a row leaves this device's recents, or is an unsaved copy to discard. */
export function forgettable(row: HomeListRow): boolean {
  return ['recent', 'handle', 'canvas', 'unsaved'].includes(row.source.kind)
}

/** Takes a row off this device's recents, or discards an unsaved copy. */
export async function forgetHomeRow(row: HomeListRow): Promise<void> {
  const { source } = row
  if (source.kind === 'recent') forgetRecentDocument(source.document.id)
  else if (source.kind === 'handle') await forgetFileHandle(source.file.id)
  else if (source.kind === 'canvas') await forgetCanvas(source.canvas.id)
  else if (source.kind === 'unsaved') await discardRecoverable(source.snapshot.id)
}

/** What a row's Delete removes: a stored file and where it is, or null when it has none. */
export function storedHomeRow(
  row: HomeListRow,
  serverId: string | null
): { document: StorageDocument; location: StorageLocation } | null {
  const { source } = row
  if (source.kind === 'storage')
    return { document: source.document, location: activeStorageLocation() }
  if (source.kind !== 'cloud' || source.file.shared || !source.file.editable || !serverId)
    return null
  const { document } = source.file
  if (document.kind === 'canvas') return null
  return {
    document: {
      id: document.id,
      name: document.name,
      updatedAt: document.updatedAt,
      kind: document.kind,
      revision: document.currentRevisionId
    },
    location: homeCloudLocation(serverId, source.file.workspaceId)
  }
}

/** Whether a row can be filed under another project of its workspace. */
export function movableHomeRow(row: HomeListRow): boolean {
  return row.source.kind === 'cloud' && !row.source.file.shared && row.source.file.editable
}

/** Asks which project of its workspace to file a row's file under. */
export function moveHomeRow(row: HomeListRow, serverId: string | null): void {
  if (row.source.kind === 'cloud' && serverId) moveHomeCloudFile(serverId, row.source.file)
}
