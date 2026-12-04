import { shallowRef } from 'vue'

import type { SceneGraph } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/active-store'

import { flowsOn, topLevelFrameOf, topLevelFrames } from '../model'

/**
 * Forevector: the prototype player over the editor, open or not, and the frame it starts from.
 * Opening it changes nothing in the document or the editor's view.
 */
export interface PlayerRequest {
  pageId: string
  startId: string
}

export const playerRequest = shallowRef<PlayerRequest | null>(null)

/** A page's frames in reading order: top to bottom, then left to right. */
export function framesInOrder(graph: SceneGraph, pageId: string): string[] {
  return topLevelFrames(graph, pageId)
    .toSorted((a, b) => {
      const pa = graph.getAbsolutePosition(a.id)
      const pb = graph.getAbsolutePosition(b.id)
      return pa.y - pb.y || pa.x - pb.x
    })
    .map((frame) => frame.id)
}

/**
 * Where the player starts: from `preferred`'s frame, else the selection's, else the page's first
 * flow, else its first frame. Null when the page has no frame.
 */
export function playerStart(
  graph: SceneGraph,
  pageId: string,
  selectedIds: Iterable<string>,
  preferred: string | null = null
): string | null {
  const candidates = [...(preferred ? [preferred] : []), ...selectedIds]
  for (const id of candidates) {
    const frame = topLevelFrameOf(graph, id)
    if (frame) return frame.id
  }
  return flowsOn(graph, pageId).at(0)?.id ?? framesInOrder(graph, pageId).at(0) ?? null
}

/** Opens the player on the current page; false when there is no frame to play. */
export function openPrototypePlayer(store: EditorStore, preferred: string | null = null): boolean {
  const pageId = store.state.currentPageId
  const startId = playerStart(store.graph, pageId, store.state.selectedIds, preferred)
  if (!startId) return false
  playerRequest.value = { pageId, startId }
  return true
}

export function closePrototypePlayer(): void {
  playerRequest.value = null
}
