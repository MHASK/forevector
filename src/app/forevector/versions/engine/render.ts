/**
 * Forevector: a frame drawn before and after, and the regions that changed (diff.md § Pixels).
 *
 * Each side is drawn offscreen with CanvasKit the way export draws layers (`renderNodesToPixels`),
 * then both are laid over each other in the frame's own coordinates and compared cell by cell.
 * Changed layers' bounds seed the regions; the pixel diff keeps those that show and adds what
 * changed as an effect. Results are cached by the frame's state on each side, and the work awaits
 * between steps so the main thread is never held for long.
 *
 * A renderer keeps paths and pictures by layer id, and an older version of the document has the
 * same ids with other content. `headlessFrameRasterizer` draws with the offscreen renderer export
 * uses, cleared before each job; `canvasKitFrameRasterizer` uses the canvas's renderer and forgets
 * the drawn layers before and after, so neither the diff nor the canvas sees the other's.
 */
import type { CanvasKit } from '@open-pencil/canvaskit'
import type { SkiaRenderer } from '@open-pencil/core/canvas'
import {
  exportBounds,
  renderNodesToPixels,
  withHeadlessExport,
  type RasterPixels
} from '@open-pencil/core/io/formats/raster'
import type { SceneGraph } from '@open-pencil/scene-graph'
import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'
import { sleep } from '@open-pencil/std/timing'

import { frameStateKey } from './hash'
import { diffPixels, mergeRects, placePixels, rectsIntersect, unionRect } from './pixels'
import type {
  FrameDiffRender,
  FrameImage,
  FramePixels,
  FrameRasterizer,
  RenderFrameOptions
} from './types'

/** A turn of the event loop between drawing steps, so input and paint get in. */
const RENDER_YIELD_MS = 0
const DEFAULT_MAX_PIXELS = 4096 * 4096
const DEFAULT_CACHE_SIZE = 32
const WEBP_QUALITY = 90
const PNG_QUALITY = 100

function framePixels(pixels: RasterPixels | null): FramePixels | null {
  return pixels ? { width: pixels.width, height: pixels.height, data: pixels.data } : null
}

function encodeWith(ck: CanvasKit, pixels: FramePixels, format: 'webp' | 'png'): Uint8Array | null {
  const image = ck.MakeImage(
    {
      alphaType: ck.AlphaType.Unpremul,
      colorType: ck.ColorType.RGBA_8888,
      colorSpace: ck.ColorSpace.SRGB,
      width: pixels.width,
      height: pixels.height
    },
    pixels.data,
    pixels.width * 4
  )
  if (!image) return null
  try {
    const webp = format === 'webp'
    const bytes = image.encodeToBytes(
      webp ? ck.ImageFormat.WEBP : ck.ImageFormat.PNG,
      webp ? WEBP_QUALITY : PNG_QUALITY
    )
    return bytes ? new Uint8Array(bytes) : null
  } finally {
    image.delete()
  }
}

/** The layers drawn for `nodeIds`: each and everything under it. */
function drawnIds(graph: SceneGraph, nodeIds: readonly string[]): string[] {
  const out: string[] = []
  const stack = [...nodeIds]
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    const node = graph.getNode(id)
    if (!node) continue
    out.push(id)
    for (const child of node.childIds) stack.push(child)
  }
  return out
}

/** Drops what `renderer` keeps for these layer ids, so the next drawing builds them anew. */
function forgetLayers(renderer: SkiaRenderer, ids: readonly string[]): void {
  for (const id of ids) {
    renderer.nodePaths.invalidate(id)
    renderer.invalidateNodePicture(id)
  }
}

/**
 * Draws with the offscreen renderer that export uses, one job at a time and cleared before each.
 * Safe for any graph; it loads the fonts each side needs.
 */
export function headlessFrameRasterizer(): FrameRasterizer {
  let canvasKit: CanvasKit | null = null
  return {
    render: (graph, pageId, nodeIds, scale) =>
      withHeadlessExport(async (renderer, ck) => {
        canvasKit = ck
        await renderer.prepareForExport(graph, pageId, nodeIds)
        return framePixels(renderNodesToPixels(ck, renderer, graph, pageId, nodeIds, { scale }))
      }),
    encode: (pixels, format) => (canvasKit ? encodeWith(canvasKit, pixels, format) : null)
  }
}

/**
 * Draws with the canvas's renderer (`editor.renderer`); null until the canvas has one. The drawn
 * layers' cached paths and pictures are dropped before and after, so the canvas redraws its own.
 */
export function canvasKitFrameRasterizer(
  renderer: SkiaRenderer | null | undefined
): FrameRasterizer | null {
  if (!renderer) return null
  const ck = renderer.ck
  return {
    async render(graph, pageId, nodeIds, scale) {
      await renderer.prepareForExport(graph, pageId, nodeIds)
      const ids = drawnIds(graph, nodeIds)
      forgetLayers(renderer, ids)
      try {
        return framePixels(renderNodesToPixels(ck, renderer, graph, pageId, nodeIds, { scale }))
      } finally {
        forgetLayers(renderer, ids)
      }
    },
    encode: (pixels, format) => encodeWith(ck, pixels, format)
  }
}

export interface FrameRenderCache {
  get(key: string): FrameDiffRender | undefined
  set(key: string, value: FrameDiffRender): void
  clear(): void
}

/** A small cache of frame renders, the least recently used dropped first. */
export function createFrameRenderCache(limit = DEFAULT_CACHE_SIZE): FrameRenderCache {
  const entries = new Map<string, FrameDiffRender>()
  return {
    get(key) {
      const value = entries.get(key)
      if (value) {
        entries.delete(key)
        entries.set(key, value)
      }
      return value
    },
    set(key, value) {
      entries.delete(key)
      entries.set(key, value)
      for (const oldest of entries.keys()) {
        if (entries.size <= limit) break
        entries.delete(oldest)
      }
    },
    clear: () => entries.clear()
  }
}

/** Where a frame's box starts on the canvas; frame coordinates are measured from here. */
function frameOrigin(graph: SceneGraph, frameId: string): Vector {
  const box = graph.getAbsoluteBounds(frameId)
  return { x: box.x, y: box.y }
}

/** The area a frame draws, shadows included, in its own coordinates. */
function drawnBounds(graph: SceneGraph | null, frameId: string): Rect | null {
  if (!graph?.getNode(frameId) || !graph.pageOf(frameId)) return null
  const bounds = exportBounds(graph, [frameId])
  if (!bounds) return null
  const origin = frameOrigin(graph, frameId)
  return {
    x: bounds.minX - origin.x,
    y: bounds.minY - origin.y,
    width: bounds.maxX - bounds.minX,
    height: bounds.maxY - bounds.minY
  }
}

/** The scale that keeps the larger side's image within `maxPixels`. */
function fittedScale(bounds: Rect, scale: number, maxPixels: number): number {
  const area = bounds.width * bounds.height * scale * scale
  return area > maxPixels && area > 0 ? scale * Math.sqrt(maxPixels / area) : scale
}

function seedRects(graph: SceneGraph | null, frameId: string, ids: readonly string[]): Rect[] {
  if (!graph?.getNode(frameId)) return []
  const origin = frameOrigin(graph, frameId)
  const rects: Rect[] = []
  for (const id of ids) {
    if (!graph.getNode(id)) continue
    const box = graph.getAbsoluteBounds(id)
    rects.push({ x: box.x - origin.x, y: box.y - origin.y, width: box.width, height: box.height })
  }
  return rects
}

/** The cache key of a frame's diff: the frame and its state on each side. */
export function frameDiffKey(
  frameId: string,
  before: SceneGraph | null,
  after: SceneGraph | null,
  scale: number
): string {
  const side = (graph: SceneGraph | null) =>
    graph?.getNode(frameId) ? frameStateKey(graph, frameId) : ''
  return `${frameId}:${side(before)}:${side(after)}:${scale}`
}

/** Draws one side; its bounds are read after drawing, once its layout is settled. */
async function drawSide(
  rasterizer: FrameRasterizer,
  graph: SceneGraph | null,
  frameId: string,
  scale: number,
  encode: RenderFrameOptions['encode']
): Promise<FrameImage | null> {
  const pageId = graph?.getNode(frameId) ? graph.pageOf(frameId) : null
  if (!graph || !pageId) return null
  const pixels = await rasterizer.render(graph, pageId, [frameId], scale)
  const bounds = drawnBounds(graph, frameId)
  if (!pixels || !bounds) return null
  const bytes = encode ? (rasterizer.encode?.(pixels, encode) ?? null) : null
  return { pixels, bytes, scale, bounds }
}

/** Changed regions of two drawn sides laid over each other, in frame coordinates. */
function changedRegions(
  before: FrameImage | null,
  after: FrameImage | null,
  scale: number,
  options: RenderFrameOptions
): Rect[] {
  const area = unionRect(before?.bounds ?? null, after?.bounds ?? null)
  if (!area) return []
  const width = Math.ceil(area.width * scale)
  const height = Math.ceil(area.height * scale)
  const lay = (image: FrameImage | null) =>
    image
      ? placePixels(
          image.pixels,
          {
            x: Math.round((image.bounds.x - area.x) * scale),
            y: Math.round((image.bounds.y - area.y) * scale)
          },
          width,
          height
        )
      : null
  return diffPixels(lay(before), lay(after), options).map((rect) => ({
    x: area.x + rect.x / scale,
    y: area.y + rect.y / scale,
    width: rect.width / scale,
    height: rect.height / scale
  }))
}

/**
 * Draws `frameId` in `before` and `after` (either may lack it) and finds the regions that
 * changed, in frame coordinates. With `cache`, an unchanged pair is drawn once.
 */
export async function renderFrameDiff(
  rasterizer: FrameRasterizer,
  sides: { before: SceneGraph | null; after: SceneGraph | null; frameId: string },
  options: RenderFrameOptions & { cache?: FrameRenderCache } = {}
): Promise<FrameDiffRender> {
  const { frameId, before, after } = sides
  const requested = options.scale ?? 1
  const key = frameDiffKey(frameId, before, after, requested)
  const cached = options.cache?.get(key)
  if (cached) return cached

  const area = unionRect(drawnBounds(before, frameId), drawnBounds(after, frameId))
  const maxPixels = options.maxPixels ?? DEFAULT_MAX_PIXELS
  const scale = area ? fittedScale(area, requested, maxPixels) : requested
  const beforeImage = await drawSide(rasterizer, before, frameId, scale, options.encode)
  await sleep(RENDER_YIELD_MS)
  const afterImage = await drawSide(rasterizer, after, frameId, scale, options.encode)
  await sleep(RENDER_YIELD_MS)

  const pixelRegions = changedRegions(beforeImage, afterImage, scale, options)
  const seedIds = options.seedNodeIds ?? []
  const seeds = [
    ...seedRects(before, frameId, seedIds),
    ...seedRects(after, frameId, seedIds)
  ].filter((seed) => pixelRegions.some((rect) => rectsIntersect(seed, rect)))
  const regions = mergeRects([...seeds, ...pixelRegions])
  const result: FrameDiffRender = { frameId, before: beforeImage, after: afterImage, regions, key }
  options.cache?.set(key, result)
  return result
}
