import type { Surface } from '@onnich/canvaskit'
import type { SceneGraph } from '@onnich/scene-graph'

import { paintPageBackground } from '#core/canvas/page/background'
import {
  type RenderChunkIndex,
  type RenderChunkPictureCache,
  drawRenderChunkDirect
} from '#core/canvas/renderer/chunks'
import { rendererNow } from '#core/canvas/renderer/clock'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import { enterTileTextDetail } from '#core/canvas/text/draw/low-detail'

import { TILE_DEVICE_SIZE, type TileKey } from './geometry'
import {
  isBoundedAtomicBlurChunk,
  type RenderedTile,
  renderTile,
  type TileRegion,
  tileRegion
} from './render'
import type { TileJob } from './scheduler'
import { makeTileSurface, type TileSurfacePool } from './surface-pool'

/** Chunks a part draws at the least, so a tile always moves on, while they are cheap. */
const LEAST_CHUNKS_PER_PART = 32
/**
 * The least time a part may take, however little of the frame is left. Chunks whose pictures are
 * not yet recorded can take a millisecond or more each: 32 of them took frames of 50 ms as a
 * large page was still filling in its background tiles, such as the first press after it opened.
 * Past its time, a part stops after any chunk, the first always drawn.
 */
const LEAST_PART_MS = 4
/** Of a part's time, what drawing takes before its submission is first measured. */
const FIRST_DRAW_SHARE = 0.45
const LEAST_DRAW_SHARE = 0.2
const MOST_DRAW_SHARE = 0.8

/** A tile drawn in parts, its surface holding what its earlier parts drew. */
interface TileInParts {
  identity: string
  key: TileKey
  region: TileRegion
  surface: Surface
  pooled: boolean
  /** The first chunk the next part draws. */
  next: number
  renderMs: number
  allocationMs: number
  drawMs: number
  flushMs: number
  /** Of a part's time, the share drawing took in the last one. */
  drawShare: number
}

/** Whether `job` is drawn in parts: a background tile, which nothing on screen waits for. */
export function drawnInParts(job: TileJob): boolean {
  return job.kind !== 'downsample' && job.priority === 'overscan'
}

function identityOf(job: TileJob, renderer: SkiaRenderer): string {
  const { key } = job
  return `${key.pageId}:${key.level}:${key.x}:${key.y}:${job.contentGeneration}:${renderer.fontGeneration}`
}

/**
 * Background tiles drawn over frames, a frame's budget at a time. The page copy a
 * zoom out stands on draws every chunk of the page into one tile, sixteen thousand on a large
 * page, whose drawing and submission took one frame of 150 ms or more as the page opened. Here
 * each frame draws some of its chunks, in order, onto a surface kept for the tile, recording
 * their pictures as it goes, and submits them; the tile is taken for the cache only once its
 * last chunk is drawn, so nothing shows in part. A content or font change, which renews its
 * chunks' pictures, starts the tile over. Tiles on screen are drawn at once (`renderTile`).
 */
export class TileParts {
  private current: TileInParts | null = null
  /** A tile drawn whole, waiting to be taken. */
  private done: { identity: string; tile: RenderedTile } | null = null

  constructor(
    private readonly pictureCache: RenderChunkPictureCache,
    private readonly surfacePool: TileSurfacePool,
    private readonly now: () => number = rendererNow
  ) {}

  /**
   * Draws the next part of `job`'s tile within `remainingMs`; true once the tile is whole, or
   * cannot be drawn in parts, so `render` gives it.
   */
  step(
    renderer: SkiaRenderer,
    graph: SceneGraph,
    index: RenderChunkIndex,
    job: TileJob,
    remainingMs: number
  ): boolean {
    const startedAt = this.now()
    const identity = identityOf(job, renderer)
    if (this.done?.identity === identity) return true
    if (this.current?.identity !== identity) {
      this.drop()
      const started = this.start(renderer, job, index, identity)
      if (!started) return true
      this.current = started
    }
    const tile = this.current
    this.drawPart(renderer, graph, tile, startedAt, remainingMs)
    tile.renderMs += this.now() - startedAt
    if (tile.next < tile.region.chunks.length) return false
    this.current = null
    this.done = { identity, tile: this.finish(tile) }
    return true
  }

  /** `job`'s tile: the one its parts drew, or for any other job, the tile drawn at once. */
  render(
    renderer: SkiaRenderer,
    graph: SceneGraph,
    index: RenderChunkIndex,
    job: TileJob
  ): RenderedTile | null {
    const done = this.done
    if (done && done.identity === identityOf(job, renderer)) {
      this.done = null
      return done.tile
    }
    return renderTile(renderer, graph, index, job.key, this.pictureCache, this.surfacePool)
  }

  /** Gives back what a tile left part drawn holds; 1 when there was one, as a cancelled job. */
  drop(): number {
    const tile = this.current
    const done = this.done
    this.current = null
    this.done = null
    done?.tile.image?.delete()
    if (!tile) return done ? 1 : 0
    if (tile.pooled) this.surfacePool.release(tile.surface)
    else tile.surface.dispose()
    return 1
  }

  /** The tile's surface, its page colour painted; null for a tile over nothing or no surface. */
  private start(
    renderer: SkiaRenderer,
    job: TileJob,
    index: RenderChunkIndex,
    identity: string
  ): TileInParts | null {
    const startedAt = this.now()
    const region = tileRegion(index, job.key)
    if (region.chunks.length === 0) return null
    const pooled = region.margin === 0
    const surface = pooled
      ? this.surfacePool.acquire(renderer)
      : makeTileSurface(renderer, TILE_DEVICE_SIZE + 2 * region.margin)
    if (!surface) return null
    const allocationMs = this.now() - startedAt
    const canvas = surface.getCanvas()
    const { bounds } = region
    canvas.save()
    try {
      const origin = { x: -bounds.minX * job.key.level, y: -bounds.minY * job.key.level }
      paintPageBackground(renderer, canvas, origin, job.key.level)
    } finally {
      canvas.restore()
    }
    return {
      identity,
      key: job.key,
      region,
      surface,
      pooled,
      next: 0,
      renderMs: this.now() - startedAt,
      allocationMs,
      drawMs: 0,
      flushMs: 0,
      drawShare: FIRST_DRAW_SHARE
    }
  }

  /** Draws chunks while the part's share of the budget lasts, then submits them. */
  private drawPart(
    renderer: SkiaRenderer,
    graph: SceneGraph,
    tile: TileInParts,
    startedAt: number,
    remainingMs: number
  ): void {
    const { key, region, surface } = tile
    const { bounds, chunks } = region
    const canvas = surface.getCanvas()
    const previousDetail = renderer.images.detailScale
    renderer.images.detailScale = key.level
    const leaveTextDetail = enterTileTextDetail(renderer, key.level)
    const drawStartedAt = this.now()
    const drawUntil = startedAt + Math.max(0, remainingMs) * tile.drawShare
    const partEndsAt = startedAt + Math.max(LEAST_PART_MS, remainingMs)
    const first = tile.next
    canvas.save()
    try {
      canvas.scale(key.level, key.level)
      canvas.translate(-bounds.minX, -bounds.minY)
      canvas.clipRect(
        renderer.ck.LTRBRect(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY),
        renderer.ck.ClipOp.Intersect,
        false
      )
      for (const chunk of chunks.slice(first)) {
        const drawnHere = tile.next - first
        if (drawnHere >= LEAST_CHUNKS_PER_PART && this.now() >= drawUntil) break
        if (drawnHere > 0 && this.now() >= partEndsAt) break
        // A chunk drawn for the first time readies its layers over parts.
        if (!this.pictureCache.prepare(renderer, graph, chunk, () => this.now() >= partEndsAt))
          break
        tile.next++
        if (isBoundedAtomicBlurChunk(graph, chunk)) {
          const previous = renderer.boundEffectLayersToViewport
          renderer.boundEffectLayersToViewport = true
          try {
            drawRenderChunkDirect(renderer, canvas, graph, chunk)
          } finally {
            renderer.boundEffectLayersToViewport = previous
          }
          continue
        }
        canvas.drawPicture(this.pictureCache.get(renderer, graph, chunk))
      }
    } finally {
      canvas.restore()
      renderer.images.detailScale = previousDetail
      leaveTextDetail()
    }
    const drawMs = this.now() - drawStartedAt
    const flushStartedAt = this.now()
    surface.flush()
    const flushMs = this.now() - flushStartedAt
    tile.drawMs += drawMs
    tile.flushMs += flushMs
    if (drawMs + flushMs > 0) {
      const share = drawMs / (drawMs + flushMs)
      tile.drawShare = Math.min(MOST_DRAW_SHARE, Math.max(LEAST_DRAW_SHARE, share))
    }
  }

  private finish(tile: TileInParts): RenderedTile {
    const { key, region, surface } = tile
    const { margin, chunks } = region
    const snapshotStartedAt = this.now()
    const image =
      margin > 0
        ? surface.makeImageSnapshot([
            margin,
            margin,
            margin + TILE_DEVICE_SIZE,
            margin + TILE_DEVICE_SIZE
          ])
        : surface.makeImageSnapshot()
    const snapshotMs = this.now() - snapshotStartedAt
    if (tile.pooled) this.surfacePool.release(surface)
    else surface.dispose()
    return {
      key,
      image,
      chunkCount: chunks.length,
      estimatedCost: chunks.reduce((total, chunk) => total + chunk.estimatedCost, 0),
      renderMs: tile.renderMs + snapshotMs,
      allocationMs: tile.allocationMs,
      drawMs: tile.drawMs,
      flushMs: tile.flushMs,
      snapshotMs
    }
  }
}
