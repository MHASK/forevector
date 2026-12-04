import type { Canvas, CanvasKit, ImageFilter } from '@open-pencil/canvaskit'
import type { SceneNode } from '@open-pencil/scene-graph'
import {
  hasDrawnLayerFilter,
  layerFilterSteps,
  type LayerFilterStep
} from '@open-pencil/scene-graph/paints'

import { resetEffectLayerPaint } from '#core/canvas/renderer/paints'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'

/**
 * Forevector: a layer's CSS-style filters as one Skia image filter: each colour matrix and blur
 * runs on the last one's result, as CSS chains its filter functions. A colour filter clamps its
 * result, so matrices are not folded together, which would skip the clamp in between.
 */
export function makeLayerFilterChain(
  ck: CanvasKit,
  steps: readonly LayerFilterStep[]
): ImageFilter | null {
  let chain: ImageFilter | null = null
  for (const step of steps) {
    let next: ImageFilter
    if (step.kind === 'blur') {
      next = ck.ImageFilter.MakeBlur(step.sigma, step.sigma, ck.TileMode.Decal, chain)
    } else {
      const color = ck.ColorFilter.MakeMatrix(step.matrix)
      next = ck.ImageFilter.MakeColorFilter(color, chain)
      color.delete()
    }
    chain?.delete()
    chain = next
  }
  return chain
}

function stepKey(step: LayerFilterStep): string {
  return step.kind === 'blur' ? `b${step.sigma}` : `m${step.matrix.join(',')}`
}

/** The filter a layer's drawn filters make, kept between frames by their values; null for none. */
export function layerFiltersImageFilter(r: SkiaRenderer, node: SceneNode): ImageFilter | null {
  const steps = layerFilterSteps(node.filters)
  if (steps.length === 0) return null
  const key = `lf:${steps.map(stepKey).join('|')}`
  const cached = r.imageFilterCache.get(key)
  if (cached) return cached
  const made = makeLayerFilterChain(r.ck, steps)
  if (made) r.imageFilterCache.set(key, made)
  return made
}

/** Whether a layer has filters to draw through. */
export function hasDrawnLayerFilters(node: Pick<SceneNode, 'filters'>): boolean {
  return hasDrawnLayerFilter(node.filters)
}

/**
 * Opens the layer a node's filters draw through, in `bounds`, which hold everything the layer
 * draws and its blur's reach. Returns whether one was opened, for `endLayerFilters`.
 */
export function beginLayerFilters(
  r: SkiaRenderer,
  canvas: Canvas,
  node: SceneNode,
  bounds: Float32Array | null
): boolean {
  const filter = layerFiltersImageFilter(r, node)
  if (!filter) return false
  resetEffectLayerPaint(r)
  r.effectLayerPaint.setImageFilter(filter)
  canvas.saveLayer(r.effectLayerPaint, bounds)
  resetEffectLayerPaint(r)
  return true
}

export function endLayerFilters(r: SkiaRenderer, canvas: Canvas, opened: boolean): void {
  if (!opened) return
  canvas.restore()
  resetEffectLayerPaint(r)
}
