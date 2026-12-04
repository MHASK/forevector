import { omit } from 'es-toolkit'

import type { Fill, GradientInterpolation } from '@open-pencil/scene-graph'

/**
 * Forevector: the colour space each Interpolation choice blends in, as its menu row names it under
 * the choice. These are the spaces' own names, the same in every language, so no catalog has them.
 */
export const INTERPOLATION_SPACES: Record<GradientInterpolation, string> = {
  SRGB: 'sRGB',
  OKLAB: 'OKLAB',
  OKLCH: 'OKLCH'
}

/** The space `fill` blends in; a paint that names none blends in plain sRGB. */
export function interpolationOf(fill: Fill): GradientInterpolation {
  return fill.gradientInterpolation ?? 'SRGB'
}

/**
 * `fill` set to blend in `mode`. The plain sRGB blend is stored as no setting at all, as every
 * paint made before the choice existed has it, so choosing it leaves the paint as it was.
 */
export function withInterpolation(fill: Fill, mode: GradientInterpolation): Fill {
  return mode === 'SRGB'
    ? omit(fill, ['gradientInterpolation'])
    : { ...fill, gradientInterpolation: mode }
}
