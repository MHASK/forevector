import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'

import type { PointerForm, PresenceStyle } from './style'

/*
 * Forevector: the pointers' geometry, as plain path steps in screen pixels with the hotspot at
 * (0, 0), so it is drawn crisp at any pixel ratio and can be checked without CanvasKit. Every
 * pointer reaches down and right of its tip; the tip itself stays sharp so it sits on the point
 * it means, and only the other corners are rounded.
 */

export type PathStep =
  | { readonly op: 'move'; readonly x: number; readonly y: number }
  | { readonly op: 'line'; readonly x: number; readonly y: number }
  | {
      readonly op: 'quad'
      readonly cx: number
      readonly cy: number
      readonly x: number
      readonly y: number
    }
  /** An arc of the circle at `cx`, `cy`, from `start` degrees through `sweep` degrees. */
  | {
      readonly op: 'arc'
      readonly cx: number
      readonly cy: number
      readonly r: number
      readonly start: number
      readonly sweep: number
    }
  | { readonly op: 'close' }

/** A pointer: a filled outline, or open hairlines, and the box both take. */
export interface PointerShape {
  readonly fill: readonly PathStep[] | null
  readonly strokes: readonly (readonly PathStep[])[]
  readonly bounds: Rect
  /** An outline round all of it (corners unrounded), to keep its label clear as it tilts. */
  readonly hull: readonly Vector[]
}

/** A corner of a polygon, rounded by `r` unless it is the tip. */
interface Corner extends Vector {
  readonly r: number
}

/**
 * A closed polygon whose corners are rounded by their radius, each with a quadratic fillet
 * between the points where the circle of that radius would touch its two edges, cut short so no
 * fillet takes more than half of an edge.
 */
export function roundedPolygon(corners: readonly Corner[]): PathStep[] {
  const steps: PathStep[] = []
  const count = corners.length
  for (let index = 0; index < count; index++) {
    const corner = corners[index]
    const before = corners[(index + count - 1) % count]
    const after = corners[(index + 1) % count]
    const toBefore = { x: before.x - corner.x, y: before.y - corner.y }
    const toAfter = { x: after.x - corner.x, y: after.y - corner.y }
    const lengthBefore = Math.hypot(toBefore.x, toBefore.y)
    const lengthAfter = Math.hypot(toAfter.x, toAfter.y)
    const cos =
      (toBefore.x * toAfter.x + toBefore.y * toAfter.y) / (lengthBefore * lengthAfter || 1)
    const angle = Math.acos(Math.max(-1, Math.min(1, cos)))
    const reach =
      corner.r > 0 && angle > 1e-6
        ? Math.min(corner.r / Math.tan(angle / 2), lengthBefore / 2, lengthAfter / 2)
        : 0
    if (reach === 0) {
      steps.push({ op: index === 0 ? 'move' : 'line', x: corner.x, y: corner.y })
      continue
    }
    const enter = {
      x: corner.x + (toBefore.x / lengthBefore) * reach,
      y: corner.y + (toBefore.y / lengthBefore) * reach
    }
    const leave = {
      x: corner.x + (toAfter.x / lengthAfter) * reach,
      y: corner.y + (toAfter.y / lengthAfter) * reach
    }
    steps.push({ op: index === 0 ? 'move' : 'line', x: enter.x, y: enter.y })
    steps.push({ op: 'quad', cx: corner.x, cy: corner.y, x: leave.x, y: leave.y })
  }
  steps.push({ op: 'close' })
  return steps
}

/**
 * The dart: a sharp tip, a near-upright left edge, a gentle notch, and a wing to the right, with
 * the wings and notch rounded. About 15px tall, so a person reads it at a glance.
 */
const DART: readonly Corner[] = [
  { x: 0, y: 0, r: 0 },
  { x: 0.6, y: 15.4, r: 1.7 },
  { x: 4.9, y: 11.2, r: 1.4 },
  { x: 11.6, y: 10.7, r: 1.7 }
]

/** The rounded square an agent's soft pointer takes: the drop's family, squarer. */
const SQUARE: readonly Corner[] = [
  { x: 0, y: 0, r: 0 },
  { x: 19.5, y: 1.5, r: 6 },
  { x: 19.5, y: 19.5, r: 6 },
  { x: 1.5, y: 19.5, r: 6 }
]

/**
 * The drop's round end: a circle the edges from the tip run tangent to. Its diameter is the soft
 * label's height, so the label's round end and the drop's are one.
 */
export const DROP_CENTER = { x: 10.5, y: 10.5 } as const
export const DROP_RADIUS = 9

/** The hairline arrow's shaft end, where its tag hangs. */
export const HAIRLINE_SHAFT = 13
const HAIRLINE_HEAD = 8

/** A drop with its corner on the tip: two edges tangent to a circle, and the circle's far side. */
function dropPath(): PathStep[] {
  const { x: cx, y: cy } = DROP_CENTER
  const distance = Math.hypot(cx, cy)
  const toTip = Math.atan2(-cy, -cx)
  const spread = Math.acos(DROP_RADIUS / distance)
  const startAngle = toTip + spread
  const degrees = (radians: number) => (radians * 180) / Math.PI
  return [
    { op: 'move', x: 0, y: 0 },
    {
      op: 'line',
      x: cx + DROP_RADIUS * Math.cos(startAngle),
      y: cy + DROP_RADIUS * Math.sin(startAngle)
    },
    {
      op: 'arc',
      cx,
      cy,
      r: DROP_RADIUS,
      start: degrees(startAngle),
      sweep: 360 - degrees(2 * spread)
    },
    { op: 'close' }
  ]
}

function pointsBounds(points: readonly Vector[]): Rect {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const point of points) {
    left = Math.min(left, point.x)
    top = Math.min(top, point.y)
    right = Math.max(right, point.x)
    bottom = Math.max(bottom, point.y)
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

function boxHull(box: Rect): Vector[] {
  const right = box.x + box.width
  const bottom = box.y + box.height
  return [
    { x: box.x, y: box.y },
    { x: right, y: box.y },
    { x: right, y: bottom },
    { x: box.x, y: bottom }
  ]
}

/** The pointer a person or an agent wears in `form`. */
export function pointerShape(
  form: PointerForm,
  agent: boolean,
  style?: PresenceStyle
): PointerShape {
  if (form === 'hairline') {
    const shaft: PathStep[] = [
      { op: 'move', x: 0, y: 0 },
      { op: 'line', x: HAIRLINE_SHAFT, y: HAIRLINE_SHAFT }
    ]
    const head: PathStep[] = [
      { op: 'move', x: 0, y: HAIRLINE_HEAD },
      { op: 'line', x: 0, y: 0 },
      { op: 'line', x: HAIRLINE_HEAD, y: 0 }
    ]
    return {
      fill: null,
      strokes: [shaft, head],
      bounds: { x: 0, y: 0, width: HAIRLINE_SHAFT, height: HAIRLINE_SHAFT },
      hull: [
        { x: 0, y: 0 },
        { x: HAIRLINE_HEAD, y: 0 },
        { x: HAIRLINE_SHAFT, y: HAIRLINE_SHAFT },
        { x: 0, y: HAIRLINE_HEAD }
      ]
    }
  }
  if (form === 'drop') {
    if (agent && style?.pointer.agent === 'square') {
      return {
        fill: roundedPolygon(SQUARE),
        strokes: [],
        bounds: pointsBounds(SQUARE),
        hull: SQUARE
      }
    }
    const reach = DROP_CENTER.x + DROP_RADIUS
    const bounds = { x: 0, y: 0, width: reach, height: reach }
    return { fill: dropPath(), strokes: [], bounds, hull: boxHull(bounds) }
  }
  return { fill: roundedPolygon(DART), strokes: [], bounds: pointsBounds(DART), hull: DART }
}
