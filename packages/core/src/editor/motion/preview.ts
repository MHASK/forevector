import { animatedLayersAt, type AnimatedLayer } from '@open-pencil/scene-graph/motion'

import type { EditorContext } from '#core/editor/types'
import { withMotionLayout } from '#core/layout/motion'

/**
 * Forevector: a frame's timeline shown on the canvas at a moment, as Figma's Motion mode shows
 * the playhead: each animating layer under the frame as it is drawn then.
 */
export interface MotionPreview {
  rootId: string
  /** Seconds from the start of the timeline. */
  time: number
  layers: ReadonlyMap<string, AnimatedLayer>
}

/**
 * Forevector: shows a frame's timeline on the canvas at a moment, for Motion mode's playhead to
 * scrub and play, and puts the canvas back as the document is.
 */
export function createMotionPreviewActions(ctx: EditorContext) {
  /**
   * Draws the layers under `rootId` as its timeline has them at `time` (seconds), laid out again
   * where a keyframe changes a size inside an auto layout. Edits keep showing at that moment.
   */
  function previewMotion(rootId: string, time: number): void {
    if (!ctx.graph.getNode(rootId)) {
      stopMotionPreview()
      return
    }
    const layers = withMotionLayout(ctx.graph, [rootId], animatedLayersAt(ctx.graph, rootId, time))
    ctx.state.motionPreview = { rootId, time, layers }
    ctx.requestRepaint()
  }

  function stopMotionPreview(): void {
    if (!ctx.state.motionPreview) return
    ctx.state.motionPreview = null
    ctx.requestRepaint()
  }

  // Another document or page has none of the previewed layers.
  ctx.onEditorEvent('graph:replaced', stopMotionPreview)
  ctx.onEditorEvent('page:changed', stopMotionPreview)
  // An edit changes what the moment shows: a keyframe added, moved, or removed, or a base value.
  ctx.onEditorEvent('node:updated', () => {
    const shown = ctx.state.motionPreview
    if (shown) previewMotion(shown.rootId, shown.time)
  })

  return { previewMotion, stopMotionPreview }
}
