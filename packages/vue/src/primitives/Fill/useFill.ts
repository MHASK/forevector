import { omit } from 'es-toolkit'
import { computed } from 'vue'
import type { Ref } from 'vue'

import type { Fill, GradientStop } from '@open-pencil/scene-graph'
import { DEFAULT_GRADIENT_TRANSFORM, defaultGradientStops } from '@open-pencil/scene-graph/gradient'
import { densifyGradientStops } from '@open-pencil/scene-graph/paints'
import type { Color } from '@open-pencil/scene-graph/primitives'

import {
  colorCSS,
  linearGradientCSS,
  SRGB_SPACES,
  useColorSpaces,
  type ColorSpaces
} from '#vue/controls/color-model/space'

import type { FillCategory } from './types'

const FILL_CATEGORY: Partial<Record<Fill['type'], FillCategory>> = {
  SOLID: 'SOLID',
  GRADIENT_LINEAR: 'GRADIENT',
  GRADIENT_RADIAL: 'GRADIENT',
  GRADIENT_ANGULAR: 'GRADIENT',
  GRADIENT_DIAMOND: 'GRADIENT',
  IMAGE: 'IMAGE',
  // Forevector: video fills.
  VIDEO: 'VIDEO'
}

function effectiveColor(color: Color, opacity: number): Color {
  return { ...color, a: color.a * opacity }
}

function gradientCSS(stops: readonly GradientStop[], opacity: number, spaces: ColorSpaces): string {
  return linearGradientCSS(
    'to right',
    stops.map((stop) => ({ color: effectiveColor(stop.color, opacity), position: stop.position })),
    spaces
  )
}

export function fillCategory(fill: Fill): FillCategory {
  return FILL_CATEGORY[fill.type] ?? 'SOLID'
}

export function fillIsTransparent(fill: Fill): boolean {
  if (fill.opacity < 1) return true
  if (fillCategory(fill) === 'GRADIENT')
    return fill.gradientStops?.some((stop) => stop.color.a < 1) ?? fill.color.a < 1
  return fill.color.a < 1
}

/** A swatch's CSS background for `fill`, whose colors are stored and shown in `spaces`. */
export function fillSwatchBackground(fill: Fill, spaces: ColorSpaces = SRGB_SPACES): string {
  if (fillCategory(fill) === 'GRADIENT' && fill.gradientStops?.length) {
    // Forevector: blended as the canvas draws it, in OKLab or OKLCH when the paint is set to.
    const stops = densifyGradientStops(
      fill.gradientStops,
      fill.gradientInterpolation,
      spaces.stored
    )
    return gradientCSS(stops, fill.opacity, spaces)
  }
  return colorCSS(effectiveColor(fill.color, fill.opacity), spaces)
}

/** Fill category state and immutable conversion actions without picker or popover behavior. */
export function useFill(fill: Ref<Fill>, onUpdate: (fill: Fill) => void) {
  const category = computed(() => fillCategory(fill.value))
  const spaces = useColorSpaces()
  const swatchBackground = computed(() => fillSwatchBackground(fill.value, spaces.value))
  const transparent = computed(() => fillIsTransparent(fill.value))

  function toSolid() {
    if (category.value === 'SOLID') return
    const color = fill.value.gradientStops?.[0]?.color ?? fill.value.color
    onUpdate({ ...fill.value, type: 'SOLID', color: { ...color } })
  }

  function toGradient() {
    if (category.value === 'GRADIENT') return
    const gradientStops = fill.value.gradientStops?.length
      ? structuredClone(fill.value.gradientStops)
      : defaultGradientStops(fill.value.color)
    onUpdate({
      ...fill.value,
      type: 'GRADIENT_LINEAR',
      gradientStops,
      gradientTransform: fill.value.gradientTransform ?? { ...DEFAULT_GRADIENT_TRANSFORM }
    })
  }

  function toImage() {
    if (category.value === 'IMAGE') return
    onUpdate({ ...fill.value, type: 'IMAGE' })
  }

  /**
   * Forevector: as Figma's Video tab, starts a video paint with no clip, shown as the empty
   * pattern until one is chosen; another paint's image is not taken as a poster.
   */
  function toVideo() {
    if (category.value === 'VIDEO') return
    onUpdate({
      ...omit(fill.value, ['imageHash', 'videoHash']),
      type: 'VIDEO',
      imageScaleMode: fill.value.imageScaleMode ?? 'FILL'
    })
  }

  const actions = { toSolid, toGradient, toImage, toVideo }

  return {
    category,
    swatchBackground,
    transparent,
    actions,
    toSolid,
    toGradient,
    toImage,
    toVideo
  }
}
