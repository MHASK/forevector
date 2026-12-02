import type { DocumentKind } from '@open-pencil/scene-graph'

import type { RecentCanvas } from '@/app/forevector/canvas/recents'
import type { RecentFileHandle } from '@/app/forevector/file-recents'
import { recentDocumentKind, type RecentDocument } from '@/app/recent-files'
import type { RecoverableSnapshot } from '@/app/tabs/recovery'

/**
 * Forevector: Home's Recently viewed, as Figma's: every file opened, by path or, in a browser, by
 * handle, every canvas project, and the unsaved copies left to recover, in one list, newest
 * first. Each says where it is, for the list's location column.
 */
type RecentsSource =
  | { source: 'file'; document: RecentDocument }
  | { source: 'handle'; file: RecentFileHandle }
  | { source: 'unsaved'; snapshot: RecoverableSnapshot }
  | { source: 'canvas'; canvas: RecentCanvas }

export type RecentsItem = RecentsSource & {
  /** Unique across the sources, for the list's keys. */
  key: string
  name: string
  /** When it was last viewed or changed, as an ISO time. */
  at: string
  /** A design, a board, or slides; a canvas project or an unsaved copy has none. */
  kind?: DocumentKind
  location: string
}

/** The sources in one list, newest first; `locate` names where an opened file is. */
export function mergeRecents(
  {
    files,
    handles = [],
    snapshots,
    canvases
  }: {
    files: readonly RecentDocument[]
    handles?: readonly RecentFileHandle[]
    snapshots: readonly RecoverableSnapshot[]
    canvases: readonly RecentCanvas[]
  },
  places: { locate: (document: RecentDocument) => string; device: string; drafts: string }
): RecentsItem[] {
  const items: RecentsItem[] = [
    ...files.map((document) => ({
      source: 'file' as const,
      document,
      key: `file:${document.id}`,
      name: document.name,
      at: document.updatedAt,
      kind: recentDocumentKind(document),
      location: places.locate(document)
    })),
    ...handles.map((file) => ({
      source: 'handle' as const,
      file,
      key: `handle:${file.id}`,
      name: file.name,
      at: file.viewedAt,
      kind: file.kind,
      location: places.drafts
    })),
    ...snapshots.map((snapshot) => ({
      source: 'unsaved' as const,
      snapshot,
      key: `unsaved:${snapshot.id}`,
      name: snapshot.documentName,
      at: snapshot.updatedAt,
      location: places.device
    })),
    ...canvases.map((canvas) => ({
      source: 'canvas' as const,
      canvas,
      key: `canvas:${canvas.id}`,
      name: canvas.name,
      at: canvas.viewedAt,
      location: canvas.place.kind === 'url' ? hostOf(canvas.place.base) : places.device
    }))
  ]
  const time = (item: RecentsItem) => Date.parse(item.at) || 0
  return items.toSorted((a, b) => time(b) - time(a))
}

function hostOf(address: string): string {
  try {
    return new URL(address).host || address
  } catch {
    return address
  }
}
