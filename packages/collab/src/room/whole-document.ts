import type { SceneGraph } from '@open-pencil/scene-graph'

import { readPage, type YMeta, type YNodes } from '../shared-tree/fields'

/**
 * Forevector: whether the room was given its document whole, every page loaded before it was
 * shared. A room shared before tabs did that holds the pages its first tab had loaded and those
 * later tabs loaded into it; the file alone holds the layers of pages no tab loaded.
 */
const WHOLE_DOCUMENT_KEY = 'wholeDocument'

export function holdsWholeDocument(meta: YMeta): boolean {
  return meta.get(WHOLE_DOCUMENT_KEY) === true
}

export function markWholeDocument(meta: YMeta): void {
  if (!holdsWholeDocument(meta)) meta.set(WHOLE_DOCUMENT_KEY, true)
}

/**
 * The document's pages that the room holds without any of their layers. In a room not given the
 * document whole, these are the pages no tab loaded, whose layers only the file has.
 */
export function pagesWithoutRoomLayers(graph: SceneGraph, ynodes: YNodes): Set<string> {
  const pages = new Set(
    graph
      .getPages(true)
      .map((page) => page.id)
      .filter((id) => ynodes.has(id))
  )
  for (const ynode of ynodes.values()) {
    if (pages.size === 0) break
    const pageId = readPage(ynode)
    if (pageId !== undefined) pages.delete(pageId)
  }
  return pages
}
