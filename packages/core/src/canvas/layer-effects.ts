import type { Canvas } from '@open-pencil/canvaskit'
import type { SceneNode } from '@open-pencil/scene-graph'

import { beginLayerFilters, endLayerFilters, hasDrawnLayerFilters } from './filters/layer'
import type { RenderOverlays, SkiaRenderer } from './renderer/skia'
import {
  beginShaderEffects,
  endShaderEffects,
  hasDrawnShaderEffects
} from './shader-effects/render'

/**
 * Forevector: the layers a node's CSS-style filters (`./filters/layer`) and shader effects
 * (`./shader-effects/render`) draw through, over everything the layer draws, its blur included.
 * The shader effects run first and the filters on their result, as the panel lists them.
 */
export interface OpenedLayerEffects {
  filters: boolean
  shaders: boolean
}

const NONE: OpenedLayerEffects = Object.freeze({ filters: false, shaders: false })

/** Whether a node draws through filters or shader effects, so its layer needs bounds. */
export function hasLayerEffects(node: SceneNode): boolean {
  return hasDrawnLayerFilters(node) || hasDrawnShaderEffects(node)
}

/** Opens the layers a node's filters and shader effects draw through, in `bounds`. */
export function beginLayerEffects(
  r: SkiaRenderer,
  canvas: Canvas,
  node: SceneNode,
  overlays: Pick<RenderOverlays, 'rotationPreview'>,
  bounds: Float32Array | null
): OpenedLayerEffects {
  const filters = hasDrawnLayerFilters(node) && beginLayerFilters(r, canvas, node, bounds)
  const shaders = beginShaderEffects(r, canvas, node, overlays, bounds)
  return filters || shaders ? { filters, shaders } : NONE
}

/** Closes what `beginLayerEffects` opened, innermost first. */
export function endLayerEffects(r: SkiaRenderer, canvas: Canvas, opened: OpenedLayerEffects): void {
  endShaderEffects(r, canvas, opened.shaders)
  endLayerFilters(r, canvas, opened.filters)
}
