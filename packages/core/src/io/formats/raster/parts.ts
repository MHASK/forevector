import type { CanvasKit, Surface } from '@onnich/canvaskit'
import type { SceneGraph } from '@onnich/scene-graph'
import type { VisualBounds } from '@onnich/scene-graph/geometry'

import type { SkiaRenderer } from '#core/canvas'
import {
  buildChunks,
  countDescendants,
  subtreeBounds,
  type RenderChunk
} from '#core/canvas/renderer/chunks/build'
import { drawRenderChunkDirect } from '#core/canvas/renderer/chunks/record'
import { rendererNow } from '#core/canvas/renderer/clock'
import { withSceneExport } from '#core/canvas/renderer/pipeline'
import { isBoundedAtomicBlurChunk } from '#core/canvas/renderer/tiles/render'

import { encodedRaster, openRaster, type OpenRaster, type RasterTarget } from './surface'
import {
  coverFrame,
  frameTarget,
  THUMBNAIL_ENCODING,
  thumbnailFrame,
  type ThumbnailFit,
  type ThumbnailFrame
} from './thumbnail'

/**
 * Covers and thumbnails drawn over slices of the main thread. Drawn at once, the
 * cover of a large page took 300 ms or more, after every edit that a recovery copy or a save
 * followed, and landed in whatever the person was doing; here the page is drawn a few chunks at
 * a time, as the tiles draw it, each slice when `slices` gives one.
 */
export interface RasterSlices {
  /** Resolves when the drawing may go on, with the milliseconds its next slice may take. */
  next(): Promise<number>
  /**
   * A value that changes as the document does. A drawing that sees it change starts over, so
   * it shows the document as one state of it; it is finished as it is after two such starts.
   */
  stamp?: () => unknown
}

/** Starts over a drawing takes when the document changes under it; then it draws on. */
const RESTARTS = 2

function overlaps(a: VisualBounds, b: VisualBounds): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
}

/** The chunks of the page child `topId` in draw order, those over `region` when given. */
function chunksOf(
  graph: SceneGraph,
  topId: string,
  topIndex: number,
  region: VisualBounds | null
): RenderChunk[] {
  if (region) {
    const bounds = subtreeBounds(graph, topId)
    if (!bounds || !overlaps(bounds, region)) return []
  }
  const { counts } = countDescendants(graph, [topId])
  const chunks = buildChunks(graph, topId, topId, topIndex, counts)
  return region ? chunks.filter((chunk) => overlaps(chunk, region)) : chunks
}

function drawChunk(
  renderer: SkiaRenderer,
  raster: OpenRaster,
  graph: SceneGraph,
  chunk: RenderChunk
): void {
  // A layer removed since its chunk was built draws nothing.
  if (!graph.getNode(chunk.nodeId)) return
  if (!isBoundedAtomicBlurChunk(graph, chunk)) {
    drawRenderChunkDirect(renderer, raster.canvas, graph, chunk)
    return
  }
  const previous = renderer.boundEffectLayersToViewport
  renderer.boundEffectLayersToViewport = true
  try {
    drawRenderChunkDirect(renderer, raster.canvas, graph, chunk)
  } finally {
    renderer.boundEffectLayersToViewport = previous
  }
}

/** Where a page's drawing has got to: the page children it has built chunks of, and drawn. */
interface PageDrawing {
  renderer: SkiaRenderer
  raster: OpenRaster
  graph: SceneGraph
  region: VisualBounds | null
  tops: readonly string[]
  top: number
  queue: RenderChunk[]
  next: number
}

function drawn(page: PageDrawing): boolean {
  return page.top >= page.tops.length && page.next >= page.queue.length
}

/** Draws chunks, building those of the next page child as it reaches it, until `until`. */
function drawSlice(page: PageDrawing, until: number): void {
  const { renderer, raster, graph } = page
  raster.draw(() => {
    withSceneExport(renderer, graph, () => {
      do {
        if (page.next < page.queue.length) {
          drawChunk(renderer, raster, graph, page.queue[page.next++])
        } else if (page.top < page.tops.length) {
          page.queue = chunksOf(graph, page.tops[page.top], page.top, page.region)
          page.next = 0
          page.top++
        }
      } while (!drawn(page) && rendererNow() < until)
    })
  })
}

/**
 * Draws the page of `target` onto `raster`, chunk by chunk, a slice at a time; false when the
 * document changed from `stamp` meanwhile, so the drawing should start over.
 */
async function drawPage(
  page: PageDrawing,
  slices: RasterSlices,
  firstSliceMs: number,
  stamp: { value: unknown } | null
): Promise<boolean> {
  let sliceMs = firstSliceMs
  for (;;) {
    drawSlice(page, rendererNow() + sliceMs)
    if (drawn(page)) return true
    sliceMs = await slices.next()
    if (stamp && slices.stamp?.() !== stamp.value) return false
  }
}

/**
 * Draws `target` as `drawRaster` does, over slices: the page's chunks over `region`, the part of
 * the page the target shows, or all of them; then `read` takes the result.
 */
export async function drawRasterInParts<T>(
  ck: CanvasKit,
  renderer: SkiaRenderer,
  target: () => { target: RasterTarget; region: VisualBounds | null } | null,
  slices: RasterSlices,
  read: (target: RasterTarget) => (surface: Surface) => T | null
): Promise<T | null> {
  for (let attempt = 0; ; attempt++) {
    const sliceMs = await slices.next()
    const stamp = attempt < RESTARTS && slices.stamp ? { value: slices.stamp() } : null
    const drawn = renderer.withoutTextEdit(target)
    if (!drawn) return null
    const raster = openRaster(ck, renderer, drawn.target)
    if (!raster) return null
    const { graph, pageId } = drawn.target
    const page: PageDrawing = {
      renderer,
      raster,
      graph,
      region: drawn.region,
      tops: [...(graph.getNode(pageId)?.childIds ?? [])],
      top: 0,
      queue: [],
      next: 0
    }
    try {
      if (!(await drawPage(page, slices, sliceMs, stamp))) continue
      return raster.finish(read(drawn.target))
    } finally {
      raster.dispose()
    }
  }
}

function framed(
  ck: CanvasKit,
  graph: SceneGraph,
  pageId: string,
  frame: ThumbnailFrame | null,
  nodeIds: readonly string[] | undefined
): { target: RasterTarget; region: VisualBounds | null } | null {
  if (!frame) return null
  const target = frameTarget(ck, graph, pageId, frame, nodeIds)
  return target ? { target, region: frame.bounds } : null
}

/** `renderThumbnail`, drawn over slices of the main thread. */
export function renderThumbnailInParts(
  ck: CanvasKit,
  renderer: SkiaRenderer,
  graph: SceneGraph,
  pageId: string,
  width: number,
  height: number,
  slices: RasterSlices,
  fit: ThumbnailFit = 'contain',
  nodeIds?: readonly string[]
): Promise<Uint8Array<ArrayBuffer> | null> {
  return drawRasterInParts(
    ck,
    renderer,
    () =>
      framed(
        ck,
        graph,
        pageId,
        thumbnailFrame(graph, pageId, width, height, fit, nodeIds),
        nodeIds
      ),
    slices,
    (target) => encodedRaster(ck, target, THUMBNAIL_ENCODING)
  )
}

/** `renderCover`, drawn over slices of the main thread. */
export function renderCoverInParts(
  ck: CanvasKit,
  renderer: SkiaRenderer,
  graph: SceneGraph,
  pageId: string,
  width: number,
  height: number,
  slices: RasterSlices,
  nodeIds?: readonly string[]
): Promise<Uint8Array<ArrayBuffer> | null> {
  return drawRasterInParts(
    ck,
    renderer,
    () => framed(ck, graph, pageId, coverFrame(graph, pageId, width, height, nodeIds), nodeIds),
    slices,
    (target) => encodedRaster(ck, target, THUMBNAIL_ENCODING)
  )
}
