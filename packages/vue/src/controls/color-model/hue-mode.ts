import type { ColorProfile } from '@onnich/scene-graph'
import { linearSRGBMatrix, type OkHCLColor } from '@onnich/scene-graph/color'

/**
 * What a hue change does to a colour the new hue cannot show at the same lightness and
 * chroma. `closest` takes the nearest colour the profile shows at the new hue, measured in Oklab;
 * `chroma` keeps the chroma and moves the lightness until it fits; `lightness` keeps the lightness
 * and gives up chroma, as CSS gamut mapping does.
 */
export type HueChangeMode = 'closest' | 'chroma' | 'lightness'

export const HUE_CHANGE_MODES = ['closest', 'chroma', 'lightness'] as const

/**
 * How far past 0 or 1 a linear component may land and still count as inside. Well under the
 * profile check's own allowance, so a colour found here never reads as clipped there.
 */
const TOLERANCE = 1e-9
/** Halvings of a search: chroma comes out within 0.5 / 2^24, far below a visible step. */
const SEARCH_STEPS = 24
/** Past the chroma of any colour sRGB or Display P3 shows. */
const CHROMA_LIMIT = 0.5
/** Lightness samples across a range before a search narrows in on the best one. */
const SCAN_SAMPLES = 48
const GOLDEN = (Math.sqrt(5) - 1) / 2

type Matrix = readonly number[] | null

const fromLinearSRGB = new Map<ColorProfile, Matrix>()

function invert(m: readonly number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h
  const B = -(d * i - f * g)
  const C = d * h - e * g
  const det = a * A + b * B + c * C
  return [
    A / det,
    -(b * i - c * h) / det,
    (b * f - c * e) / det,
    B / det,
    (a * i - c * g) / det,
    -(a * f - c * d) / det,
    C / det,
    -(a * h - b * g) / det,
    (a * e - b * d) / det
  ]
}

/** The matrix from linear sRGB into `profile`'s linear components; null for sRGB itself. */
function profileMatrix(profile: ColorProfile): Matrix {
  if (profile === 'srgb') return null
  let matrix = fromLinearSRGB.get(profile)
  if (matrix === undefined) {
    matrix = invert(linearSRGBMatrix(profile))
    fromLinearSRGB.set(profile, matrix)
  }
  return matrix
}

/**
 * Whether `profile` shows the OkLCh colour, from its linear components: the transfer curve maps 0
 * to 1 onto itself, so these fit exactly when the encoded ones do. The Oklab matrices are the ones
 * the colour library uses, so the edge falls where the document's own check puts it.
 */
function inside(l: number, c: number, h: number, matrix: Matrix): boolean {
  const radians = (h * Math.PI) / 180
  const a = c * Math.cos(radians)
  const b = c * Math.sin(radians)
  const L = (l + 0.3963377773761749 * a + 0.2158037573099136 * b) ** 3
  const M = (l - 0.1055613458156586 * a - 0.0638541728258133 * b) ** 3
  const S = (l - 0.0894841775298119 * a - 1.2914855480194092 * b) ** 3
  let red = 4.0767416360759574 * L - 3.3077115392580616 * M + 0.2309699031821044 * S
  let green = -1.2684379732850317 * L + 2.6097573492876887 * M - 0.3413193760026573 * S
  let blue = -0.0041960761386756 * L - 0.7034186179359362 * M + 1.7076146940746117 * S
  if (matrix) {
    ;[red, green, blue] = [
      matrix[0] * red + matrix[1] * green + matrix[2] * blue,
      matrix[3] * red + matrix[4] * green + matrix[5] * blue,
      matrix[6] * red + matrix[7] * green + matrix[8] * blue
    ]
  }
  return [red, green, blue].every((v) => v >= -TOLERANCE && v <= 1 + TOLERANCE)
}

/** The most chroma, up to `limit`, the profile shows at lightness `l` and hue `h`. */
function maxChroma(l: number, h: number, limit: number, matrix: Matrix): number {
  if (inside(l, limit, h, matrix)) return limit
  let low = 0
  let high = limit
  for (let step = 0; step < SEARCH_STEPS; step++) {
    const mid = (low + high) / 2
    if (inside(l, mid, h, matrix)) low = mid
    else high = mid
  }
  return low
}

/** The `x` in `[low, high]` where `cost` is least: a scan, then a golden-section search. */
function minimize(low: number, high: number, cost: (x: number) => number): number {
  let best = low
  let bestCost = cost(low)
  const step = (high - low) / SCAN_SAMPLES
  for (let sample = 1; sample <= SCAN_SAMPLES; sample++) {
    const x = low + step * sample
    const value = cost(x)
    if (value < bestCost) {
      best = x
      bestCost = value
    }
  }
  let a = Math.max(low, best - step)
  let b = Math.min(high, best + step)
  for (let round = 0; round < SEARCH_STEPS; round++) {
    const left = b - GOLDEN * (b - a)
    const right = a + GOLDEN * (b - a)
    if (cost(left) < cost(right)) b = right
    else a = left
  }
  const refined = (a + b) / 2
  return cost(refined) < bestCost ? refined : best
}

/** The lightness and chroma of the most chromatic colour the profile shows at hue `h`. */
function cusp(h: number, matrix: Matrix): { l: number; c: number } {
  const l = minimize(0, 1, (x) => -maxChroma(x, h, CHROMA_LIMIT, matrix))
  return { l, c: maxChroma(l, h, CHROMA_LIMIT, matrix) }
}

function normalizeHue(value: number): number {
  const hue = value % 360
  return hue < 0 ? hue + 360 : hue
}

function closest(l: number, c: number, h: number, matrix: Matrix): { l: number; c: number } {
  const reduced = maxChroma(l, h, c, matrix)
  const reach = c - reduced
  if (reach <= 0) return { l, c }
  const distance = (x: number) => Math.hypot(x - l, c - maxChroma(x, h, c, matrix))
  const best = minimize(Math.max(0, l - reach), Math.min(1, l + reach), distance)
  return distance(best) < reach ? { l: best, c: maxChroma(best, h, c, matrix) } : { l, c: reduced }
}

function keepChroma(l: number, c: number, h: number, matrix: Matrix): { l: number; c: number } {
  if (inside(l, c, h, matrix)) return { l, c }
  const top = cusp(h, matrix)
  if (c >= top.c) return top
  // At a chroma under the cusp's the lightnesses that fit form one run around the cusp: walk from
  // the colour's lightness toward the cusp until it fits.
  let outside = l
  let fits = top.l
  for (let step = 0; step < SEARCH_STEPS; step++) {
    const mid = (outside + fits) / 2
    if (inside(mid, c, h, matrix)) fits = mid
    else outside = mid
  }
  return { l: fits, c }
}

/** Lightness and chroma at `h`, brought inside the profile's `matrix` the way `mode` asks. */
function fitHue(
  mode: HueChangeMode,
  l: number,
  c: number,
  h: number,
  matrix: Matrix
): { l: number; c: number } {
  if (mode === 'lightness') return { l, c: maxChroma(l, h, c, matrix) }
  if (mode === 'chroma') return keepChroma(l, c, h, matrix)
  return closest(l, c, h, matrix)
}

/**
 * `color` at `hue`, brought inside `profile` the way `mode` asks. A colour the profile already
 * shows at the new hue keeps its lightness and chroma in every mode.
 */
export function mapHueChange(
  color: OkHCLColor,
  hue: number,
  mode: HueChangeMode,
  profile: ColorProfile = 'srgb'
): OkHCLColor {
  const h = normalizeHue(hue)
  const l = Math.min(1, Math.max(0, color.l))
  const c = Math.max(0, color.c)
  const matrix = profileMatrix(profile)
  const fitted = fitHue(mode, l, c, h, matrix)
  return { ...color, h, l: fitted.l, c: fitted.c }
}
