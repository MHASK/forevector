import type { Fill, ImageScaleMode } from '@open-pencil/scene-graph'
import { coverImageTransform } from '@open-pencil/scene-graph/images'

type Size = { width: number; height: number }

/**
 * Forevector: the framings a fill row's Fit segments offer, in their order. Contain and Cover are
 * the measured panel's two, our Fit and Fill; Crop and Tile follow as icon segments.
 */
export const FIT_MODES = [
  'FIT',
  'FILL',
  'CROP',
  'TILE'
] as const satisfies readonly ImageScaleMode[]

/** Forevector: the framing an image or video fill draws with; none is Fill, as the renderer has it. */
export function fitOf(fill: Fill): ImageScaleMode {
  return fill.imageScaleMode ?? 'FILL'
}

/**
 * Forevector: the fill framed by `mode`, or null when it already is. As the fill picker's framing
 * select does, a new crop starts over from the Fill framing; without the layer's or image's size
 * the renderer frames it as Fill does.
 */
export function withFit(
  fill: Fill,
  mode: ImageScaleMode,
  layer: Size | null,
  image: Size | null
): Fill | null {
  if (mode === fitOf(fill)) return null
  const next: Fill = { ...fill, imageScaleMode: mode }
  if (mode === 'CROP')
    next.imageTransform =
      layer && image
        ? coverImageTransform(layer.width, layer.height, image.width, image.height)
        : undefined
  return next
}
