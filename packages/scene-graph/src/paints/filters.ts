import type { Color } from '../primitives'
import type { Effect, LayerFilter, LayerFilterType } from '../types'

/**
 * CSS-style layer filters. Each one draws as CSS's filter function of the same name
 * (Filter Effects Module Level 1, § 13): a colour matrix for every type but blur, which is a
 * Gaussian of the amount as its deviation. They run in order, each on the last one's result,
 * clamped in between, in sRGB, as CSS's shorthand functions run.
 */

/** The filter types in the order the panel offers them. */
export const LAYER_FILTER_TYPES = [
  'BLUR',
  'BRIGHTNESS',
  'CONTRAST',
  'SATURATE',
  'GRAYSCALE',
  'HUE_ROTATE',
  'INVERT',
  'SEPIA'
] as const satisfies readonly LayerFilterType[]

/** How a filter's amount reads: px of blur, degrees of hue, or a factor shown as a percentage. */
export type LayerFilterUnit = 'px' | 'deg' | '%'

export interface LayerFilterSpec {
  /** The CSS function's name. */
  css: string
  unit: LayerFilterUnit
  /** The amount a new filter starts at, one that shows what the filter does. */
  initial: number
  /** The amount at which the filter changes nothing. */
  neutral: number
  /** The slider's range, in the amount's own terms; a typed amount may go past its end. */
  sliderMax: number
  /** The largest amount CSS draws differently; larger ones draw as it. */
  max: number
}

export const LAYER_FILTER_SPECS: Record<LayerFilterType, LayerFilterSpec> = {
  BLUR: { css: 'blur', unit: 'px', initial: 4, neutral: 0, sliderMax: 50, max: Infinity },
  BRIGHTNESS: {
    css: 'brightness',
    unit: '%',
    initial: 1.2,
    neutral: 1,
    sliderMax: 2,
    max: Infinity
  },
  CONTRAST: { css: 'contrast', unit: '%', initial: 1.2, neutral: 1, sliderMax: 2, max: Infinity },
  SATURATE: { css: 'saturate', unit: '%', initial: 1.5, neutral: 1, sliderMax: 2, max: Infinity },
  GRAYSCALE: { css: 'grayscale', unit: '%', initial: 1, neutral: 0, sliderMax: 1, max: 1 },
  HUE_ROTATE: {
    css: 'hue-rotate',
    unit: 'deg',
    initial: 90,
    neutral: 0,
    sliderMax: 360,
    max: Infinity
  },
  INVERT: { css: 'invert', unit: '%', initial: 1, neutral: 0, sliderMax: 1, max: 1 },
  SEPIA: { css: 'sepia', unit: '%', initial: 1, neutral: 0, sliderMax: 1, max: 1 }
}

export function isLayerFilterType(value: unknown): value is LayerFilterType {
  return typeof value === 'string' && (LAYER_FILTER_TYPES as readonly string[]).includes(value)
}

/** A new filter of `type`, at the amount that shows what it does. */
export function createLayerFilter(type: LayerFilterType): LayerFilter {
  return { type, amount: LAYER_FILTER_SPECS[type].initial, visible: true }
}

/**
 * The amount a filter draws with: a negative one draws as none, as CSS refuses it, and one past
 * what CSS draws differently as that.
 */
export function drawnFilterAmount(filter: Pick<LayerFilter, 'type' | 'amount'>): number {
  if (!Number.isFinite(filter.amount)) return LAYER_FILTER_SPECS[filter.type].neutral
  if (filter.type === 'HUE_ROTATE') return filter.amount
  return Math.min(Math.max(filter.amount, 0), LAYER_FILTER_SPECS[filter.type].max)
}

/** Whether a filter changes what the layer draws: shown, and away from its neutral amount. */
export function drawsLayerFilter(filter: LayerFilter): boolean {
  if (!filter.visible) return false
  const amount = drawnFilterAmount(filter)
  if (filter.type === 'HUE_ROTATE') return amount % 360 !== 0
  return amount !== LAYER_FILTER_SPECS[filter.type].neutral
}

/**
 * Whether any of a layer's filters draws. A layer a peer or an older document gave no filter list
 * draws none.
 */
export function hasDrawnLayerFilter(filters: readonly LayerFilter[] | undefined): boolean {
  return filters?.some(drawsLayerFilter) ?? false
}

/** The filters a layer draws, in order. */
export function drawnLayerFilters(filters: readonly LayerFilter[] | undefined): LayerFilter[] {
  return (filters ?? []).filter(drawsLayerFilter)
}

/**
 * A 4×5 colour matrix, row-major: rows of red, green, blue, and alpha out, each over red, green,
 * blue, and alpha in and an offset, on unpremultiplied colours from 0 to 1.
 */
export type ColorMatrix20 = number[]

const IDENTITY: ColorMatrix20 = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]

/** A matrix that scales each colour channel by `slope` and adds `intercept`, as `feFuncX` linear does. */
function linear(slope: number, intercept: number): ColorMatrix20 {
  return [
    slope,
    0,
    0,
    0,
    intercept,
    0,
    slope,
    0,
    0,
    intercept,
    0,
    0,
    slope,
    0,
    intercept,
    0,
    0,
    0,
    1,
    0
  ]
}

/** A 3×3 colour matrix as a 4×5 one that keeps alpha and adds nothing. */
function rgb(m: readonly number[]): ColorMatrix20 {
  return [m[0], m[1], m[2], 0, 0, m[3], m[4], m[5], 0, 0, m[6], m[7], m[8], 0, 0, 0, 0, 0, 1, 0]
}

/**
 * The colour matrix a filter draws with, as the Filter Effects spec defines its function; null
 * for a blur, which is no matrix.
 */
export function layerFilterMatrix(
  filter: Pick<LayerFilter, 'type' | 'amount'>
): ColorMatrix20 | null {
  const amount = drawnFilterAmount(filter)
  switch (filter.type) {
    case 'BLUR':
      return null
    // feComponentTransfer, type linear: slope = amount.
    case 'BRIGHTNESS':
      return linear(amount, 0)
    // feComponentTransfer, type linear: slope = amount, intercept = -(0.5 * amount) + 0.5.
    case 'CONTRAST':
      return linear(amount, -0.5 * amount + 0.5)
    // feComponentTransfer, type table: tableValues = "amount (1 - amount)".
    case 'INVERT':
      return linear(1 - 2 * amount, amount)
    case 'SATURATE':
      return rgb(saturateMatrix(amount))
    case 'GRAYSCALE': {
      const s = 1 - amount
      return rgb([
        0.2126 + 0.7874 * s,
        0.7152 - 0.7152 * s,
        0.0722 - 0.0722 * s,
        0.2126 - 0.2126 * s,
        0.7152 + 0.2848 * s,
        0.0722 - 0.0722 * s,
        0.2126 - 0.2126 * s,
        0.7152 - 0.7152 * s,
        0.0722 + 0.9278 * s
      ])
    }
    case 'SEPIA': {
      const s = 1 - amount
      return rgb([
        0.393 + 0.607 * s,
        0.769 - 0.769 * s,
        0.189 - 0.189 * s,
        0.349 - 0.349 * s,
        0.686 + 0.314 * s,
        0.168 - 0.168 * s,
        0.272 - 0.272 * s,
        0.534 - 0.534 * s,
        0.131 + 0.869 * s
      ])
    }
    case 'HUE_ROTATE':
      return rgb(hueRotateMatrix(amount))
  }
  // A type this build does not know, as from a newer file, draws no matrix.
  return null
}

/** feColorMatrix type="saturate" of `s`. */
function saturateMatrix(s: number): number[] {
  return [
    0.213 + 0.787 * s,
    0.715 - 0.715 * s,
    0.072 - 0.072 * s,
    0.213 - 0.213 * s,
    0.715 + 0.285 * s,
    0.072 - 0.072 * s,
    0.213 - 0.213 * s,
    0.715 - 0.715 * s,
    0.072 + 0.928 * s
  ]
}

/** feColorMatrix type="hueRotate" of `degrees`. */
function hueRotateMatrix(degrees: number): number[] {
  const radians = (degrees * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  return [
    0.213 + cos * 0.787 - sin * 0.213,
    0.715 - cos * 0.715 - sin * 0.715,
    0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143,
    0.715 + cos * 0.285 + sin * 0.14,
    0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787,
    0.715 - cos * 0.715 + sin * 0.715,
    0.072 + cos * 0.928 + sin * 0.072
  ]
}

/** The identity colour matrix, which changes nothing. */
export function identityColorMatrix(): ColorMatrix20 {
  return [...IDENTITY]
}

/**
 * `color` (unpremultiplied, 0 to 1) through `matrix`, clamped to 0–1 as a filter primitive's
 * result is. The renderer leaves this to Skia; tests and exports read colours with it.
 */
export function applyColorMatrix(matrix: ColorMatrix20, color: Color): Color {
  const row = (i: number) =>
    Math.min(
      1,
      Math.max(
        0,
        matrix[i] * color.r +
          matrix[i + 1] * color.g +
          matrix[i + 2] * color.b +
          matrix[i + 3] * color.a +
          matrix[i + 4]
      )
    )
  return { r: row(0), g: row(5), b: row(10), a: row(15) }
}

/** One step a layer's filters draw in: a Gaussian blur, or a colour matrix. */
export type LayerFilterStep =
  | { kind: 'blur'; sigma: number }
  | { kind: 'matrix'; matrix: ColorMatrix20 }

/** The steps a layer's drawn filters run, in order. */
export function layerFilterSteps(filters: readonly LayerFilter[] | undefined): LayerFilterStep[] {
  return drawnLayerFilters(filters).map((filter) => {
    const matrix = layerFilterMatrix(filter)
    return matrix ? { kind: 'matrix', matrix } : { kind: 'blur', sigma: drawnFilterAmount(filter) }
  })
}

/**
 * The deviation of one Gaussian that blurs as far as every drawn blur filter does together:
 * Gaussians in a row add their variances.
 */
export function combinedFilterBlurSigma(filters: readonly LayerFilter[] | undefined): number {
  let variance = 0
  for (const filter of drawnLayerFilters(filters)) {
    if (filter.type === 'BLUR') variance += drawnFilterAmount(filter) ** 2
  }
  return Math.sqrt(variance)
}

function cssNumber(value: number): string {
  return String(Number(value.toFixed(4)))
}

/** A filter as its CSS function: `blur(4px)`, `hue-rotate(90deg)`, `brightness(1.2)`. */
export function layerFilterToCSS(filter: Pick<LayerFilter, 'type' | 'amount'>): string {
  const spec = LAYER_FILTER_SPECS[filter.type]
  const amount = drawnFilterAmount(filter)
  if (spec.unit === 'px') return `${spec.css}(${cssNumber(amount)}px)`
  if (spec.unit === 'deg') return `${spec.css}(${cssNumber(amount)}deg)`
  return `${spec.css}(${cssNumber(amount)})`
}

/** A layer's drawn filters as the value of CSS's `filter`, empty for none. */
export function layerFiltersToCSS(filters: readonly LayerFilter[] | undefined): string {
  return drawnLayerFilters(filters).map(layerFilterToCSS).join(' ')
}

/** A colour matrix as SVG's `feColorMatrix` `values` attribute. */
export function colorMatrixToSVGValues(matrix: ColorMatrix20): string {
  return matrix.map(cssNumber).join(' ')
}

/** Whether two radii a `.fig` record wrote are one, its float32 rounding aside. */
function sameRadius(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(b))
}

/**
 * A layer's effects and filters as a `.fig` record keeps them: `filters` and `blur` from its
 * plugin-data note, and `effects` as read. The record was written with a layer blur of radius
 * `blur` last in place of the blur filters, so that blur comes back off; a last layer blur that
 * changed since, as after an edit in Figma, stays and stands in for the blur filters instead.
 */
export function restoreLayerFilters(
  effects: Effect[],
  note: { filters: LayerFilter[]; blur?: number } | undefined
): { effects: Effect[]; filters?: LayerFilter[] } {
  if (!note) return { effects }
  const filters = note.filters.map((filter) => ({ ...filter }))
  if (note.blur === undefined) return { effects, filters }
  const last = effects.at(-1)
  const written =
    last !== undefined &&
    (last.type === 'LAYER_BLUR' || last.type === 'FOREGROUND_BLUR') &&
    !last.progressive &&
    sameRadius(last.radius, note.blur)
  if (written) return { effects: effects.slice(0, -1), filters }
  return { effects, filters: filters.filter((filter) => filter.type !== 'BLUR') }
}
