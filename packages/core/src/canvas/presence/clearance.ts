import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'

/*
 * Forevector: a moving cursor's geometry. Its pointer tilts about its tip, so the point it means
 * never moves, and its name label and chat bubble trail a little behind it; wherever the trail
 * and the tilt take them, they stay clear of the pointer, pushed below it or to its right,
 * whichever is the shorter move.
 */

/** `point` turned `degrees` clockwise on screen about the tip at the origin. */
export function turnPoint(point: Vector, degrees: number): Vector {
  if (degrees === 0) return point
  const radians = (degrees * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos }
}

/** The matrix (3 by 3, by rows) that turns a pointer `degrees` about its tip. */
export function tiltMatrix(degrees: number): number[] {
  const radians = (degrees * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  return [cos, -sin, 0, sin, cos, 0, 0, 0, 1]
}

/** Screen down, as a pointer turned `degrees` sees it in its own frame. */
export function screenDown(degrees: number): Vector {
  return turnPoint({ x: 0, y: 1 }, -degrees)
}

/** The highest and lowest an outline reaches along `down`. */
export function extentAlong(points: readonly Vector[], down: Vector) {
  let top = Number.POSITIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  for (const point of points) {
    const along = point.x * down.x + point.y * down.y
    top = Math.min(top, along)
    bottom = Math.max(bottom, along)
  }
  return { top, bottom }
}

/** How far an outline reaches along one axis over a span of the other, or -Infinity off it. */
function reachOver(hull: readonly Vector[], from: number, to: number, across: 'x' | 'y'): number {
  const along = across === 'x' ? 'y' : 'x'
  let reach = Number.NEGATIVE_INFINITY
  for (let index = 0; index < hull.length; index++) {
    const a = hull[index]
    const b = hull[(index + 1) % hull.length]
    const low = Math.max(Math.min(a[across], b[across]), from)
    const high = Math.min(Math.max(a[across], b[across]), to)
    if (low > high) continue
    const span = b[across] - a[across]
    if (span === 0) {
      reach = Math.max(reach, a[along], b[along])
      continue
    }
    for (const at of [low, high]) {
      reach = Math.max(reach, a[along] + ((b[along] - a[along]) * (at - a[across])) / span)
    }
  }
  return reach
}

/**
 * Where `rect` goes to keep `margin` clear of the pointer outline `hull`: where it is when it is
 * already below the pointer or right of it, else pushed down or right, the shorter way.
 */
export function clearOfPointer(rect: Rect, hull: readonly Vector[], margin: number): Rect {
  const below = reachOver(hull, rect.x - margin, rect.x + rect.width + margin, 'x')
  const beside = reachOver(hull, rect.y - margin, rect.y + rect.height + margin, 'y')
  const down = below + margin - rect.y
  const right = beside + margin - rect.x
  if (down <= 0 || right <= 0) return rect
  return down <= right ? { ...rect, y: rect.y + down } : { ...rect, x: rect.x + right }
}
