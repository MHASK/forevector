import { converter, type Oklab, type Oklch } from 'culori'

import { fitIntoProfile } from '../color/management'
import type { Color } from '../primitives'
import type { ColorProfile, Fill, GradientInterpolation, GradientStop } from '../types'
import type { GradientInterpolationRecord } from './schema'

/**
 * Forevector: the colour space a gradient blends its stops in. `SRGB` (or none) is the plain blend
 * every renderer and file format draws natively; `OKLAB` averages colours perceptually, so a
 * gradient between two vivid colours keeps its brightness instead of greying out in the middle;
 * `OKLCH` follows the shorter way round the hue wheel, so it passes through the hues between.
 * Renderers and formats draw only the plain blend, so a gradient in OKLab or OKLCH is drawn and
 * written with extra stops sampled in that space between each pair the author placed; the paint
 * keeps the author's stops.
 */
export const GRADIENT_INTERPOLATIONS = [
  'SRGB',
  'OKLAB',
  'OKLCH'
] as const satisfies readonly GradientInterpolation[]

/**
 * How far the drawn gradient may stray from the true blend, in colour channels 0 to 1: half a step
 * of 8-bit colour. Renderers and formats blend straight between stops in the profile's encoded
 * components, where an OKLab or OKLCH blend curves, most sharply near a saturated end, so a
 * segment is split until a straight line drawn across it lands within this of the blend.
 */
export const GRADIENT_INTERPOLATION_TOLERANCE = 0.5 / 255

/** Every segment is split at least this many times over (8 parts), so no curve hides between samples. */
const MIN_DEPTH = 3
/** And at most this many (512 parts), so a steep end cannot multiply stops without bound. */
const MAX_DEPTH = 9

/** Below this chroma a colour has no hue to keep, as for black, white and greys. */
const ACHROMATIC = 1e-4

const toOklab = converter('oklab')
const toOklch = converter('oklch')

/** Whether `fill` blends its gradient in a space other than the plain one. */
export function hasPerceptualInterpolation(
  fill: Pick<Fill, 'type' | 'gradientInterpolation' | 'gradientStops'>
): boolean {
  return (
    fill.type.startsWith('GRADIENT') &&
    fill.gradientInterpolation !== undefined &&
    fill.gradientInterpolation !== 'SRGB' &&
    (fill.gradientStops?.length ?? 0) > 1
  )
}

function sourceColor(color: Color, profile: ColorProfile) {
  return profile === 'display-p3'
    ? { mode: 'p3' as const, r: color.r, g: color.g, b: color.b, alpha: color.a }
    : { mode: 'rgb' as const, r: color.r, g: color.g, b: color.b, alpha: color.a }
}

const lerp = (from: number, to: number, t: number) => from + (to - from) * t

/** Premultiplied, as CSS mixes colours with alpha, so a fade to transparent keeps its colour. */
function mixOklab(from: Oklab, to: Oklab, t: number): Oklab {
  const fromAlpha = from.alpha ?? 1
  const toAlpha = to.alpha ?? 1
  const alpha = lerp(fromAlpha, toAlpha, t)
  const channel = (a: number, b: number) =>
    alpha === 0 ? lerp(a, b, t) : lerp(a * fromAlpha, b * toAlpha, t) / alpha
  return {
    mode: 'oklab',
    l: channel(from.l, to.l),
    a: channel(from.a, to.a),
    b: channel(from.b, to.b),
    alpha
  }
}

/**
 * The hue each end takes: a colour with no chroma has no hue of its own and takes the other's, so
 * a fade from red to white stays red rather than turning through other hues; the shorter way
 * round the wheel is taken between two hues.
 */
function endHues(from: Oklch, to: Oklch): [number, number] {
  const fromHue = from.c < ACHROMATIC || from.h === undefined ? undefined : from.h
  const toHue = to.c < ACHROMATIC || to.h === undefined ? undefined : to.h
  const start = fromHue ?? toHue ?? 0
  let end = toHue ?? fromHue ?? 0
  const turn = end - start
  if (turn > 180) end -= 360
  else if (turn < -180) end += 360
  return [start, end]
}

function mixOklch(from: Oklch, to: Oklch, t: number): Oklch {
  const fromAlpha = from.alpha ?? 1
  const toAlpha = to.alpha ?? 1
  const alpha = lerp(fromAlpha, toAlpha, t)
  const channel = (a: number, b: number) =>
    alpha === 0 ? lerp(a, b, t) : lerp(a * fromAlpha, b * toAlpha, t) / alpha
  const [startHue, endHue] = endHues(from, to)
  const hue = lerp(startHue, endHue, t)
  return {
    mode: 'oklch',
    l: channel(from.l, to.l),
    c: channel(from.c, to.c),
    h: ((hue % 360) + 360) % 360,
    alpha
  }
}

/** The blend from `from` to `to` in `mode`'s space, `t` running 0 to 1 between them. */
function segmentBlend(
  from: Color,
  to: Color,
  mode: Exclude<GradientInterpolation, 'SRGB'>,
  profile: ColorProfile
): (t: number) => Oklab | Oklch {
  if (mode === 'OKLAB') {
    const a = toOklab(sourceColor(from, profile))
    const b = toOklab(sourceColor(to, profile))
    return (t) => mixOklab(a, b, t)
  }
  const a = toOklch(sourceColor(from, profile))
  const b = toOklch(sourceColor(to, profile))
  return (t) => mixOklch(a, b, t)
}

const copyStop = (stop: GradientStop): GradientStop => ({
  position: stop.position,
  color: { ...stop.color }
})

/** The largest difference between two colours in any channel, alpha included. */
function channelGap(a: Color, b: Color): number {
  return Math.max(
    Math.abs(a.r - b.r),
    Math.abs(a.g - b.g),
    Math.abs(a.b - b.b),
    Math.abs(a.a - b.a)
  )
}

const midColor = (a: Color, b: Color): Color => ({
  r: (a.r + b.r) / 2,
  g: (a.g + b.g) / 2,
  b: (a.b + b.b) / 2,
  a: (a.a + b.a) / 2
})

/**
 * Whether a straight blend from `c0` to `c1` lands within the tolerance of the curve at the
 * segment's middle and quarters: a curve bent where it meets the gamut's edge can cross the
 * straight line at the middle and still stray from it either side.
 */
function straightEnough(
  colorAt: (t: number) => Color,
  t0: number,
  c0: Color,
  t1: number,
  c1: Color,
  t: number,
  color: Color
): boolean {
  const near = (actual: Color, a: Color, b: Color) =>
    channelGap(actual, midColor(a, b)) <= GRADIENT_INTERPOLATION_TOLERANCE
  const line = midColor(c0, c1)
  return (
    near(color, c0, c1) &&
    near(colorAt((t0 + t) / 2), c0, line) &&
    near(colorAt((t + t1) / 2), line, c1)
  )
}

/**
 * Pushes the samples strictly between `t0` and `t1` of one segment onto `out`, in order: the
 * middle, and the samples either side of it, wherever the straight line from `c0` to `c1` misses
 * the blend's middle by more than the tolerance, or the segment is still coarser than the floor.
 */
function sampleBetween(
  colorAt: (t: number) => Color,
  place: (t: number) => number,
  t0: number,
  c0: Color,
  t1: number,
  c1: Color,
  depth: number,
  out: GradientStop[]
): void {
  if (depth >= MAX_DEPTH) return
  const t = (t0 + t1) / 2
  const color = colorAt(t)
  if (depth >= MIN_DEPTH && straightEnough(colorAt, t0, c0, t1, c1, t, color)) return
  sampleBetween(colorAt, place, t0, c0, t, color, depth + 1, out)
  out.push({ position: place(t), color })
  sampleBetween(colorAt, place, t, color, t1, c1, depth + 1, out)
}

function densify(
  stops: readonly GradientStop[],
  mode: Exclude<GradientInterpolation, 'SRGB'>,
  profile: ColorProfile
): GradientStop[] {
  const sorted = [...stops].sort((a, b) => a.position - b.position)
  const out = [copyStop(sorted[0])]
  for (let i = 1; i < sorted.length; i++) {
    const from = sorted[i - 1]
    const to = sorted[i]
    // Two stops at one position make a hard edge, with nothing between to sample.
    if (to.position > from.position) {
      const blend = segmentBlend(from.color, to.color, mode, profile)
      sampleBetween(
        (t) => fitIntoProfile(blend(t), profile).color,
        (t) => lerp(from.position, to.position, t),
        0,
        from.color,
        1,
        to.color,
        0,
        out
      )
    }
    out.push(copyStop(to))
  }
  return out
}

const cache = new WeakMap<readonly GradientStop[], Map<string, GradientStop[]>>()

/**
 * The stops that draw `stops` blended in `mode` with a renderer or format that blends only in the
 * plain space: the author's stops with stops sampled in OKLab or OKLCH between each pair, as
 * closely as a straight blend between them follows the curve (`GRADIENT_INTERPOLATION_TOLERANCE`),
 * every colour in `profile`'s components and inside its gamut. The plain blend (or none) gives
 * `stops` back as they are. Renderers call this on every draw, so a result is kept for as long as
 * its stop list is, and an edit, which replaces the list, samples it again.
 */
export function densifyGradientStops(
  stops: readonly GradientStop[],
  mode: GradientInterpolation | undefined,
  profile: ColorProfile = 'srgb'
): readonly GradientStop[] {
  if (!mode || mode === 'SRGB' || stops.length < 2) return stops
  const key = `${mode}:${profile}`
  let entries = cache.get(stops)
  const known = entries?.get(key)
  if (known) return known
  const result = densify(stops, mode, profile)
  if (!entries) {
    entries = new Map()
    cache.set(stops, entries)
  }
  entries.set(key, result)
  return result
}

/**
 * The note a `.fig` file keeps of `node`'s fill and stroke gradients that blend in OKLab or
 * OKLCH, whose paints it writes with sampled stops; none when no paint needs one.
 */
export function gradientInterpolationRecords(
  node: { fills: readonly Fill[]; strokes: readonly Fill[] },
  profile: ColorProfile = 'srgb'
): GradientInterpolationRecord[] | undefined {
  const records: GradientInterpolationRecord[] = []
  for (const list of ['fills', 'strokes'] as const) {
    node[list].forEach((paint, index) => {
      if (!hasPerceptualInterpolation(paint) || !paint.gradientStops) return
      const mode = paint.gradientInterpolation
      if (mode !== 'OKLAB' && mode !== 'OKLCH') return
      records.push({
        list,
        index,
        mode,
        stops: paint.gradientStops.map(copyStop),
        drawn: densifyGradientStops(paint.gradientStops, mode, profile).length
      })
    })
  }
  return records.length > 0 ? records : undefined
}

/**
 * `paints`, read from a `.fig` file as its `list`, with each gradient `records` noted as blending
 * in OKLab or OKLCH given back its author's stops and space. A paint whose stop count no longer
 * matches what was written, as after an edit in another app, stays as the file has it.
 */
export function restoreGradientInterpolation<T extends Fill>(
  paints: T[],
  list: 'fills' | 'strokes',
  records: readonly GradientInterpolationRecord[] | undefined
): T[] {
  if (!records || records.length === 0) return paints
  const restored = paints.map((paint, index) => {
    const record = records.find((entry) => entry.list === list && entry.index === index)
    if (!record || !paint.type.startsWith('GRADIENT')) return paint
    if (paint.gradientStops?.length !== record.drawn) return paint
    return {
      ...paint,
      gradientStops: record.stops.map(copyStop),
      gradientInterpolation: record.mode
    }
  })
  return restored.some((paint, index) => paint !== paints[index]) ? restored : paints
}
