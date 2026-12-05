/**
 * Paths, as Figma's pen and pencil make them: points joined by lines, or by curves where a point
 * has handles. The pencil's trail is thinned and smoothed into a few curved points.
 */
import type { Vector } from '@onnich/scene-graph/primitives'

import type { Rect } from './state'

/** A path's point, and its outgoing handle from it; the incoming one is its mirror. */
export interface PathPoint extends Vector {
  out?: Vector
}

const round = (value: number) => Math.round(value * 10) / 10

/** A segment's two control points, or none where neither end has a handle (a straight line). */
function controls(from: PathPoint, to: PathPoint): [Vector, Vector] | null {
  if (!from.out && !to.out) return null
  return [
    { x: from.x + (from.out?.x ?? 0), y: from.y + (from.out?.y ?? 0) },
    { x: to.x - (to.out?.x ?? 0), y: to.y - (to.out?.y ?? 0) }
  ]
}

function segments(points: PathPoint[], closed: boolean): [PathPoint, PathPoint][] {
  const pairs: [PathPoint, PathPoint][] = []
  for (let i = 1; i < points.length; i++) pairs.push([points[i - 1], points[i]])
  const first = points.at(0)
  const last = points.at(-1)
  if (closed && first && last && points.length > 2) pairs.push([last, first])
  return pairs
}

/** An SVG path's `d`, its points moved by `offset`: lines, and curves where there are handles. */
export function pathData(points: PathPoint[], closed: boolean, offset: Vector = { x: 0, y: 0 }) {
  const first = points.at(0)
  if (!first) return ''
  const at = (point: Vector) => `${round(point.x - offset.x)} ${round(point.y - offset.y)}`
  const steps = [`M${at(first)}`]
  for (const [from, to] of segments(points, closed)) {
    const curve = controls(from, to)
    steps.push(curve ? `C${at(curve[0])} ${at(curve[1])} ${at(to)}` : `L${at(to)}`)
  }
  return closed && points.length > 2 ? `${steps.join(' ')} Z` : steps.join(' ')
}

function cubic(a: number, b: number, c: number, d: number, t: number): number {
  const u = 1 - t
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d
}

/** The box the path's line covers, its curves included: where its SVG goes. */
export function pathBounds(points: PathPoint[], closed: boolean): Rect {
  const seen: Vector[] = [...points]
  for (const [from, to] of segments(points, closed)) {
    const curve = controls(from, to)
    if (!curve) continue
    for (let step = 1; step < 16; step++) {
      const t = step / 16
      seen.push({
        x: cubic(from.x, curve[0].x, curve[1].x, to.x, t),
        y: cubic(from.y, curve[0].y, curve[1].y, to.y, t)
      })
    }
  }
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const point of seen) {
    left = Math.min(left, point.x)
    top = Math.min(top, point.y)
    right = Math.max(right, point.x)
    bottom = Math.max(bottom, point.y)
  }
  return { x: left, y: top, w: Math.max(1, right - left), h: Math.max(1, bottom - top) }
}

/** How far a point is from the line through two others. */
function offLine(point: Vector, a: Vector, b: Vector): number {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  if (length === 0) return Math.hypot(point.x - a.x, point.y - a.y)
  return Math.abs((b.x - a.x) * (a.y - point.y) - (a.x - point.x) * (b.y - a.y)) / length
}

/** The trail's points that keep its shape within `tolerance` (Ramer–Douglas–Peucker). */
function thin(trail: Vector[], tolerance: number): Vector[] {
  if (trail.length < 3) return trail
  const first = trail[0]
  const last = trail.at(-1) ?? first
  let far = 0
  let index = 0
  for (let i = 1; i < trail.length - 1; i++) {
    const distance = offLine(trail[i], first, last)
    if (distance > far) [far, index] = [distance, i]
  }
  if (far <= tolerance) return [first, last]
  return [
    ...thin(trail.slice(0, index + 1), tolerance).slice(0, -1),
    ...thin(trail.slice(index), tolerance)
  ]
}

/**
 * A pencil trail as a smooth path: thinned to the points that shape it, each given handles along
 * the line from its neighbor before to its neighbor after (a Catmull-Rom curve through them).
 */
export function smoothTrail(trail: Vector[], tolerance = 1): PathPoint[] {
  const points = thin(trail, tolerance)
  return points.map((point, i) => {
    // The first point has none before it, and the last none after.
    const before = points[i - 1] as Vector | undefined
    const after = points[i + 1] as Vector | undefined
    if (!before || !after) return { x: point.x, y: point.y }
    return {
      x: point.x,
      y: point.y,
      out: { x: (after.x - before.x) / 6, y: (after.y - before.y) / 6 }
    }
  })
}
