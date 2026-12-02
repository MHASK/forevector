import { openCloudStarred } from '@/app/cloud/integration'
import { openRecentCanvas, recentCanvasList } from '@/app/forevector/canvas/recents'
import { openRecentFileHandle } from '@/app/forevector/file-recents'
import { openRecentDocument } from '@/app/recent-files/workspace'

import type { StarredEntry } from './items'

/** What opening a starred entry needs from the page it is opened on. */
export interface StarredPlaces {
  /** Goes to the canvas page, or one canvas's address on it, where a canvas project opens. */
  goToCanvas: (path?: string) => unknown
}

/**
 * Forevector: opens a starred file where it lives, as Recents opens it: by path, by handle (asking
 * again for access, so run it from the click), from the bucket, or from the team server: a
 * project on its page on Home, a canvas this app has open as it is, any other at its address.
 */
export async function openStarred(entry: StarredEntry, places: StarredPlaces): Promise<void> {
  if (entry.source === 'local') {
    const { item } = entry
    if (item.type === 'file') await openRecentDocument(item.document)
    else if (item.type === 'handle')
      await openRecentFileHandle({ id: item.id, name: item.name, viewedAt: item.starredAt })
    else openRecentCanvas(item.canvas, places.goToCanvas)
    return
  }
  const { item, serverId } = entry
  const opened =
    item.type === 'document' && item.kind === 'canvas'
      ? recentCanvasList.value.find(
          (canvas) => canvas.place.kind === 'cloud' && canvas.place.documentId === item.id
        )
      : undefined
  if (opened) {
    openRecentCanvas(opened, places.goToCanvas)
    return
  }
  await openCloudStarred(serverId, item, (path) => places.goToCanvas(path))
}
