import type { GradientStop, GradientTransform } from '@open-pencil/scene-graph'
import { gradientPoint, invertGradientTransform } from '@open-pencil/scene-graph/gradient'
import type { Color } from '@open-pencil/scene-graph/primitives'

/**
 * Forevector: the gradient maker's actions on a paint's stops and transform. Angles are read in
 * the layer's unit square: 0 runs left to right, 90 top to bottom, as the canvas handles turn.
 */

const degrees = (radians: number) => (radians * 180) / Math.PI

/** The angle of a gradient's line, from its start handle to its end, in whole degrees 0 to 359. */
export function gradientAngle(t: GradientTransform): number {
  const start = gradientPoint(t, { x: 0, y: 0.5 })
  const end = gradientPoint(t, { x: 1, y: 0.5 })
  const angle = Math.round(degrees(Math.atan2(end.y - start.y, end.x - start.x)))
  return ((angle % 360) + 360) % 360
}

/** `t` turned by `by` degrees about the gradient's centre. */
export function rotateGradient(t: GradientTransform, by: number): GradientTransform {
  const toLayer = invertGradientTransform(t)
  const center = gradientPoint(t, { x: 0.5, y: 0.5 })
  const radians = (by * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const turn = (x: number, y: number) => ({ x: cos * x - sin * y, y: sin * x + cos * y })
  const xAxis = turn(toLayer.m00, toLayer.m10)
  const yAxis = turn(toLayer.m01, toLayer.m11)
  const origin = turn(toLayer.m02 - center.x, toLayer.m12 - center.y)
  return invertGradientTransform({
    m00: xAxis.x,
    m01: yAxis.x,
    m02: origin.x + center.x,
    m10: xAxis.y,
    m11: yAxis.y,
    m12: origin.y + center.y
  })
}

/** `t` turned to point at `angle` degrees. */
export function setGradientAngle(t: GradientTransform, angle: number): GradientTransform {
  return rotateGradient(t, angle - gradientAngle(t))
}

/** The stops run the other way: the gradient flipped along its line. */
export function reverseStops(stops: readonly GradientStop[]): GradientStop[] {
  return stops
    .map((stop) => ({ color: { ...stop.color }, position: 1 - stop.position }))
    .sort((a, b) => a.position - b.position)
}

/** The stops spaced evenly from 0 to 1, in their order. */
export function distributeStops(stops: readonly GradientStop[]): GradientStop[] {
  const last = Math.max(stops.length - 1, 1)
  return [...stops]
    .sort((a, b) => a.position - b.position)
    .map((stop, index) => ({ color: { ...stop.color }, position: index / last }))
}

/** The colour the gradient shows at `position`, blending the stops either side in its channels. */
export function colorAt(stops: readonly GradientStop[], position: number): Color {
  const sorted = [...stops].sort((a, b) => a.position - b.position)
  const after = sorted.findIndex((stop) => stop.position >= position)
  if (after === -1) return { ...sorted[sorted.length - 1].color }
  if (after === 0) return { ...sorted[0].color }
  const from = sorted[after - 1]
  const to = sorted[after]
  const span = to.position - from.position
  const t = span > 0 ? (position - from.position) / span : 0
  const mix = (a: number, b: number) => a + (b - a) * t
  return {
    r: mix(from.color.r, to.color.r),
    g: mix(from.color.g, to.color.g),
    b: mix(from.color.b, to.color.b),
    a: mix(from.color.a, to.color.a)
  }
}

/** `stops` with one more at `position`, coloured as the gradient there, and where it landed. */
export function withStopAt(
  stops: readonly GradientStop[],
  position: number
): { stops: GradientStop[]; index: number } {
  const stop = { color: colorAt(stops, position), position }
  const next = [...stops, stop].sort((a, b) => a.position - b.position)
  return { stops: next, index: next.indexOf(stop) }
}
