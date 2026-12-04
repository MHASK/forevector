import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type { VisualBounds } from '@open-pencil/scene-graph/geometry'

import {
  changeStaysWithinLayer,
  nodeRequiresAtomicChunk,
  RenderChunkIndex,
  type RenderChunk,
  type RenderChunkPictureCache
} from '#core/canvas/renderer/chunks'

import type { TileImageCache } from './cache'
import type { LiftedLayers } from './lifted'
import { changeKeepsDescendantPictures } from './own-change'
import { type ParkedPage, ParkedPages, structureConcernsPage } from './parked'
import {
  applyInvalidations,
  invalidateAllTiles,
  applyStructureChanges,
  type PageTiles,
  type PendingInvalidation,
  type PendingStructureChange
} from './structure'

interface ContentResets {
  pageSwitched: () => void
  tooManyStructureChanges: () => void
}

/**
 * The page the tiles show: its chunk index, the content generation the tiles were built for,
 * and the layer changes recorded since the last frame, applied to the index and the caches
 * built from it when the next frame starts.
 */
export class TilePageContent {
  private chunkIndex: RenderChunkIndex | null = null
  private page: string | null = null
  private contentGeneration = -1
  private pendingInvalidations: PendingInvalidation[] = []
  /** Layers added, removed, moved between parents, or changed in kind since the last frame. */
  private pendingStructure: PendingStructureChange[] = []
  /** When the content last changed, so the background stages wait for a quiet spell. */
  private changedAt = Number.NEGATIVE_INFINITY
  /**
   * Forevector: the pages shown before, with their indexes, so switching back keeps their
   * pictures and tiles; and the graph of the last frame, to tell which page a change is on.
   */
  private readonly parked: ParkedPages
  private graph: SceneGraph | null = null
  /** Forevector: the layers a drag lifted over the tiles, whose changes the tiles do not draw. */
  lifted: LiftedLayers | null = null

  constructor(
    private readonly now: () => number,
    private readonly pictureCache: RenderChunkPictureCache,
    private readonly tileCache: TileImageCache
  ) {
    this.parked = new ParkedPages(pictureCache, (page) => this.release(page))
  }

  /** The page's chunk index, null until a frame builds it. */
  get index(): RenderChunkIndex | null {
    return this.chunkIndex
  }

  /** The content generation the index and the tiles reflect. */
  get generation(): number {
    return this.contentGeneration
  }

  /** When a recorded change last reached the index. */
  get lastChangeAt(): number {
    return this.changedAt
  }

  /**
   * Records that `nodeId` changed, with the bounds of the chunks that drew it; a change that
   * moves it between interruptible and atomic chunks reshapes them and counts as structural.
   */
  invalidateNode(nodeId: string, graph?: SceneGraph, changedKeys?: readonly string[]): void {
    // Forevector: a page shown before keeps the change for when it shows again.
    if (graph) this.parked.invalidateNode(graph, nodeId)
    // Forevector: a lifted layer draws over the tiles as it is; its chunks are rebuilt when it lands.
    if (this.lifted?.has(nodeId)) {
      this.lifted.noteChange(nodeId, changedKeys)
      return
    }
    const owningChunks = this.chunkIndex?.getChunksForNode(nodeId) ?? []
    const node = graph?.getNode(nodeId)
    if (
      graph &&
      node &&
      owningChunks.some((chunk) => chunk.interruptible === nodeRequiresAtomicChunk(graph, node))
    ) {
      this.invalidateStructure(nodeId, node.parentId)
      return
    }
    // Forevector: a container whose own paint or size changed, as an auto layout frame resized by
    // its children, redraws its own chunk; the layers inside keep theirs.
    const ownChunksOnly =
      node !== undefined &&
      changedKeys !== undefined &&
      owningChunks.length > 0 &&
      owningChunks.every((chunk) => chunk.kind === 'self') &&
      changeKeepsDescendantPictures(node, changedKeys)
    const chunks = ownChunksOnly
      ? owningChunks
      : (this.chunkIndex?.getChunksDependingOnNode(nodeId) ?? [])
    const drawn = graph && node ? this.drawnLayerBounds(graph, node, chunks) : undefined
    this.pendingInvalidations.push({
      nodeId,
      previousBounds:
        drawn ?? chunks.map(({ minX, minY, maxX, maxY }) => ({ minX, minY, maxX, maxY })),
      layerOnly: drawn !== undefined,
      ownChunksOnly
    })
  }

  /**
   * Where the tiles show `node`, when it lies inside one subtree chunk whose picture recorded it
   * and its change draws only where it does: its bounds, or none when it drew nothing. Undefined
   * otherwise, and the whole chunk is drawn again.
   */
  private drawnLayerBounds(
    graph: SceneGraph,
    node: SceneNode,
    chunks: readonly RenderChunk[]
  ): VisualBounds[] | undefined {
    const chunk = chunks.length === 1 ? chunks.at(0) : undefined
    if (chunk?.kind !== 'subtree') return undefined
    if (!changeStaysWithinLayer(graph, node, chunk.nodeId)) return undefined
    const drawn = this.pictureCache.drawnBounds(chunk.id, node.id)
    if (drawn === undefined) return undefined
    return drawn ? [drawn] : []
  }

  /** Records that `nodeId` was added, removed, or moved under another parent. */
  invalidateStructure(nodeId: string, parentId?: string | null): void {
    // Forevector: each page records only the changes on it, so loading or editing another page
    // no longer builds this one's index again; a page shown before keeps them for its return.
    const graph = this.graph
    if (graph) this.parked.invalidateStructure(graph, nodeId, parentId ?? null)
    // Forevector: layers lifted over the tiles land at a structural change, which may rebuild
    // their chunks under them.
    if (this.lifted) this.lifted.broken = true
    if (!this.chunkIndex) return
    if (
      graph &&
      this.page &&
      !structureConcernsPage(graph, this.page, this.chunkIndex, nodeId, parentId ?? null)
    ) {
      return
    }
    this.pendingStructure.push({ nodeId, parentId: parentId ?? null })
  }

  /** Whether changes recorded since the last frame still await it. */
  hasPendingWork(): boolean {
    return this.pendingInvalidations.length > 0 || this.pendingStructure.length > 0
  }

  /**
   * Brings the index up to the frame: applies the recorded changes to the page it was built
   * for, and builds it for `pageId` when there is none. A reset drops every tile when the page's
   * structure changed too much to apply a subtree at a time; another page shown keeps them.
   */
  sync(
    graph: SceneGraph,
    pageId: string | null,
    contentGeneration: number,
    resets: ContentResets
  ): void {
    this.graph = graph
    // Forevector: the page shown until now is kept, with its index and the changes not yet
    // applied, and a page shown before comes back with its own, applied below.
    if (this.chunkIndex && this.page !== pageId) {
      this.parkCurrent()
      resets.pageSwitched()
      if (pageId) this.restore(pageId)
    }
    // Node changes arrive through invalidateNode() and structural ones through
    // invalidateStructure(), so a new content generation on its own is a redraw request (every
    // requestRender() bumps it) and the rendered tiles stay valid. Invalidations also arrive
    // without a new generation, as when an image preview decodes.
    if (this.chunkIndex && this.page === pageId && this.pendingStructure.length > 0) {
      this.applyPendingStructure(graph, contentGeneration, resets.tooManyStructureChanges)
    }
    if (
      this.chunkIndex &&
      this.page === pageId &&
      (this.contentGeneration !== contentGeneration || this.pendingInvalidations.length > 0)
    ) {
      this.applyPendingInvalidations(graph, contentGeneration)
    }
    // Without an index nothing can be shown, so a page that arrives mid-gesture builds its index
    // at once; its tiles then fill in under the moving budget rather than after the gesture.
    if (this.chunkIndex === null && pageId) {
      this.ensureIndex(graph, pageId, contentGeneration)
    }
  }

  /**
   * Forevector: takes `layers` out of the tiles, which render again without them where they
   * were; until they land, their changes reach them alone and the tiles stay as they are.
   */
  lift(layers: LiftedLayers, contentGeneration: number): void {
    const page = this.pageTiles()
    if (!page) return
    this.lifted = layers
    page.index.setExcluded(layers.excludedIds)
    invalidateAllTiles(
      page,
      [...layers.startBounds(), ...layers.followerBounds()],
      contentGeneration
    )
    this.changedAt = this.now()
  }

  /**
   * Forevector: draws `chunks`, which came to overlap the lifted layers, over them from now on;
   * the tiles under them render again without them.
   */
  follow(layers: LiftedLayers, chunks: readonly RenderChunk[]): void {
    const page = this.pageTiles()
    if (!page || chunks.length === 0) return
    layers.follow(chunks)
    page.index.setExcluded(layers.excludedIds)
    invalidateAllTiles(page, chunks, this.generation)
    this.changedAt = this.now()
  }

  /**
   * Forevector: puts the lifted layers back into the tiles: their chunks are built again where
   * they are now at the next sync, and the tiles under them render again with them.
   */
  land(): void {
    const layers = this.lifted
    if (!layers) return
    this.lifted = null
    this.chunkIndex?.setExcluded(null)
    if (this.chunkIndex)
      for (const change of layers.landingChanges()) this.pendingStructure.push(change)
    // What followed them is in the index where it is; the tiles under it render it again.
    const page = this.pageTiles()
    if (page) invalidateAllTiles(page, layers.followerBounds(), this.generation)
  }

  /** Drops the index and every recorded change. */
  reset(): void {
    this.lifted = null
    this.parked.clear()
    this.chunkIndex?.dispose()
    this.chunkIndex = null
    this.page = null
    this.contentGeneration = -1
    this.changedAt = Number.NEGATIVE_INFINITY
    this.pendingInvalidations = []
    this.pendingStructure = []
  }

  /** Forevector: keeps the current page to show again; nothing is current until a page is. */
  private parkCurrent(): void {
    this.land()
    if (this.chunkIndex && this.page) {
      this.parked.park({
        pageId: this.page,
        index: this.chunkIndex,
        contentGeneration: this.contentGeneration,
        invalidations: this.pendingInvalidations,
        structure: this.pendingStructure
      })
    } else {
      this.chunkIndex?.dispose()
    }
    this.chunkIndex = null
    this.page = null
    this.contentGeneration = -1
    this.pendingInvalidations = []
    this.pendingStructure = []
  }

  /** Forevector: shows `pageId` with the index it was parked with, when it was. */
  private restore(pageId: string): void {
    const page = this.parked.take(pageId)
    if (!page) return
    this.chunkIndex = page.index
    this.page = page.pageId
    this.contentGeneration = page.contentGeneration
    this.pendingInvalidations = page.invalidations
    this.pendingStructure = page.structure
  }

  /** Forevector: lets go of the pictures and tiles of a page no longer kept. */
  private release(page: ParkedPage): void {
    for (const chunkId of page.index.chunkIds()) this.pictureCache.forget(chunkId)
    this.tileCache.dropPage(page.pageId)
  }

  private applyPendingInvalidations(graph: SceneGraph, contentGeneration: number): void {
    const page = this.pageTiles()
    if (!page) return
    applyInvalidations(
      page,
      graph,
      this.pendingInvalidations,
      contentGeneration,
      this.lifted?.chunkIds
    )
    if (this.pendingInvalidations.length > 0) this.changedAt = this.now()
    this.pendingInvalidations = []
    this.contentGeneration = contentGeneration
  }

  private applyPendingStructure(
    graph: SceneGraph,
    contentGeneration: number,
    invalidate: () => void
  ): void {
    const page = this.pageTiles()
    if (!page) return
    if (!applyStructureChanges(page, graph, this.pendingStructure, contentGeneration)) {
      invalidate()
      return
    }
    this.pendingStructure = []
    this.contentGeneration = contentGeneration
    this.changedAt = this.now()
  }

  private pageTiles(): PageTiles | null {
    if (!this.chunkIndex || !this.page) return null
    return {
      index: this.chunkIndex,
      pageId: this.page,
      pictureCache: this.pictureCache,
      tileCache: this.tileCache
    }
  }

  private ensureIndex(graph: SceneGraph, pageId: string | null, contentGeneration: number): void {
    if (this.chunkIndex && this.page === pageId && this.contentGeneration === contentGeneration) {
      return
    }
    this.chunkIndex?.dispose()
    // Forevector: the pages kept to show again keep their pictures; only this page's go.
    if (this.parked.size === 0) this.pictureCache.clear()
    this.tileCache.markStale(contentGeneration)
    this.page = pageId
    this.contentGeneration = contentGeneration
    // A fresh index already reflects every change recorded before it was built.
    this.pendingInvalidations = []
    this.pendingStructure = []
    this.chunkIndex = pageId ? RenderChunkIndex.build(graph, pageId).index : null
    if (this.chunkIndex && this.parked.size > 0) {
      for (const chunkId of this.chunkIndex.chunkIds()) this.pictureCache.forget(chunkId)
    }
  }
}
