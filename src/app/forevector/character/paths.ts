import type { Ink } from './ascii'
import { ellipse, polyline, type Raster } from './raster'

/**
 * Forevector: paths through a grid's cells (x, y pairs, a row counting two column widths): curves,
 * their lengths, points and pieces along them, and packets travelling them.
 */

/** A cubic curve through four points (x, y pairs in cells), cut into `steps` lines. */
export function curve(points: readonly number[], steps = 24): number[] {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = points
  const out: number[] = []
  for (let k = 0; k <= steps; k++) {
    const s = k / steps
    const a = (1 - s) ** 3
    const b = 3 * (1 - s) ** 2 * s
    const c = 3 * (1 - s) * s * s
    const e = s ** 3
    out.push(a * x0 + b * x1 + c * x2 + e * x3, a * y0 + b * y1 + c * y2 + e * y3)
  }
  return out
}

/** A path's length, measured in column widths (a row counts two). */
export function pathLength(points: readonly number[]): number {
  let length = 0
  for (let k = 0; k + 3 < points.length; k += 2) {
    length += Math.hypot(points[k + 2] - points[k], (points[k + 3] - points[k + 1]) * 2)
  }
  return length
}

/** The point `p` of the way along a path, 0 to 1. */
export function pointAlong(points: readonly number[], p: number): [number, number] {
  const total = pathLength(points)
  let want = Math.max(0, Math.min(1, p)) * total
  for (let k = 0; k + 3 < points.length; k += 2) {
    const piece = Math.hypot(points[k + 2] - points[k], (points[k + 3] - points[k + 1]) * 2)
    if (want <= piece || k + 4 >= points.length) {
      const s = piece > 0 ? Math.min(1, want / piece) : 0
      return [
        points[k] + (points[k + 2] - points[k]) * s,
        points[k + 1] + (points[k + 3] - points[k + 1]) * s
      ]
    }
    want -= piece
  }
  return [points[0], points[1]]
}

/** The part of a path from `from` to `to` of the way along it. */
export function subpath(points: readonly number[], from: number, to: number): number[] {
  if (to <= from) return []
  const total = pathLength(points)
  const start = from * total
  const end = to * total
  const out: number[] = []
  let walked = 0
  for (let k = 0; k + 3 < points.length; k += 2) {
    const piece = Math.hypot(points[k + 2] - points[k], (points[k + 3] - points[k + 1]) * 2)
    const a = walked
    const b = walked + piece
    walked = b
    if (b < start || a > end || piece === 0) continue
    const s0 = Math.max(0, (start - a) / piece)
    const s1 = Math.min(1, (end - a) / piece)
    const x = (s: number) => points[k] + (points[k + 2] - points[k]) * s
    const y = (s: number) => points[k + 1] + (points[k + 3] - points[k + 1]) * s
    if (!out.length) out.push(x(s0), y(s0))
    out.push(x(s1), y(s1))
  }
  return out
}

/**
 * A packet travelling a path: a bright head at `p` of the way along, with a trail fading behind
 * it over `trail` of the path (negative for a packet travelling back).
 */
export function packet(
  r: Raster,
  points: readonly number[],
  p: number,
  trail = 0.08,
  ink: Ink = 1,
  fade: Ink = 6
): void {
  const tail =
    trail >= 0
      ? subpath(points, Math.max(0, p - trail), p)
      : subpath(points, p, Math.min(1, p - trail))
  if (tail.length >= 4) polyline(r, tail, 0.22, 0.55, fade)
  const [x, y] = pointAlong(points, p)
  ellipse(r, x, y, 0.45, 0.45, 1, ink)
}
