import type { Canvas } from '@onnich/canvaskit'
import type { SceneGraph, SceneNode } from '@onnich/scene-graph'
import { getWorldMatrix } from '@onnich/scene-graph/coordinate'
import type { VisualBounds } from '@onnich/scene-graph/geometry'

import {
  clipToChunkContext,
  drawRenderChunkDirect,
  subtreeBounds,
  type RenderChunk,
  type RenderChunkIndex,
  type RenderChunkPictureCache
} from '#core/canvas/renderer/chunks'
import { chunkContext, type RenderChunkContext } from '#core/canvas/renderer/chunks/build'
import { documentImageInfo } from '#core/canvas/renderer/colors'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'

import { contains, expanded, intersection, moved } from './lift-bounds'
import { coveringChunks } from './lift-cover'
import { liftRootIds, planLiftedRoot, type LiftedRaster, type LiftedRoot } from './lift-plan'
import { LiftedSubtrees } from './lift-subtrees'
import { makeOffscreenSurface } from './surface-pool'

/**
 * The layers a drag moves, resizes, or rotates, drawn over the tiles every frame
 * instead of inside them. Kept in the tiles, each frame of the gesture recorded their chunks
 * again, rendered every tile under them again, and walked their chunks for every layer that
 * changed; lifted, the tiles under them render once without them and they draw over the tiles.
 * A layer changing, as under a resize, draws straight from the graph, the parts of it left as they
 * were from pictures (`./lift-subtrees`); one that only moves is drawn once to an image, which moves. At the gesture's end they go back into the tiles, and keep
 * drawing over the tiles not yet rendered with them.
 *
 * A layer is lifted only where drawing it last is drawing it in its place: nothing the page draws
 * after it may overlap it, and it may not read the canvas under it. A group around it that draws
 * it into a layer of its own holds it in one chunk, which is lifted whole.
 */

/** How far past the viewport, as a share of its size, the image of a moving layer reaches. */
const RASTER_MARGIN = 0.2
/** The largest image side, in device pixels; a larger layer draws from the graph. */
const MAX_RASTER_SIZE = 4096

/** A root's fields read as it is drawn: where it is, its size, and its turn. */
const PLACE_KEYS: ReadonlySet<string> = new Set([
  'x',
  'y',
  'width',
  'height',
  'rotation',
  'flipX',
  'flipY',
  'primaryAxisSizing',
  'counterAxisSizing',
  'layoutGrow',
  'layoutAlignSelf'
])

/** What lifted layers drew, for a test or a bench to read; and why a lift was refused. */
export interface LiftStats {
  lifts: number
  refused: number
  refusal: string
  lands: number
  drawnDirect: number
  rasterized: number
  moved: number
  /** Parts of changing layers drawn from pictures. */
  pictured: number
}

export function emptyLiftStats(): LiftStats {
  return {
    lifts: 0,
    refused: 0,
    refusal: '',
    lands: 0,
    drawnDirect: 0,
    rasterized: 0,
    moved: 0,
    pictured: 0
  }
}

type WorldMatrix = ReturnType<typeof getWorldMatrix>

function shapeOf(node: SceneNode, world: WorldMatrix, level: number): string {
  return `${level}:${world[0]},${world[1]},${world[3]},${world[4]}:${node.width},${node.height}`
}

/** Whether `node` draws onto the page as onto nothing, so an image of it composes the same. */
function composesAlone(node: SceneNode): boolean {
  return node.blendMode === 'NORMAL' || node.blendMode === 'PASS_THROUGH'
}

/** A chunk drawing `root`'s subtree whole, within `bounds`, as the tiles' chunks of it do. */
function liftedChunk(
  root: LiftedRoot,
  context: RenderChunkContext,
  bounds: VisualBounds
): RenderChunk {
  return {
    id: `${root.nodeId}:lifted`,
    nodeId: root.nodeId,
    kind: 'subtree',
    context,
    interruptible: false,
    painterOrder: root.maxOrder,
    topId: root.nodeId,
    localOrder: 0,
    ...bounds,
    nodeCount: 0,
    estimatedCost: 0,
    backdropReach: 0
  }
}

export class LiftedLayers {
  /** The root each lifted layer lies in, the roots among them. */
  private readonly owners = new Map<string, LiftedRoot>()
  /** The lifted layers' chunks, whose changes the lift draws rather than the tiles. */
  readonly chunkIds = new Set<string>()
  /**
   * Chunks the page draws after a lifted layer that came to overlap it, as the rows below six
   * resized ones: drawn over it from their pictures, in the page's order, rather than by the
   * tiles, which they keep changing like any other chunk.
   */
  private readonly followers = new Map<string, RenderChunk>()
  /** What the tiles leave out: the lifted chunks and those that follow them. */
  excludedIds: ReadonlySet<string> = this.chunkIds
  /** The page's layers changed shape around them: they must land. */
  broken = false
  /** Their images were drawn ahead of the first move. */
  private prepared = false
  /** Each root's parts left as they were, drawn from pictures while it changes. */
  private readonly subtrees = new Map<string, LiftedSubtrees>()

  private constructor(
    readonly selectionKey: string,
    private readonly roots: LiftedRoot[],
    private readonly pictureCache: RenderChunkPictureCache,
    private readonly stats: LiftStats
  ) {
    for (const root of roots) {
      for (const chunk of root.chunks) this.chunkIds.add(chunk.id)
      this.subtrees.set(root.nodeId, new LiftedSubtrees(root.nodeId))
    }
  }

  /**
   * Lifts the selected layers out of `index`, or null when drawing them over the tiles would not
   * draw them as the tiles do. The roots' own pictures are recorded now, where they are.
   */
  static lift(
    renderer: SkiaRenderer,
    graph: SceneGraph,
    index: RenderChunkIndex,
    pictureCache: RenderChunkPictureCache,
    selectedIds: ReadonlySet<string>,
    selectionKey: string,
    stats: LiftStats
  ): LiftedLayers | null {
    const refuse = (reason: string) => {
      stats.refused++
      stats.refusal = reason
      return null
    }
    const rootIds = liftRootIds(graph, index, selectedIds)
    if (typeof rootIds === 'string') return refuse(rootIds)
    const roots: LiftedRoot[] = []
    const owned = new Map<string, LiftedRoot>()
    for (const nodeId of rootIds) {
      const planned = planLiftedRoot(renderer, graph, index, pictureCache, nodeId)
      if (typeof planned === 'string') return refuse(planned)
      roots.push(planned.root)
      for (const id of planned.inside) owned.set(id, planned.root)
    }
    roots.sort((a, b) => a.maxOrder - b.maxOrder)
    const layers = new LiftedLayers(selectionKey, roots, pictureCache, stats)
    for (const [id, root] of owned) layers.owners.set(id, root)
    const covering = layers.covering(index)
    if (!covering) {
      layers.dispose()
      return refuse('covered')
    }
    layers.follow(covering)
    stats.lifts++
    return layers
  }

  /** Whether `nodeId` lies in a lifted layer. */
  has(nodeId: string): boolean {
    return this.owners.has(nodeId)
  }

  /** The roots and their parents when lifted, to build their chunks again when they land. */
  landingChanges(): Array<{ nodeId: string; parentId: string | null }> {
    return this.roots.map(({ nodeId, parentId }) => ({ nodeId, parentId }))
  }

  /** Where the lifted layers were when lifted, which the tiles render again without them. */
  startBounds(): VisualBounds[] {
    return this.roots.map((root) => root.startBounds)
  }

  /** Where the lifted layers drew last. */
  bounds(): VisualBounds[] {
    return this.roots.map((root) => root.bounds)
  }

  /**
   * Records a change to a lifted layer. A root's place, size, and turn are read as it is drawn;
   * its other fields and its descendants' changes draw it again from the graph.
   */
  noteChange(nodeId: string, changedKeys?: readonly string[], graph?: SceneGraph): void {
    const root = this.owners.get(nodeId)
    if (!root) return
    this.subtrees.get(root.nodeId)?.noteChange(graph, nodeId, changedKeys)
    if (root.nodeId === nodeId && changedKeys?.every((key) => PLACE_KEYS.has(key))) return
    root.dirty = true
  }

  /** The chunks that came to overlap the lifted layers since (`./lift-cover`). */
  covering(index: RenderChunkIndex): RenderChunk[] | null {
    return coveringChunks(index, this.roots, this.excludedIds, this.followers)
  }

  /** Draws `chunks` over the lifted layers from now on; the tiles leave them out. */
  follow(chunks: readonly RenderChunk[]): void {
    if (chunks.length === 0) return
    for (const chunk of chunks) this.followers.set(chunk.id, chunk)
    this.excludedIds = new Set([...this.chunkIds, ...this.followers.keys()])
  }

  /** Where the chunks drawn over the lifted layers draw. */
  followerBounds(): VisualBounds[] {
    return [...this.followers.values()].map(({ minX, minY, maxX, maxY }) => ({
      minX,
      minY,
      maxX,
      maxY
    }))
  }

  /**
   * Draws the lifted layers in the page's order onto `canvas`, which maps world space to the
   * screen, at the detail a tile of `level` draws them, over `viewport`.
   */
  draw(
    renderer: SkiaRenderer,
    canvas: Canvas,
    graph: SceneGraph,
    viewport: VisualBounds,
    level: number
  ): void {
    const followers = [...this.followers.values()].sort((a, b) => a.painterOrder - b.painterOrder)
    let next = 0
    const drawFollowersBefore = (order: number) => {
      for (; next < followers.length && followers[next].painterOrder < order; next++) {
        const chunk = followers[next]
        if (intersection(chunk, viewport) === null) continue
        canvas.drawPicture(this.pictureCache.get(renderer, graph, chunk))
      }
    }
    for (const root of this.roots) {
      drawFollowersBefore(root.chunks[0]?.painterOrder ?? root.maxOrder)
      this.drawRoot(renderer, canvas, graph, viewport, level, root)
    }
    drawFollowersBefore(Number.POSITIVE_INFINITY)
  }

  private drawRoot(
    renderer: SkiaRenderer,
    canvas: Canvas,
    graph: SceneGraph,
    viewport: VisualBounds,
    level: number,
    root: LiftedRoot
  ): void {
    const node = graph.getNode(root.nodeId)
    if (!node?.visible) return
    const world = getWorldMatrix(node, graph)
    const shape = shapeOf(node, world, level)
    if (root.shape !== shape) {
      // Resized or turned, it draws from the graph until it holds still again.
      if (root.shape !== '') root.dirty = true
      root.shape = shape
    }
    const context = chunkContext(graph, node)
    if (root.dirty || !composesAlone(node)) {
      root.dirty = false
      root.pristine = false
      this.dropRaster(root)
      this.drawDirect(renderer, canvas, graph, root, context, viewport, level)
      return
    }
    let raster = root.raster
    if (raster) {
      const now = moved(raster.content, world[2] - raster.x, world[5] - raster.y)
      const shown = intersection(now, viewport)
      const region = moved(raster.region, world[2] - raster.x, world[5] - raster.y)
      if (shown && !contains(region, shown)) {
        this.dropRaster(root)
        raster = null
      }
    }
    raster ??= this.rasterize(renderer, graph, root, node, world, context, viewport, level)
    if (!raster) {
      this.drawDirect(renderer, canvas, graph, root, context, viewport, level)
      return
    }
    // Moved by whole device pixels, its texels sit on pixels as an exact tile's do, and copy
    // sharp; moved by fractions, they blurred the text in it while it moved.
    const dx = Math.round((world[2] - raster.x) * level) / level
    const dy = Math.round((world[5] - raster.y) * level) / level
    root.bounds = moved(raster.content, dx, dy)
    const region = moved(raster.region, dx, dy)
    const exact = Math.abs(renderer.zoom * renderer.dpr - level) < 1e-9
    canvas.save()
    clipToChunkContext(renderer, canvas, graph, context)
    canvas.drawImageRectOptions(
      raster.image,
      renderer.ck.LTRBRect(0, 0, raster.image.width(), raster.image.height()),
      renderer.ck.LTRBRect(region.minX, region.minY, region.maxX, region.maxY),
      exact ? renderer.ck.FilterMode.Nearest : renderer.ck.FilterMode.Linear,
      renderer.ck.MipmapMode.None,
      null
    )
    canvas.restore()
    this.stats.moved++
  }

  /**
   * Draws the images of the layers that will move as images, over `viewport`, ahead of their
   * first move, while the tiles still draw them, so that move draws no more than a moved image.
   */
  prepare(renderer: SkiaRenderer, graph: SceneGraph, viewport: VisualBounds, level: number): void {
    if (this.prepared) return
    this.prepared = true
    for (const root of this.roots) {
      if (root.raster || root.dirty) continue
      const node = graph.getNode(root.nodeId)
      if (!node?.visible || !composesAlone(node)) continue
      const world = getWorldMatrix(node, graph)
      root.shape = shapeOf(node, world, level)
      this.rasterize(renderer, graph, root, node, world, chunkContext(graph, node), viewport, level)
    }
  }

  private drawDirect(
    renderer: SkiaRenderer,
    canvas: Canvas,
    graph: SceneGraph,
    root: LiftedRoot,
    context: RenderChunkContext,
    viewport: VisualBounds,
    level: number
  ): void {
    const bounds = subtreeBounds(graph, root.nodeId)
    if (!bounds) return
    root.bounds = bounds
    const shown = intersection(bounds, viewport)
    const subtrees = this.subtrees.get(root.nodeId)
    if (shown && subtrees) {
      subtrees.begin(renderer, viewport, level)
      const before = subtrees.drawn
      renderer.subtreePictures = subtrees
      try {
        drawRenderChunkDirect(renderer, canvas, graph, liftedChunk(root, context, shown))
      } finally {
        renderer.subtreePictures = null
      }
      this.stats.pictured += subtrees.drawn - before
    }
    this.stats.drawnDirect++
  }

  /**
   * Draws `root` once to an image of the part of it near the viewport, without the clips of the
   * layers around it, which apply where the image is drawn. Unchanged since it was lifted, it is
   * drawn from its chunks' pictures, moved; otherwise from the graph. Null when nothing of it is
   * near, or the image would be too large.
   */
  private rasterize(
    renderer: SkiaRenderer,
    graph: SceneGraph,
    root: LiftedRoot,
    node: SceneNode,
    world: WorldMatrix,
    context: RenderChunkContext,
    viewport: VisualBounds,
    level: number
  ): LiftedRaster | null {
    const fromPictures = root.pristine && root.movable
    const dx = world[2] - root.liftX
    const dy = world[5] - root.liftY
    const content = fromPictures ? moved(root.startBounds, dx, dy) : subtreeBounds(graph, node.id)
    if (!content) return null
    const near = intersection(content, expanded(viewport, RASTER_MARGIN))
    if (!near) return null
    const region = {
      minX: Math.floor(near.minX * level) / level,
      minY: Math.floor(near.minY * level) / level,
      maxX: Math.ceil(near.maxX * level) / level,
      maxY: Math.ceil(near.maxY * level) / level
    }
    const width = Math.round((region.maxX - region.minX) * level)
    const height = Math.round((region.maxY - region.minY) * level)
    if (width <= 0 || height <= 0 || width > MAX_RASTER_SIZE || height > MAX_RASTER_SIZE) {
      return null
    }
    const surface = makeOffscreenSurface(
      renderer,
      documentImageInfo(renderer.ck, renderer.documentColorSpace, width, height)
    )
    if (!surface) return null
    try {
      const canvas = surface.getCanvas()
      canvas.clear(renderer.ck.TRANSPARENT)
      canvas.scale(level, level)
      canvas.translate(-region.minX, -region.minY)
      if (fromPictures) {
        canvas.translate(dx, dy)
        // Only the chunks the image reaches: one far off would be recorded for nothing.
        const reach = moved(region, -dx, -dy)
        for (const chunk of root.chunks) {
          if (intersection(chunk, reach) === null) continue
          canvas.drawPicture(this.pictureCache.get(renderer, graph, chunk))
        }
      } else {
        const unclipped = { ...context, clipRect: null, ancestorClipIds: [] }
        drawRenderChunkDirect(renderer, canvas, graph, liftedChunk(root, unclipped, region))
      }
      surface.flush()
      const image = surface.makeImageSnapshot()
      root.raster = { image, region, content, x: world[2], y: world[5] }
      this.stats.rasterized++
      return root.raster
    } finally {
      surface.dispose()
    }
  }

  private dropRaster(root: LiftedRoot): void {
    root.raster?.image.delete()
    root.raster = null
  }

  dispose(): void {
    for (const root of this.roots) this.dropRaster(root)
    for (const subtrees of this.subtrees.values()) subtrees.clear()
  }
}
