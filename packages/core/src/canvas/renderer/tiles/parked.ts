import type { SceneGraph } from '@open-pencil/scene-graph'
import type { VisualBounds } from '@open-pencil/scene-graph/geometry'

import {
  changeStaysWithinLayer,
  nodeRequiresAtomicChunk,
  type RenderChunk,
  type RenderChunkIndex,
  type RenderChunkPictureCache
} from '#core/canvas/renderer/chunks'

import {
  MAX_INCREMENTAL_STRUCTURE_CHANGES,
  type PendingInvalidation,
  type PendingStructureChange
} from './structure'

/**
 * Forevector: pages shown before the current one, kept with their chunk index so switching back
 * shows the tiles and pictures still cached instead of building them all again. A change made
 * while a page is away is recorded with it and applied when it shows again, as the current page's
 * changes are at its next frame.
 */

/** How many pages besides the current one keep their index, pictures, and tiles. */
const MAX_PARKED_PAGES = 3
/** Past this many changes while away, building the page again costs less than applying them. */
const MAX_PARKED_INVALIDATIONS = 2048

/** A page that is not shown: its index, the generation it reflects, and its changes since. */
export interface ParkedPage {
  pageId: string
  index: RenderChunkIndex
  contentGeneration: number
  invalidations: PendingInvalidation[]
  structure: PendingStructureChange[]
}

/**
 * Whether adding, removing, or moving `nodeId` under `parentId` changes what `pageId` shows: a
 * layer it drew, or one under a parent on it. A change on another page leaves it alone, where it
 * used to make the page's index be built again.
 */
export function structureConcernsPage(
  graph: SceneGraph,
  pageId: string,
  index: RenderChunkIndex,
  nodeId: string,
  parentId: string | null
): boolean {
  if (parentId === pageId || index.getChunksDependingOnNode(nodeId).length > 0) return true
  if (parentId && graph.getNode(parentId)) return graph.pageOf(parentId) === pageId
  return graph.getNode(nodeId) ? graph.pageOf(nodeId) === pageId : false
}

/**
 * Where the tiles show `nodeId` inside the one subtree chunk whose picture recorded it, when its
 * change draws only there; undefined otherwise, when every chunk that drew it is drawn again.
 */
function drawnLayerBounds(
  graph: SceneGraph,
  pictureCache: RenderChunkPictureCache,
  nodeId: string,
  chunks: readonly RenderChunk[]
): VisualBounds[] | undefined {
  const chunk = chunks.length === 1 ? chunks.at(0) : undefined
  if (chunk?.kind !== 'subtree') return undefined
  const node = graph.getNode(nodeId)
  if (!node || !changeStaysWithinLayer(graph, node, chunk.nodeId)) return undefined
  const drawn = pictureCache.drawnBounds(chunk.id, nodeId)
  if (drawn === undefined) return undefined
  return drawn ? [drawn] : []
}

export class ParkedPages {
  private readonly pages = new Map<string, ParkedPage>()

  constructor(
    private readonly pictureCache: RenderChunkPictureCache,
    /** Lets go of what a page dropped from here kept cached: its pictures and tiles. */
    private readonly release: (page: ParkedPage) => void
  ) {}

  get size(): number {
    return this.pages.size
  }

  /** Keeps `page` to show again, dropping the page shown longest ago past the limit. */
  park(page: ParkedPage): void {
    this.pages.delete(page.pageId)
    this.pages.set(page.pageId, page)
    for (const oldest of this.pages.values()) {
      if (this.pages.size <= MAX_PARKED_PAGES) break
      this.drop(oldest)
    }
  }

  /** The page `pageId` as it was parked, with its changes since, no longer kept here. */
  take(pageId: string): ParkedPage | null {
    const page = this.pages.get(pageId)
    if (!page) return null
    this.pages.delete(pageId)
    return page
  }

  /** Records a change to `nodeId` with each page that drew it. */
  invalidateNode(graph: SceneGraph, nodeId: string): void {
    for (const page of this.pages.values()) {
      const chunks = page.index.getChunksDependingOnNode(nodeId)
      if (chunks.length === 0) continue
      const node = graph.getNode(nodeId)
      const owning = page.index.getChunksForNode(nodeId)
      if (
        node &&
        owning.some((chunk) => chunk.interruptible === nodeRequiresAtomicChunk(graph, node))
      ) {
        this.recordStructure(page, { nodeId, parentId: node.parentId })
        continue
      }
      const drawn = drawnLayerBounds(graph, this.pictureCache, nodeId, chunks)
      page.invalidations.push({
        nodeId,
        previousBounds:
          drawn ?? chunks.map(({ minX, minY, maxX, maxY }) => ({ minX, minY, maxX, maxY })),
        layerOnly: drawn !== undefined
      })
      if (page.invalidations.length > MAX_PARKED_INVALIDATIONS) this.drop(page)
    }
  }

  /** Records a layer added, removed, or moved with each page it concerns. */
  invalidateStructure(graph: SceneGraph, nodeId: string, parentId: string | null): void {
    for (const page of this.pages.values()) {
      if (structureConcernsPage(graph, page.pageId, page.index, nodeId, parentId)) {
        this.recordStructure(page, { nodeId, parentId })
      }
    }
  }

  private recordStructure(page: ParkedPage, change: PendingStructureChange): void {
    page.structure.push(change)
    // More would rebuild the page whole when it shows, and every other page with it.
    if (page.structure.length > MAX_INCREMENTAL_STRUCTURE_CHANGES) this.drop(page)
  }

  private drop(page: ParkedPage): void {
    this.pages.delete(page.pageId)
    this.release(page)
    page.index.dispose()
  }

  /** Forgets every page; the caller clears the caches they kept. */
  clear(): void {
    for (const page of this.pages.values()) page.index.dispose()
    this.pages.clear()
  }
}
