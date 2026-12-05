import type { Canvas, Path } from '@onnich/canvaskit'
import type { SceneGraph } from '@onnich/scene-graph'

import type { RenderChunkIndex, RenderChunkPictureCache } from '#core/canvas/renderer/chunks'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import { enterTileTextDetail } from '#core/canvas/text/draw/low-detail'

import type { TilePageContent } from './content'
import { tileWorldBounds, type TileWorldBounds } from './geometry'
import { emptyLiftStats, LiftedLayers } from './lifted'
import type { TilePlan } from './planner'

/** Runs `draw` with images and text at the detail a tile of `level` draws them. */
export function atTileDetail<T>(renderer: SkiaRenderer, level: number, draw: () => T): T {
  const previousDetail = renderer.images.detailScale
  renderer.images.detailScale = level
  const leaveTextDetail = enterTileTextDetail(renderer, level)
  try {
    return draw()
  } finally {
    renderer.images.detailScale = previousDetail
    leaveTextDetail()
  }
}

/** The visible tiles not yet rendered again since `drawn` changed, which a landing covers. */
function waitingTiles(
  visible: TilePlan['visible'],
  drawn: readonly TileWorldBounds[],
  contentGeneration: number
): TileWorldBounds[] {
  return visible
    .filter(({ tile }) => !tile || tile.outdated || tile.contentGeneration !== contentGeneration)
    .map(({ key }) => tileWorldBounds(key))
    .filter((tile) =>
      drawn.some(
        (area) =>
          tile.minX < area.maxX &&
          tile.maxX > area.minX &&
          tile.minY < area.maxY &&
          tile.maxY > area.minY
      )
    )
}

/**
 * The tiled scene's lifted layers (`./lifted`): which a drag holds, when they leave
 * the tiles and land again, and drawing them over the tiles.
 */
export class TileLiftControl {
  /** What layers lifted over the tiles drew, which a test or a bench reads. */
  readonly stats = emptyLiftStats()
  /** The layers a transforming drag holds, to lift over the tiles while it lasts. */
  private request: ReadonlySet<string> | null = null
  /** A selection that could not be lifted, not tried again until another is. */
  private refused: string | null = null
  /** The layers drawn over the tiles; landed, until the tiles show them again. */
  private lifted: LiftedLayers | null = null
  private landing: LiftedLayers | null = null
  /**
   * Whether the lifted layers are out of the tiles. A press holds them before they move, still
   * drawn by the tiles; they come out as the first change to them arrives.
   */
  private out = false
  /** A requested layer changed before it was lifted, so it lifts out at once. */
  private due = false

  /** `dropQueuedWork` drops the tile work queued, which would draw the layers where they were. */
  constructor(
    private readonly content: TilePageContent,
    private readonly pictureCache: RenderChunkPictureCache,
    private readonly dropQueuedWork: () => void
  ) {}

  /** Holds `ids` from the next frame, as a drag presses them, or lets them go with null. */
  hold(ids: ReadonlySet<string> | null): void {
    const request = ids !== null && ids.size > 0 ? ids : null
    if (request !== this.request) this.due = false
    this.request = request
    if (this.request === null) this.refused = null
  }

  /** Held layers leave the tiles as they first change; a requested one not yet held lifts at once. */
  changed(nodeId: string): void {
    if (this.lifted && !this.out && this.lifted.has(nodeId)) this.liftOut()
    else if (!this.lifted && this.request?.has(nodeId)) this.due = true
  }

  /** Held layers are let go at a structural change, as lifted ones land. */
  structureChanged(): void {
    if (this.lifted && !this.out) this.lifted.broken = true
  }

  /** Whether a transforming drag holds layers, from its press to its end. */
  get pressed(): boolean {
    return this.request !== null
  }

  /** Whether layers are held, still drawn by the tiles. */
  get held(): boolean {
    return this.lifted !== null && !this.out
  }

  /**
   * Lifts the requested layers when they can be; they leave the tiles, which render again
   * without them, as they first change.
   */
  plan(
    renderer: SkiaRenderer,
    graph: SceneGraph,
    index: RenderChunkIndex,
    level: number,
    contentGeneration: number
  ): void {
    const request = this.request
    if (!request || this.lifted || this.landing) return
    const key = [...request].join(',')
    if (key === this.refused) return
    const layers = atTileDetail(renderer, level, () =>
      LiftedLayers.lift(renderer, graph, index, this.pictureCache, request, key, this.stats)
    )
    if (!layers) {
      this.refused = key
      return
    }
    this.lifted = layers
    this.out = false
    if (this.due) this.liftOut(contentGeneration)
  }

  /** Takes the held layers out of the tiles, which until then drew them where they lay. */
  private liftOut(contentGeneration = this.content.generation): void {
    if (!this.lifted || this.out) return
    this.dropQueuedWork()
    this.content.lift(this.lifted, contentGeneration)
    this.out = true
  }

  /**
   * Lands the lifted layers when the drag ends, the selection changes, a layer inside is added or
   * removed, or one drawn after them that came to overlap them cannot be drawn over them. They
   * keep drawing over the tiles not yet rendered again with them, so they never blink out.
   */
  land(): void {
    const lifted = this.lifted
    if (!lifted) return
    const index = this.content.index
    const request = this.request
    const covering =
      index && request && !lifted.broken && [...request].join(',') === lifted.selectionKey
        ? lifted.covering(index)
        : null
    if (covering) {
      // What came to overlap them draws over them, as the page draws it.
      if (this.out) this.content.follow(lifted, covering)
      else lifted.follow(covering)
      return
    }
    this.due = false
    if (!this.out) {
      // Held and never changed: the tiles still draw them.
      lifted.dispose()
      this.lifted = null
      return
    }
    this.out = false
    this.content.land()
    this.stats.lands++
    this.dropQueuedWork()
    this.lifted = null
    this.landing?.dispose()
    this.landing = lifted
  }

  drop(): void {
    this.lifted?.dispose()
    this.lifted = null
    this.out = false
    this.due = false
    this.landing?.dispose()
    this.landing = null
  }

  /**
   * The lifted layers over the tiles; landed ones over tiles still without them. Layers `held`
   * since before this frame draw their images ready, the tiles still drawing them.
   */
  draw(
    renderer: SkiaRenderer,
    canvas: Canvas,
    graph: SceneGraph,
    viewport: TileWorldBounds,
    level: number,
    visible: TilePlan['visible'],
    contentGeneration: number,
    held: boolean
  ): void {
    const layers = this.lifted ?? this.landing
    if (!layers) return
    if (layers === this.lifted && !this.out) {
      if (held)
        atTileDetail(renderer, level, () => layers.prepare(renderer, graph, viewport, level))
      return
    }
    let clip: Path | null = null
    if (layers === this.landing) {
      const drawn = [...layers.bounds(), ...layers.followerBounds()]
      const waiting = waitingTiles(visible, drawn, contentGeneration)
      if (waiting.length === 0) {
        layers.dispose()
        this.landing = null
        return
      }
      const builder = new renderer.ck.PathBuilder()
      for (const tile of waiting) {
        builder.addRect(renderer.ck.LTRBRect(tile.minX, tile.minY, tile.maxX, tile.maxY))
      }
      clip = builder.detachAndDelete()
    }
    canvas.save()
    try {
      if (clip) canvas.clipPath(clip, renderer.ck.ClipOp.Intersect, false)
      atTileDetail(renderer, level, () => layers.draw(renderer, canvas, graph, viewport, level))
    } finally {
      canvas.restore()
      clip?.delete()
    }
  }
}
