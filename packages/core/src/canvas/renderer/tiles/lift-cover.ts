import type { VisualBounds } from '@open-pencil/scene-graph/geometry'

import type { RenderChunk, RenderChunkIndex } from '#core/canvas/renderer/chunks'

import { intersection, moved } from './lift-bounds'
import type { LiftedRoot } from './lift-plan'

/** Forevector: the chunks drawn over layers lifted over the tiles (`./lifted`). */

/** Past this many chunks drawn over lifted layers, the layers land instead. */
const MAX_FOLLOWERS = 1024

/** Whether `chunk` overlaps what `root` draws, moved `dx`, `dy` since it was lifted. */
function overlapsRoot(root: LiftedRoot, chunk: RenderChunk, dx: number, dy: number): boolean {
  if (!root.pristine) return true
  // Unchanged but for its place, its own chunks say where it draws.
  return root.chunks.some((own) => {
    // A frame clips what it holds, which draws nowhere past it.
    const clip = own.context.clipRect
    const drawn = clip ? intersection(own, clip) : own
    return drawn !== null && intersection(moved(drawn, dx, dy), chunk) !== null
  })
}

/**
 * The chunks the page draws after a lifted layer, or after one that follows it, that overlap
 * it and do not follow it yet; null when one cannot be drawn over it as the tiles would draw it,
 * and the layers must land. Layers that only touch it, as the rows of a list do, leave it free;
 * so do layers in the gaps between its own, and past a frame that clips what reaches past it.
 */
export function coveringChunks(
  index: RenderChunkIndex,
  roots: readonly LiftedRoot[],
  excludedIds: ReadonlySet<string>,
  followers: ReadonlyMap<string, RenderChunk>
): RenderChunk[] | null {
  const found = new Map<string, RenderChunk>()
  const reached = (area: VisualBounds, after: number) =>
    index
      .search(area)
      .filter(
        (chunk) =>
          chunk.painterOrder > after &&
          !excludedIds.has(chunk.id) &&
          !found.has(chunk.id) &&
          intersection(area, chunk) !== null
      )
  const pending: RenderChunk[] = []
  for (const root of roots) {
    const dx = root.bounds.minX - root.startBounds.minX
    const dy = root.bounds.minY - root.startBounds.minY
    for (const chunk of reached(root.bounds, root.maxOrder)) {
      if (found.has(chunk.id) || !overlapsRoot(root, chunk, dx, dy)) continue
      found.set(chunk.id, chunk)
      pending.push(chunk)
    }
  }
  for (const follower of followers.values()) pending.push(follower)
  // What overlaps a chunk drawn over the tiles must be drawn over them too.
  while (pending.length > 0) {
    const chunk = pending.pop()
    if (!chunk) break
    for (const later of reached(chunk, chunk.painterOrder)) {
      found.set(later.id, later)
      pending.push(later)
    }
  }
  const covering = [...found.values()]
  if (followers.size + covering.length > MAX_FOLLOWERS) return null
  // Drawn twice where the tiles still hold them, or reading what lies under them, they would
  // not draw as the page does.
  if (covering.some((chunk) => chunk.backdropReach > 0)) return null
  return covering
}
