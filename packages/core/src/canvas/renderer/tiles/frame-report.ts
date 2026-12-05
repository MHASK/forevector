import type { TileImageCache } from './cache'
import type { TilePlan } from './planner'
import type { VisiblePresentation } from './presentation'
import { emptyTileSchedulerMetrics, type TileSchedulerMetrics } from './scheduler'
import { emitTileCoverageComplete, emitTileFrameTrace } from './telemetry'

/** What a tiled frame reports, apart from the controller that draws it. */

export interface TiledSceneFrameResult {
  /** Every visible tile exists at the current level. */
  covered: boolean
  /** Visible tiles are still outstanding: settlement waits for this. */
  pending: boolean
  /**
   * Work beyond the visible tiles remains, the overscan ring, the page copy, the pyramid, or
   * the backdrop ring, which only proceeds in frames, so the caller should keep scheduling them.
   */
  backgroundPending: boolean
  metrics: TileSchedulerMetrics
  /** Tiles of other levels drawn, scaled, where the current level has none yet. */
  fallbackTileCount: number
  /** Visible tile areas no level covers; they show the page colour until their tiles render. */
  uncoveredAreaCount: number
  /** Those of the uncovered areas that lie over the page's content rather than empty canvas. */
  uncoveredContentAreaCount: number
}

/** A frame with nothing to show; `pending` while what it shows is still being made ready. */
export function emptyFrameResult(pending = false): TiledSceneFrameResult {
  return {
    covered: false,
    pending,
    backgroundPending: false,
    metrics: emptyTileSchedulerMetrics(),
    fallbackTileCount: 0,
    uncoveredAreaCount: 1,
    uncoveredContentAreaCount: 1
  }
}

export interface TileFrameFacts {
  level: number
  contentGeneration: number
  navigationGeneration: number
  navigationActive: boolean
  metrics: TileSchedulerMetrics
  visible: TilePlan['visible']
  /** The plan taken after the frame's work: what remains for the next frame. */
  next: TilePlan
  presentation: VisiblePresentation
  /** Background stages remain queued or wait for the content to be still. */
  backgroundQueued: boolean
}

/** Traces each frame, and the first frame at rest that covers a generation of the content. */
export class TileFrameReport {
  private lastCoveredGeneration = ''

  reset(): void {
    this.lastCoveredGeneration = ''
  }

  report(tileCache: TileImageCache, frame: TileFrameFacts): TiledSceneFrameResult {
    const { contentGeneration, navigationGeneration, presentation, visible } = frame
    const covered = presentation.exact.length === visible.length
    emitTileFrameTrace({
      contentGeneration,
      metrics: frame.metrics,
      tileCacheBytes: tileCache.byteSize(),
      tileCacheEntries: tileCache.size(),
      visibleTileCount: visible.length,
      presentedTileCount: presentation.exact.length,
      fallbackTileCount: presentation.fallback.length,
      uncoveredAreaCount: presentation.uncovered,
      uncoveredContentAreaCount: presentation.uncoveredContent,
      covered
    })
    const settledGenerationKey = `${navigationGeneration}:${contentGeneration}`
    if (covered && !frame.navigationActive && this.lastCoveredGeneration !== settledGenerationKey) {
      this.lastCoveredGeneration = settledGenerationKey
      emitTileCoverageComplete(
        frame.level,
        contentGeneration,
        navigationGeneration,
        tileCache.size(),
        tileCache.byteSize()
      )
    }
    const visiblePending = frame.next.visible.some(
      ({ tile }) => tile?.contentGeneration !== contentGeneration
    )
    return {
      covered,
      pending: visiblePending || !covered,
      backgroundPending: !frame.navigationActive && frame.backgroundQueued,
      metrics: frame.metrics,
      fallbackTileCount: presentation.fallback.length,
      uncoveredAreaCount: presentation.uncovered,
      uncoveredContentAreaCount: presentation.uncoveredContent
    }
  }
}
