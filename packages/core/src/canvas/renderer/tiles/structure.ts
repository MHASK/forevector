import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { appendAll } from '@open-pencil/std/arrays'

import {
  subtreeBounds,
  type RenderChunk,
  type RenderChunkIndex,
  type RenderChunkPictureCache
} from '#core/canvas/renderer/chunks'

import type { TileImageCache } from './cache'
import type { TileWorldBounds } from './geometry'

/** Structural changes a frame applies one subtree at a time; more rebuild the whole page. */
// Forevector: exported, so a page shown before drops its index past it (`./parked`).
export const MAX_INCREMENTAL_STRUCTURE_CHANGES = 32

/**
 * A layer that changed, with where it was drawn before the change: the bounds of the chunks that
 * drew it, or, when `layerOnly`, its own bounds inside the one chunk that holds it, as nothing
 * between it and that chunk's root paints outside it.
 */
export interface PendingInvalidation {
  nodeId: string
  previousBounds: TileWorldBounds[]
  layerOnly: boolean
  /** Forevector: the change redraws the layer's own chunks, not the chunks of layers inside it. */
  ownChunksOnly?: boolean
}

/** A layer added, removed, or moved, with the parent that reported it. */
export interface PendingStructureChange {
  nodeId: string
  parentId: string | null
}

/** What a page's changes are applied to: its chunk index and the caches built from it. */
export interface PageTiles {
  index: RenderChunkIndex
  pageId: string
  pictureCache: RenderChunkPictureCache
  tileCache: TileImageCache
}

type ChunkChange = { removed: RenderChunk[]; added: RenderChunk[]; reordered?: boolean }

/**
 * Marks the tiles under `bounds` for rendering again, and the tiles under every glass or
 * background blur that reads the canvas there, since they drew what lay under it.
 */
function invalidateTiles(page: PageTiles, bounds: TileWorldBounds, contentGeneration: number) {
  page.tileCache.invalidateBounds(page.pageId, bounds, contentGeneration)
  for (const chunk of page.index.backdropsReaching(bounds)) {
    page.tileCache.invalidateBounds(page.pageId, chunk, contentGeneration)
  }
}

/**
 * Applies the layers' changes to the page: each chunk that drew a changed layer drops its
 * picture and takes its new bounds, and the tiles under its old bounds and its new ones are
 * marked for rendering again.
 */
export function applyInvalidations(
  page: PageTiles,
  graph: SceneGraph,
  invalidations: readonly PendingInvalidation[],
  contentGeneration: number,
  /** Forevector: chunks lifted over the tiles, which keep their pictures until they land. */
  lifted?: ReadonlySet<string>
): void {
  const { index, pictureCache, tileCache } = page
  tileCache.advanceGeneration(contentGeneration)
  // Forevector: a resize or a drag changes hundreds of layers a frame, most of them in the same
  // few chunks. Each chunk is updated once, not once per layer in it, and the tiles are marked in
  // one pass over the cache, under each distinct bounds, or under the chunks' own bounds when the
  // layers' are too many to test one by one.
  const chunks = new Map<string, RenderChunk>()
  /** The chunks a layer's change redraws whole, rather than where the layer is. */
  const whole = new Set<RenderChunk>()
  for (const invalidation of invalidations) {
    const reached = invalidation.ownChunksOnly
      ? index.getChunksForNode(invalidation.nodeId)
      : index.getChunksDependingOnNode(invalidation.nodeId)
    for (const chunk of reached) {
      if (lifted?.has(chunk.id)) continue
      chunks.set(chunk.id, chunk)
      if (!invalidation.layerOnly) whole.add(chunk)
    }
  }
  const chunkBefore = [...chunks.values()].map(({ minX, minY, maxX, maxY }) => ({
    minX,
    minY,
    maxX,
    maxY
  }))
  const updated = new Set<string>()
  for (const chunk of chunks.values()) {
    pictureCache.invalidate(chunk.id)
    if (updated.has(chunk.nodeId)) continue
    updated.add(chunk.nodeId)
    index.updateNode(graph, chunk.nodeId)
  }
  const bounds = new DistinctBounds()
  for (const invalidation of invalidations) {
    for (const before of invalidation.previousBounds) bounds.add(before)
    if (!invalidation.layerOnly) continue
    const after = subtreeBounds(graph, invalidation.nodeId)
    if (after) bounds.add(after)
  }
  for (const chunk of whole) bounds.add(chunk)
  if (bounds.size <= MAX_DISTINCT_INVALIDATED_BOUNDS) {
    invalidateAllTiles(page, bounds.list(), contentGeneration)
    return
  }
  // The chunks, before the change and after it, cover every layer drawn in them.
  const coarse = new DistinctBounds()
  for (const before of chunkBefore) coarse.add(before)
  for (const chunk of chunks.values()) coarse.add(chunk)
  invalidateAllTiles(page, coarse.list(), contentGeneration)
}

/** Forevector: past this many bounds a frame, the tiles are marked under the chunks' instead. */
const MAX_DISTINCT_INVALIDATED_BOUNDS = 64

/** Forevector: bounds, each kept once. */
class DistinctBounds {
  private readonly byKey = new Map<string, TileWorldBounds>()

  get size(): number {
    return this.byKey.size
  }

  add({ minX, minY, maxX, maxY }: TileWorldBounds): void {
    const key = `${minX},${minY},${maxX},${maxY}`
    if (!this.byKey.has(key)) this.byKey.set(key, { minX, minY, maxX, maxY })
  }

  list(): TileWorldBounds[] {
    return [...this.byKey.values()]
  }
}

/** Forevector: `invalidateTiles` for many bounds, in one pass over the cache. */
export function invalidateAllTiles(
  page: PageTiles,
  bounds: readonly TileWorldBounds[],
  contentGeneration: number
): void {
  if (bounds.length === 0) return
  const reached = new DistinctBounds()
  for (const area of bounds) {
    reached.add(area)
    for (const chunk of page.index.backdropsReaching(area)) reached.add(chunk)
  }
  page.tileCache.invalidateBoundsList(page.pageId, reached.list(), contentGeneration)
}

/**
 * Applies the structural changes to the page, one layer at a time: the chunks of the smallest
 * subtree that held each are built again, their pictures dropped, and the tiles they touched
 * marked for rendering again. False when the page must be built from nothing instead: the page
 * is gone, a change cannot be placed, or a bulk edit such as a paste of hundreds of layers would
 * read the whole index once per layer.
 */
export function applyStructureChanges(
  page: PageTiles,
  graph: SceneGraph,
  changes: readonly PendingStructureChange[],
  contentGeneration: number
): boolean {
  const { index, pageId, pictureCache, tileCache } = page
  if (!graph.getNode(pageId)) return false
  if (changes.length > MAX_INCREMENTAL_STRUCTURE_CHANGES) return false
  tileCache.advanceGeneration(contentGeneration)
  let reordered = false
  const rebuiltIds = new Set<string>()
  for (const { nodeId, parentId } of changes) {
    // A layer is rebuilt once, however many parents reported it: a move reports both.
    if (rebuiltIds.has(nodeId)) continue
    rebuiltIds.add(nodeId)
    const node = graph.getNode(nodeId)
    let changed: ChunkChange | null = null
    if (node) changed = rebuildLayer(graph, index, pageId, node)
    else if (parentId) changed = index.pruneUnder(graph, pageId, parentId)
    if (!changed) return false
    reordered ||= changed.reordered === true
    for (const chunk of changed.removed) pictureCache.forget(chunk.id)
    for (const chunk of changed.removed) invalidateTiles(page, chunk, contentGeneration)
    for (const chunk of changed.added) invalidateTiles(page, chunk, contentGeneration)
  }
  if (reordered) index.renumber(graph, pageId)
  return true
}

/**
 * Rebuilds the chunks of a layer added, moved, or reordered, where it is now: a page child's top
 * whole, which also drops the chunks of a layer that left the page, or else the layer's own
 * chunks under its nearest chunk owner; and the subtree chunks that drew it on its old path are
 * built again without it, so a move leaves no ghost behind. A page child changes the draw order
 * of all, which the caller renumbers.
 */
function rebuildLayer(
  graph: SceneGraph,
  index: RenderChunkIndex,
  pageId: string,
  node: SceneNode
): ChunkChange | null {
  const holding = index.chunksHolding(graph, node.id)
  const removed: RenderChunk[] = []
  const added: RenderChunk[] = []
  const merge = (change: ChunkChange | null) => {
    if (!change) return false
    appendAll(removed, change.removed)
    appendAll(added, change.added)
    return true
  }
  const reordered = node.parentId === pageId || index.hasTop(node.id)
  if (reordered) merge(index.rebuildTop(graph, pageId, node.id))
  if (node.parentId !== pageId) {
    appendAll(removed, index.dropChunksOf(graph, node.id))
    if (!merge(index.rebuildFrom(graph, pageId, node.id))) return null
  }
  for (const chunk of holding) {
    // Replaced already when the old path and the new one share the owner.
    if (!index.has(chunk.id)) continue
    if (!merge(index.rebuildFrom(graph, pageId, chunk.nodeId))) return null
  }
  return { removed, added, reordered }
}
